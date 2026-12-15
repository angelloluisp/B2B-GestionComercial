// backend/src/modules/sales/application/services/sales.service.ts
import { type PageParams, toPage } from '../../../../core/pagination/page.js';
import {
  Injectable,
  Inject,
  Optional,
  BadRequestException,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { SALES_REPOSITORY } from '../../domain/repositories/sales.repository.interface.js';
import type {
  ISalesRepository,
  CreateSaleData,
} from '../../domain/repositories/sales.repository.interface.js';
import type { CreateSaleDto } from '../dtos/create-sale.dto.js';
import { PrismaService } from '../../../../core/prisma/prisma.service.js';
import {
  NubefactService,
  type NubefactEmitResponse,
} from '../../infrastructure/services/nubefact.service.js';
import { PricingCalculatorService } from '../../../../core/pricing/pricing-calculator.service.js';
import { ProformaStatus } from '@prisma/client';

@Injectable()
export class SalesService {
  constructor(
    @Inject(SALES_REPOSITORY)
    private readonly salesRepo: ISalesRepository,
    private readonly prisma: PrismaService,
    private readonly nubefactService: NubefactService,
    @Optional() private readonly pricingCalculator?: PricingCalculatorService,
  ) {}

  async createSale(
    dto: CreateSaleDto,
    sellerId: string,
    options: { idempotencyKey?: string; onlyOwn?: boolean } = {},
  ) {
    // Un reintento del mismo cobro devuelve la venta ya registrada
    if (options.idempotencyKey) {
      const existing = await this.findByKey(options.idempotencyKey, sellerId);
      if (existing) return existing;
    }

    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException('Debe incluir al menos un ítem.');
    }

    if (!dto.payments || dto.payments.length === 0) {
      throw new BadRequestException(
        'Debe registrar al menos un método de pago.',
      );
    }

    // VALIDACIÓN H02: Venta directa con Tier 3 prohibida sin proforma previa
    const hasTier3 = dto.items.some((i) => i.priceTier === 3);
    if (hasTier3 && !dto.proformaId) {
      throw new BadRequestException(
        'Las ventas con Precio 3 (mayorista) requieren obligatoriamente de una proforma aprobada por gerencia.',
      );
    }

    let proformaCodeRef: string | null = null;
    const proformaDetailPriceMap = new Map<string, number>();

    if (dto.proformaId) {
      const proforma = await this.prisma.proforma.findUnique({
        where: { id: dto.proformaId },
        include: { details: true },
      });

      if (!proforma || (options.onlyOwn && proforma.sellerId !== sellerId)) {
        throw new NotFoundException('La proforma referenciada no existe.');
      }

      if (hasTier3 && proforma.status !== ProformaStatus.APPROVED) {
        throw new BadRequestException(
          'Para procesar una venta con Precio 3, la proforma debe contar con aprobación gerencial previa (APPROVED).',
        );
      }

      if (proforma.status === ProformaStatus.PENDING_APPROVAL) {
        throw new BadRequestException(
          'No se puede procesar la venta: la proforma está pendiente de aprobación gerencial.',
        );
      }

      if (proforma.status === ProformaStatus.REJECTED) {
        throw new BadRequestException(
          'No se puede procesar la venta: la proforma ha sido rechazada.',
        );
      }

      if (proforma.status === ProformaStatus.CONVERTED) {
        throw new BadRequestException(
          'Esta proforma ya fue convertida a venta previamente.',
        );
      }

      if (proforma.expiresAt && new Date(proforma.expiresAt) < new Date()) {
        throw new BadRequestException(
          'La proforma ha caducado (vigencia máxima de 48 horas superada).',
        );
      }

      // El precio mayorista aprobado vale solo para ese cliente y esas cantidades
      const approved = new Map<string, number>();
      for (const d of proforma.details ?? []) {
        if (d.priceTier === 3) {
          approved.set(
            d.productId,
            (approved.get(d.productId) ?? 0) + d.quantity,
          );
        }
      }
      const requested = new Map<string, number>();
      for (const i of dto.items) {
        if (i.priceTier === 3 && !approved.has(i.productId)) {
          throw new BadRequestException(
            'El Precio 3 no está aprobado en la proforma para uno de los productos.',
          );
        }
        requested.set(
          i.productId,
          (requested.get(i.productId) ?? 0) + i.quantity,
        );
      }
      if (approved.size > 0 && proforma.customerId !== dto.customerId) {
        throw new BadRequestException(
          'La proforma con Precio 3 pertenece a otro cliente.',
        );
      }
      for (const [productId, quantity] of approved) {
        if ((requested.get(productId) ?? 0) > quantity) {
          throw new BadRequestException(
            'La cantidad supera la aprobada con Precio 3 en la proforma.',
          );
        }
      }

      proformaCodeRef = proforma.code;
      for (const detail of proforma.details) {
        proformaDetailPriceMap.set(detail.productId, Number(detail.unitPrice));
      }
    }

    // PROTECCIÓN H01 & H08: Precios oficiales, escalas por volumen y condición fiscal centralizados
    const calculator =
      this.pricingCalculator ?? new PricingCalculatorService(this.prisma);

    const { items: calculatedItems, grandTotal } =
      await calculator.calculateItemsPricing(dto.items, {
        overridePricesMap: dto.proformaId ? proformaDetailPriceMap : undefined,
      });

    const processedItems = dto.items.map((originalItem, idx) => {
      const calc = calculatedItems[idx];
      return {
        ...originalItem,
        internalCode: calc.internalCode,
        productName: calc.productName,
        isTaxable: calc.isTaxable,
        unitPrice: calc.unitPrice,
        costPrice: 0,
        subtotal: calc.subtotal,
      };
    });

    // Validar Vale de Saldo a Favor (si se aplicó en caja)
    let appliedVoucher: {
      id: string;
      code: string;
      amount: number;
      customerId: string;
    } | null = null;
    if (dto.voucherCode?.trim()) {
      const normalizedCode = dto.voucherCode.trim().toUpperCase();
      const voucher = await this.prisma.creditVoucher.findUnique({
        where: { code: normalizedCode },
        include: { customer: { select: { documentNumber: true } } },
      });

      if (!voucher) {
        throw new NotFoundException(`El vale ${normalizedCode} no existe.`);
      }
      if (voucher.status !== 'ACTIVE') {
        throw new BadRequestException(
          `El vale ${normalizedCode} ya fue canjeado o expiró.`,
        );
      }
      if (voucher.expiresAt < new Date()) {
        await this.prisma.creditVoucher.update({
          where: { id: voucher.id },
          data: { status: 'EXPIRED' },
        });
        throw new BadRequestException(
          `El vale ${normalizedCode} se encuentra vencido.`,
        );
      }

      // Los vales de "CLIENTES VARIOS" (00000000) son al portador
      if (
        voucher.customerId !== dto.customerId &&
        voucher.customer?.documentNumber !== '00000000'
      ) {
        throw new BadRequestException(
          `El vale ${normalizedCode} pertenece a otro cliente.`,
        );
      }

      const voucherAmount = Number(voucher.amount);
      if (voucherAmount > grandTotal + 0.01) {
        throw new BadRequestException(
          `El saldo del vale (S/ ${voucherAmount.toFixed(2)}) supera el total de la compra (S/ ${grandTotal.toFixed(2)}). Agrega más productos para cubrir el vale.`,
        );
      }

      appliedVoucher = {
        id: voucher.id,
        code: voucher.code,
        amount: voucherAmount,
        customerId: voucher.customerId,
      };
    }

    const voucherDiscount = appliedVoucher ? appliedVoucher.amount : 0;
    const netPayableByCustomer = Number(
      Math.max(0, grandTotal - voucherDiscount).toFixed(2),
    );

    // 1. Validación de cuadre de caja global (Pagos directos + Vale aplicado = Total Venta)
    const totalPayments = dto.payments.reduce(
      (acc, p) => acc + Number(p.amount),
      0,
    );
    if (Math.abs(totalPayments - netPayableByCustomer) > 0.05) {
      throw new BadRequestException(
        `El pago ingresado (S/ ${totalPayments.toFixed(2)}) + Vale (S/ ${voucherDiscount.toFixed(2)}) no coincide con el total de la venta (S/ ${grandTotal.toFixed(2)}).`,
      );
    }

    // 2. Validar cliente
    const customer = await this.salesRepo.findCustomerById(dto.customerId);
    if (!customer) {
      throw new NotFoundException('El cliente seleccionado no existe.');
    }

    const docNumber = customer.documentNumber?.trim() || '';
    const isComodin =
      !docNumber || docNumber === '00000000' || docNumber === '-';

    const wantsFiscal =
      dto.invoiceType === 'BOLETA' || dto.invoiceType === 'FACTURA';
    const taxableItems = processedItems.filter((i) => i.isTaxable);
    const nonTaxableItems = processedItems.filter((i) => !i.isTaxable);

    if (wantsFiscal && taxableItems.length === 0) {
      throw new BadRequestException(
        'Ninguno de los repuestos en esta orden cuenta con sustento de factura (🔴 Sin Factura). Debe emitirla como Nota de Venta Interna.',
      );
    }

    // 3. Determinar si hay división automática (Split: 🟢 Fiscal + 🔴 Nota Interna)
    const requiresSplit =
      wantsFiscal && taxableItems.length > 0 && nonTaxableItems.length > 0;

    const fiscalTotal = Number(
      taxableItems.reduce((acc, i) => acc + i.subtotal, 0).toFixed(2),
    );

    if (dto.invoiceType === 'FACTURA') {
      if (isComodin || docNumber.length !== 11) {
        throw new BadRequestException(
          'Para emitir Factura electrónica (F001) es obligatorio asignar un cliente con RUC válido de 11 dígitos.',
        );
      }
      if (!customer.address?.trim()) {
        throw new BadRequestException(
          'Para emitir Factura el cliente debe tener dirección registrada.',
        );
      }
    }

    if (dto.invoiceType === 'BOLETA' && fiscalTotal >= 700) {
      if (isComodin || docNumber.length < 8) {
        throw new BadRequestException(
          `Por disposición de SUNAT, las Boletas por montos mayores o iguales a S/ 700.00 (monto facturable: S/ ${fiscalTotal.toFixed(2)}) requieren identificar al cliente con DNI o Carnet de Extranjería.`,
        );
      }
    }

    const userNotes = dto.notes?.replace(/\[\s*ANULADA\s*\]/gi, '').trim();
    const voucherNote = appliedVoucher
      ? `[VALE CANJEADO: ${appliedVoucher.code} por S/ ${appliedVoucher.amount.toFixed(2)}]`
      : null;
    const combinedNotes =
      [userNotes, voucherNote].filter(Boolean).join(' | ') || undefined;

    const voucherClaim = appliedVoucher
      ? { id: appliedVoucher.id, customerId: appliedVoucher.customerId }
      : undefined;

    if (!requiresSplit) {
      const [createdSale] = await this.saveSales(
        options.idempotencyKey,
        sellerId,
        [
          this.buildSale({
            items: processedItems,
            payments: dto.payments,
            invoiceType: dto.invoiceType,
            customerId: customer.id,
            sellerId,
            proformaId: dto.proformaId,
            notes: combinedNotes,
          }),
        ],
        voucherClaim,
      );

      return this.emitInvoice(createdSale);
    }

    const internalTotal = Number((grandTotal - fiscalTotal).toFixed(2));
    const { fiscalPayments, internalPayments } = this.splitPaymentsByAmount(
      dto.payments,
      Math.max(0, Number((fiscalTotal - voucherDiscount).toFixed(2))),
      internalTotal,
    );

    // Las dos partes se guardan juntas: o quedan ambas o ninguna
    const [fiscalSale, internalSale] = await this.saveSales(
      options.idempotencyKey,
      sellerId,
      [
        this.buildSale({
          items: taxableItems,
          payments: fiscalPayments,
          invoiceType: dto.invoiceType,
          customerId: customer.id,
          sellerId,
          proformaId: dto.proformaId,
          notes: [
            combinedNotes,
            `[DESGLOSE FISCAL 🟢] Parte facturable de orden mixta (Total operación: S/ ${grandTotal.toFixed(2)})`,
          ]
            .filter(Boolean)
            .join(' | '),
        }),
        {
          ...this.buildSale({
            items: nonTaxableItems,
            payments: internalPayments,
            invoiceType: 'NOTA_VENTA',
            customerId: customer.id,
            sellerId,
            proformaId: null,
            notes: userNotes || undefined,
          }),
          linkNote: (fiscalCode: string) =>
            `[DESGLOSE INTERNO 🔴] Repuestos sin factura vinculados a ${fiscalCode}${proformaCodeRef ? ` (Proforma ${proformaCodeRef})` : ''}`,
        },
      ],
      voucherClaim,
    );

    return {
      ...(await this.emitInvoice(fiscalSale)),
      wasSplit: true,
      splitInternalSale: internalSale,
    };
  }

  private async findByKey(idempotencyKey: string, sellerId: string) {
    const sale = await this.prisma.sale.findUnique({
      where: { idempotencyKey },
      select: { id: true, sellerId: true },
    });
    if (!sale) return null;
    if (sale.sellerId !== sellerId) {
      throw new ConflictException('La clave de la operación ya fue utilizada.');
    }
    return this.salesRepo.findSaleById(sale.id);
  }

  private async saveSales(
    idempotencyKey: string | undefined,
    sellerId: string,
    sales: CreateSaleData[],
    voucher?: { id: string; customerId: string },
  ) {
    if (idempotencyKey) sales[0] = { ...sales[0], idempotencyKey };
    try {
      return await this.salesRepo.createSales(sales, voucher);
    } catch (error) {
      // Dos envíos simultáneos del mismo cobro: gana uno y el otro lo recibe
      const existing =
        idempotencyKey && (await this.findByKey(idempotencyKey, sellerId));
      if (existing) {
        throw new ConflictException(
          `Este cobro ya se registró como ${existing.code}.`,
        );
      }
      throw error;
    }
  }

  async assertCanAccess(saleId: string, onlySellerId?: string) {
    if (onlySellerId) await this.getSaleById(saleId, onlySellerId);
  }

  /** Reintenta el envío de un comprobante pendiente o rechazado */
  async retryInvoice(saleId: string) {
    const sale = await this.salesRepo.findSaleById(saleId);
    const status = sale.invoice?.status;
    if (status !== 'PENDING_TRANSMISSION' && status !== 'REJECTED') {
      throw new BadRequestException(
        'Esta venta no tiene un comprobante pendiente de envío.',
      );
    }
    return this.emitInvoice(sale, true);
  }

  /**
   * Revisión automática: primero consulta y solo envía si NubeFact no tiene
   * el comprobante, para no duplicarlo.
   */
  async syncInvoice(saleId: string) {
    const sale = await this.salesRepo.findSaleById(saleId);
    const invoice = sale.invoice;
    if (invoice?.status !== 'PENDING_TRANSMISSION') return sale;

    const found = await this.nubefactService.consultComprobante(
      invoice.type,
      invoice.series,
      invoice.correlative,
    );
    if (!found) return this.emitInvoice(sale, true, true);
    return this.saveInvoiceResult(saleId, found, true);
  }

  private saveInvoiceResult(
    saleId: string,
    response: NubefactEmitResponse,
    automatic: boolean,
  ) {
    return this.salesRepo.updateInvoice(saleId, {
      status: response.status,
      externalId: response.externalId,
      errorMessage: response.errorMessage || null,
      // Una respuesta sin datos no borra el PDF ni el hash ya guardados
      ...(response.qrCodeUrl ? { qrCodeUrl: response.qrCodeUrl } : {}),
      ...(response.pdfUrl ? { pdfUrl: response.pdfUrl } : {}),
      ...(response.cdrHash ? { cdrHash: response.cdrHash } : {}),
      lastCheckedAt: new Date(),
      countAttempt: automatic,
    });
  }

  /**
   * Envía a NubeFact una venta YA guardada. Un fallo nunca deshace la venta:
   * el comprobante queda pendiente o rechazado y se puede reintentar.
   */
  private async emitInvoice(sale: any, isRetry = false, automatic = false) {
    const invoice = sale?.invoice;
    if (!invoice || invoice.type === 'NOTA_VENTA') return sale;

    const total = Number(sale.totalAmount);
    const payload = {
      invoiceType: invoice.type as 'BOLETA' | 'FACTURA',
      series: invoice.series,
      correlative: invoice.correlative,
      issuedAt: new Date(invoice.issuedAt),
      customer: {
        documentNumber: sale.customer.documentNumber,
        name: sale.customer.name,
        address: sale.customer.address,
        email: sale.customer.email,
      },
      subtotal: Number(sale.subtotal),
      igvAmount: Number(sale.igvAmount),
      totalAmount: total,
      items: sale.details.map((d: any) => ({
        code: d.product.internalCode,
        description: d.product.name,
        quantity: d.quantity,
        unitPriceWithIgv: Number(d.unitPrice),
        subtotalWithIgv: Number(d.subtotal),
      })),
    };

    // Un número ocupado por otro documento no debe adoptarse al reintentar
    const numberTaken = invoice.errorMessage?.startsWith('NUMERO_OCUPADO');
    const response = await this.nubefactService.emitComprobante(payload, {
      consultIfExists: isRetry && !numberTaken,
    });

    return this.saveInvoiceResult(sale.id, response, automatic);
  }

  private buildSale(params: {
    items: CreateSaleData['items'];
    payments: CreateSaleDto['payments'];
    invoiceType: 'BOLETA' | 'FACTURA' | 'NOTA_VENTA';
    customerId: string;
    sellerId: string;
    proformaId?: string | null;
    notes?: string;
  }): CreateSaleData {
    const total = Number(
      params.items.reduce((acc, i) => acc + i.subtotal, 0).toFixed(2),
    );
    // Base imponible sumada línea por línea, igual que la envía NubeFact
    const subtotal = Number(
      params.items
        .reduce((acc, i) => acc + Number((i.subtotal / 1.18).toFixed(2)), 0)
        .toFixed(2),
    );
    const series =
      params.invoiceType === 'FACTURA'
        ? process.env['NUBEFACT_SERIE_FACTURA']?.trim() || 'F001'
        : params.invoiceType === 'BOLETA'
          ? process.env['NUBEFACT_SERIE_BOLETA']?.trim() || 'B001'
          : 'NV01';

    return {
      proformaId: params.proformaId,
      customerId: params.customerId,
      sellerId: params.sellerId,
      subtotal,
      igvAmount: Number((total - subtotal).toFixed(2)),
      totalAmount: total,
      notes: params.notes,
      items: params.items,
      payments: params.payments,
      invoice: {
        type: params.invoiceType,
        series,
        status: series === 'NV01' ? 'ACCEPTED' : 'PENDING_TRANSMISSION',
      },
    };
  }

  private splitPaymentsByAmount(
    payments: CreateSaleDto['payments'],
    fiscalTarget: number,
    internalTarget: number,
  ) {
    let remainingFiscal = fiscalTarget;
    const fiscalPayments: CreateSaleDto['payments'] = [];
    const internalPayments: CreateSaleDto['payments'] = [];

    for (const pay of payments) {
      const amt = Number(pay.amount);
      if (remainingFiscal <= 0.009) {
        internalPayments.push({ ...pay, amount: Number(amt.toFixed(2)) });
      } else if (amt <= remainingFiscal + 0.009) {
        fiscalPayments.push({ ...pay, amount: Number(amt.toFixed(2)) });
        remainingFiscal = Number((remainingFiscal - amt).toFixed(2));
      } else {
        const forFiscal = Number(remainingFiscal.toFixed(2));
        const forInternal = Number((amt - remainingFiscal).toFixed(2));
        fiscalPayments.push({
          method: pay.method,
          amount: forFiscal,
          operationCode: pay.operationCode,
        });
        internalPayments.push({
          method: pay.method,
          amount: forInternal,
          operationCode: pay.operationCode,
        });
        remainingFiscal = 0;
      }
    }

    const sumInternal = internalPayments.reduce((acc, p) => acc + p.amount, 0);
    if (
      internalPayments.length > 0 &&
      Math.abs(sumInternal - internalTarget) > 0.001
    ) {
      internalPayments[0].amount = Number(
        (internalPayments[0].amount + (internalTarget - sumInternal)).toFixed(
          2,
        ),
      );
    }

    return { fiscalPayments, internalPayments };
  }

  async getSalesPage(q: PageParams, sellerId?: string) {
    const { items, total } = await this.salesRepo.findSalesPage(q, sellerId);
    return toPage(items, total, q);
  }

  /** El margen usa costos: solo lo reciben quienes pueden verlos */
  getSalesSummary(sellerId: string | undefined, canSeeCost: boolean) {
    return this.salesRepo.salesSummary(sellerId, canSeeCost);
  }

  async getAllSales(sellerId?: string) {
    return this.salesRepo.findAllSales(sellerId);
  }

  async getSaleById(id: string, onlySellerId?: string) {
    const sale = await this.salesRepo.findSaleById(id);
    if (onlySellerId && sale.sellerId !== onlySellerId) {
      throw new NotFoundException('Venta no encontrada.');
    }
    return sale;
  }

  async cancelSale(saleId: string, userId: string, reason: string) {
    const sale = await this.salesRepo.findSaleById(saleId);
    if (sale.notes?.includes('[ANULADA]')) {
      throw new BadRequestException('Esta venta ya se encuentra anulada.');
    }
    if ((await this.prisma.saleReturn.count({ where: { saleId } })) > 0) {
      throw new ConflictException('La venta tiene devoluciones registradas; no se puede anular.');
    }
    await this.voidFiscalDocument(sale, reason);
    return this.salesRepo.cancelSale(saleId, userId, reason);
  }

  /**
   * Un comprobante aceptado por SUNAT sigue siendo válido aunque la venta se anule aquí:
   * primero se da de baja en NubeFact y solo si eso funciona se anula la venta.
   */
  private async voidFiscalDocument(sale: any, reason: string) {
    const invoice = sale.invoice;
    if (!invoice || invoice.type === 'NOTA_VENTA' || invoice.status === 'ANULLED') return;
    if (!this.nubefactService.isConfigured()) return;
    if (String(invoice.externalId ?? '').startsWith('DEMO-')) return; // comprobante simulado

    let accepted = invoice.status === 'ACCEPTED';
    if (invoice.status === 'PENDING_TRANSMISSION') {
      // Puede haber llegado a NubeFact aunque aquí figure pendiente
      const found = await this.nubefactService.consultComprobante(invoice.type, invoice.series, invoice.correlative);
      if (found?.status === 'PENDING_TRANSMISSION' && found.errorMessage?.startsWith('No se pudo consultar')) {
        throw new ConflictException('No se pudo verificar el comprobante en NubeFact. Intente de nuevo en unos minutos.');
      }
      if (found?.status === 'PENDING_TRANSMISSION') {
        throw new ConflictException('El comprobante aún está en trámite con SUNAT. Espere su respuesta para anularlo.');
      }
      accepted = found?.status === 'ACCEPTED';
    }
    if (!accepted) return; // rechazado o inexistente en NubeFact: no hay nada que dar de baja

    const result = await this.nubefactService.anularComprobante(
      invoice.type,
      invoice.series,
      invoice.correlative,
      reason,
    );
    if (!result.ok) {
      throw new ConflictException(
        `No se pudo dar de baja ${invoice.fullCode} en NubeFact: ${result.message}. La venta no fue anulada.`,
      );
    }
  }
}
