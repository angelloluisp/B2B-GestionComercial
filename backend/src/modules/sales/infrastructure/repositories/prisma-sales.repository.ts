import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service.js';
import {
  ISalesRepository,
  CreateSaleData,
  InvoiceUpdate,
} from '../../domain/repositories/sales.repository.interface.js';
import { Prisma } from '@prisma/client';
import { historyEnabled, recordStockChange } from '../../../../core/history/change-recorder.js';
import {
  nextSequence,
  formatCode,
} from '../../../../core/sequence/next-sequence.js';

const SALE_INCLUDE = {
  customer: true,
  details: { include: { product: true, supplier: true } },
  payments: true,
  invoice: true,
} as const;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class PrismaSalesRepository implements ISalesRepository {
  constructor(private readonly prisma: PrismaService) {}

  async createSales(
    sales: CreateSaleData[],
    voucher?: { id: string; customerId: string },
  ): Promise<any[]> {
    return this.prisma.$transaction(
      async (tx) => {
        // 1. Descontar todo el stock primero, en orden fijo para evitar interbloqueos
        const items = sales
          .flatMap((sale) => sale.items)
          .sort((a, b) => a.productId.localeCompare(b.productId));
        for (const item of items) {
          await this.takeStock(tx, item, sales[0].sellerId);
        }

        // 2. Crear ventas y comprobantes con correlativos atómicos
        const year = new Date().getFullYear();
        const created: { id: string; code: string }[] = [];

        for (const data of sales) {
          const code = formatCode(
            `VNT-${year}`,
            await nextSequence(tx, `VNT-${year}`),
            5,
          );
          const correlative = await nextSequence(tx, data.invoice.series);
          const fullCode = formatCode(data.invoice.series, correlative, 7);
          const previous = created.at(-1);
          const link =
            previous && data.linkNote ? data.linkNote(previous.code) : null;

          const sale = await tx.sale.create({
            data: {
              code,
              idempotencyKey: data.idempotencyKey,
              proformaId: data.proformaId || null,
              customerId: data.customerId,
              sellerId: data.sellerId,
              subtotal: new Prisma.Decimal(data.subtotal),
              igvAmount: new Prisma.Decimal(data.igvAmount),
              totalAmount: new Prisma.Decimal(data.totalAmount),
              notes:
                [data.notes, link].filter(Boolean).join(' | ') || undefined,
              details: {
                create: data.items.map((i) => ({
                  productId: i.productId,
                  supplierId: i.supplierId,
                  quantity: i.quantity,
                  unitPrice: new Prisma.Decimal(i.unitPrice),
                  priceTier: i.priceTier,
                  costPrice: new Prisma.Decimal(i.costPrice),
                  subtotal: new Prisma.Decimal(i.subtotal),
                })),
              },
              payments: {
                create: data.payments.map((p) => ({
                  method: p.method,
                  amount: new Prisma.Decimal(p.amount),
                  receivedAmount: p.receivedAmount
                    ? new Prisma.Decimal(p.receivedAmount)
                    : null,
                  changeAmount: p.changeAmount
                    ? new Prisma.Decimal(p.changeAmount)
                    : null,
                  operationCode: p.operationCode,
                })),
              },
              invoice: {
                create: {
                  type: data.invoice.type,
                  series: data.invoice.series,
                  correlative,
                  fullCode,
                  status: data.invoice.status,
                },
              },
            },
          });
          created.push({ id: sale.id, code });

          if (data.proformaId) {
            // Reclamo atómico: dos cobros de la misma proforma no pueden pasar
            const claimed = await tx.proforma.updateMany({
              where: {
                id: data.proformaId,
                status: { notIn: ['CONVERTED', 'REJECTED'] },
              },
              data: { status: 'CONVERTED' },
            });
            if (claimed.count !== 1) {
              throw new ConflictException(
                'Esta proforma ya fue convertida o rechazada.',
              );
            }
            await tx.proformaStatusLog.create({
              data: {
                proformaId: data.proformaId,
                status: 'CONVERTED',
                changedById: data.sellerId,
                reason: `Convertida a venta exitosa con código ${code} y comprobante ${fullCode}.`,
              },
            });
          }
        }

        // 3. Canjear el vale dentro de la misma transacción
        if (voucher) {
          const claimed = await tx.creditVoucher.updateMany({
            where: {
              id: voucher.id,
              customerId: voucher.customerId,
              status: 'ACTIVE',
            },
            data: {
              status: 'REDEEMED',
              redeemedAt: new Date(),
              redeemedSaleId: created[0].id,
            },
          });
          if (claimed.count !== 1) {
            throw new ConflictException('El vale ya no está disponible.');
          }
        }

        const result = [];
        for (const sale of created) {
          result.push(
            await tx.sale.findUnique({
              where: { id: sale.id },
              include: SALE_INCLUDE,
            }),
          );
        }
        return result;
      },
      { maxWait: 10000, timeout: 20000 },
    );
  }

  /** Descuenta stock de forma condicional: nunca queda negativo */
  private async takeStock(
    tx: Prisma.TransactionClient,
    item: CreateSaleData['items'][number],
    userId?: string,
  ) {
    const records = await tx.supplierProductStock.findMany({
      where: { productId: item.productId },
      include: { product: true },
      orderBy: { stock: 'desc' },
    });

    if (records.length === 0) {
      throw new BadRequestException(
        'El repuesto no tiene existencias ni proveedores registrados en Kardex.',
      );
    }

    // Primero el proveedor pedido; si no alcanza, el de mayor lote
    const requested = UUID_RE.test(item.supplierId)
      ? records.filter((r) => r.supplierId === item.supplierId)
      : [];
    const candidates = [
      ...requested,
      ...records.filter((r) => r.supplierId !== item.supplierId),
    ];

    for (const record of candidates) {
      const { count } = await tx.supplierProductStock.updateMany({
        where: { id: record.id, stock: { gte: item.quantity } },
        data: { stock: { decrement: item.quantity } },
      });
      if (count === 1) {
        item.supplierId = record.supplierId;
        item.costPrice = Number(record.costPrice);
        if (historyEnabled()) {
          // Se lee el valor real tras el descuento: es exacto aunque haya ventas simultáneas
          const after = await tx.supplierProductStock.findUniqueOrThrow({
            where: { id: record.id },
            select: { stock: true },
          });
          await recordStockChange(tx, item.productId, record.supplierId, after.stock + item.quantity, after.stock, {
            userId,
            source: 'SALE',
          });
        }
        return;
      }
    }

    throw new BadRequestException(
      `Stock insuficiente para "${records[0].product.name}". Disponible en mayor lote: ${records[0].stock} u., Solicitado: ${item.quantity} u.`,
    );
  }

  async updateInvoice(saleId: string, data: InvoiceUpdate): Promise<any> {
    const { countAttempt, ...fields } = data;
    // Si la venta se anuló mientras se consultaba, no se pisa su estado
    await this.prisma.invoice.updateMany({
      where: { saleId, status: { not: 'ANULLED' } },
      data: {
        ...fields,
        ...(countAttempt ? { syncAttempts: { increment: 1 } } : {}),
      },
    });
    return this.findSaleById(saleId);
  }

  async findSaleById(id: string): Promise<any> {
    const sale = await this.prisma.sale.findUnique({
      where: { id },
      include: {
        customer: true,
        seller: { select: { email: true } },
        details: { include: { product: true, supplier: true } },
        payments: true,
        invoice: true,
      },
    });
    if (!sale) throw new NotFoundException('Venta no encontrada.');
    return sale;
  }

  /** Ventas que no están anuladas (por comprobante anulado o marca en notas) */
  private readonly notCancelled = {
    // notes puede ser null: sin el OR, NOT(contains) descartaría esas ventas
    AND: [
      { NOT: { invoice: { is: { status: 'ANULLED' as const } } } },
      { OR: [{ notes: null }, { NOT: { notes: { contains: '[ANULADA]' } } }] },
    ],
  };

  async findSalesPage(
    q: { page: number; pageSize: number; search?: string },
    sellerId?: string,
  ): Promise<{ items: any[]; total: number }> {
    const search = q.search?.trim();
    const where = {
      ...(sellerId ? { sellerId } : {}),
      ...(search
        ? {
            OR: [
              { code: { contains: search, mode: 'insensitive' as const } },
              { customer: { name: { contains: search, mode: 'insensitive' as const } } },
              { customer: { documentNumber: { contains: search } } },
              { invoice: { is: { fullCode: { contains: search, mode: 'insensitive' as const } } } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.sale.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          customer: true,
          seller: { select: { email: true } },
          details: { include: { product: true } },
          payments: true,
          invoice: true,
        },
      }),
      this.prisma.sale.count({ where }),
    ]);
    return { items, total };
  }

  /** Cifras del encabezado sobre TODAS las ventas (no solo la página visible) */
  async salesSummary(sellerId?: string, withMargin = true) {
    const base = { ...(sellerId ? { sellerId } : {}), ...this.notCancelled };
    const [agg, invoices] = await Promise.all([
      this.prisma.sale.aggregate({ where: base, _count: { _all: true }, _sum: { totalAmount: true, subtotal: true } }),
      this.prisma.sale.count({ where: { ...base, invoice: { is: { type: { not: 'NOTA_VENTA' } } } } }),
    ]);
    let margin: number | null = null;
    if (withMargin) {
      const revenue = Number(agg._sum.subtotal ?? 0);
      const cost = await this.prisma.saleDetail.findMany({
        where: { sale: base },
        select: { costPrice: true, quantity: true },
      });
      const totalCost = cost.reduce((a, d) => a + Number(d.costPrice ?? 0) * d.quantity, 0);
      margin = revenue === 0 ? 0 : Number((((revenue - totalCost) / revenue) * 100).toFixed(1));
    }
    return {
      activeCount: agg._count._all,
      totalAmount: Number(agg._sum.totalAmount ?? 0),
      invoicesCount: invoices,
      margin,
    };
  }

  async findAllSales(sellerId?: string): Promise<any[]> {
    return this.prisma.sale.findMany({
      ...(sellerId ? { where: { sellerId } } : {}),
      orderBy: { createdAt: 'desc' },
      include: {
        customer: true,
        seller: { select: { email: true } },
        details: { include: { product: true } },
        payments: true,
        invoice: true,
      },
    });
  }

  async cancelSale(
    saleId: string,
    cancelledById: string,
    reason: string,
  ): Promise<any> {
    return this.prisma.$transaction(async (tx) => {
      // Bloquea la venta: anulaciones y devoluciones simultáneas hacen cola
      await tx.$queryRaw`SELECT id FROM "Sale" WHERE id = ${saleId}::uuid FOR UPDATE`;

      const sale = await tx.sale.findUnique({
        where: { id: saleId },
        include: {
          details: true,
          invoice: true,
          _count: { select: { returns: true } },
        },
      });

      if (!sale) throw new NotFoundException('Venta no encontrada.');

      if (sale.notes?.includes('[ANULADA]')) {
        throw new BadRequestException('Esta venta ya se encuentra anulada.');
      }

      if (sale._count.returns > 0) {
        throw new ConflictException(
          'La venta tiene devoluciones registradas; no se puede anular.',
        );
      }

      // El vale usado en esta venta vuelve a quedar disponible
      await tx.creditVoucher.updateMany({
        where: { redeemedSaleId: saleId, status: 'REDEEMED' },
        data: { status: 'ACTIVE', redeemedAt: null, redeemedSaleId: null },
      });

      for (const item of sale.details) {
        if (item.supplierId) {
          await tx.supplierProductStock.updateMany({
            where: {
              productId: item.productId,
              supplierId: item.supplierId,
            },
            data: { stock: { increment: item.quantity } },
          });
          if (historyEnabled()) {
            const after = await tx.supplierProductStock.findFirst({
              where: { productId: item.productId, supplierId: item.supplierId },
              select: { stock: true },
            });
            if (after) {
              await recordStockChange(tx, item.productId, item.supplierId, after.stock - item.quantity, after.stock, {
                userId: cancelledById,
                source: 'SALE_CANCEL',
              });
            }
          }
        }
      }

      if (sale.invoice) {
        await tx.invoice.update({
          where: { id: sale.invoice.id },
          data: { status: 'ANULLED' },
        });
      }

      const auditNote = `[ANULADA] Motivo: ${reason} | Autorizado por: ${cancelledById} (${new Date().toISOString()})`;
      const updatedNotes = sale.notes
        ? `${sale.notes} | ${auditNote}`
        : auditNote;

      return tx.sale.update({
        where: { id: saleId },
        data: { notes: updatedNotes },
        include: {
          customer: true,
          invoice: true,
          payments: true,
          details: { include: { product: true } },
        },
      });
    });
  }

  async findCustomerById(id: string) {
    return this.prisma.customer.findUnique({
      where: { id },
      select: {
        id: true,
        documentNumber: true,
        name: true,
        address: true,
        email: true,
      },
    });
  }
}
