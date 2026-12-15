// backend/src/modules/sales/application/services/sales.service.spec.ts
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SalesService } from './sales.service.js';
import { BadRequestException } from '@nestjs/common';
import type { ISalesRepository } from '../../domain/repositories/sales.repository.interface.js';
import type { CreateSaleDto } from '../dtos/create-sale.dto.js';

describe('SalesService', () => {
  let service: SalesService;
  let repository: Partial<ISalesRepository>;
  let prisma: {
    proforma: {
      findUnique: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
    product: { findMany: ReturnType<typeof vi.fn> };
  };
  let nubefact: { emitComprobante: ReturnType<typeof vi.fn> };
  const baseItem = {
    productId: 'b1d03cb4-77bf-4f51-b8ea-b1981775f0a1',
    supplierId: 'c2d03cb4-77bf-4f51-b8ea-b1981775f0a2',
    quantity: 2,
    unitPrice: 50, // total: S/ 100.00
    priceTier: 1,
  };

  beforeEach(() => {
    // Las series no deben depender del .env de quien ejecuta las pruebas
    delete process.env["NUBEFACT_SERIE_BOLETA"];
    delete process.env["NUBEFACT_SERIE_FACTURA"];
    repository = {
      findCustomerById: vi.fn(),
      createSales: vi.fn(),
      updateInvoice: vi.fn(),
      findAllSales: vi.fn(),
      findSaleById: vi.fn(),
      cancelSale: vi.fn(),
    };

    prisma = {
      proforma: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      product: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: baseItem.productId,
            internalCode: 'FLT-001',
            name: 'Filtro de Aceite',
            isActive: true,
            isTaxable: true,
            priceTiers: [
              { tier: 1, price: 50 },
              { tier: 2, price: 45 },
              { tier: 3, price: 36 },
            ],
            quantityTiers: [],
          },
        ]),
      },
    };

    nubefact = {
      emitComprobante: vi.fn().mockResolvedValue({
        accepted: true,
        externalId: 'MOCK-EXT-001',
        cdrHash: 'MOCK-HASH-001',
        qrCodeUrl: 'https://mock.qr/001',
      }),
    };

    service = new SalesService(
      repository as ISalesRepository,
      prisma as any,
      nubefact as any,
    );
  });

  it('debe ignorar el unitPrice enviado por el cliente y recalcular con el catálogo oficial (H01)', async () => {
    vi.mocked(repository.findCustomerById!).mockResolvedValue({
      id: 'cust-uuid',
      documentNumber: '71234567',
    } as any);
    // Cliente intenta enviar unitPrice = 0 con pago 0
    const zeroPriceItem = { ...baseItem, unitPrice: 0 };
    const dto: CreateSaleDto = {
      customerId: 'cust-uuid',
      invoiceType: 'BOLETA',
      items: [zeroPriceItem],
      payments: [{ method: 'CASH', amount: 0 }],
    };

    // Debe fallar por descuadre porque el servidor recalculó al precio real S/ 100.00
    await expect(service.createSale(dto, 'seller-uuid')).rejects.toThrow(
      /no coincide con el total de la venta \(S\/ 100.00\)/,
    );
  });

  it('debe rechazar ventas directas con nivel 3 si no cuentan con proforma aprobada (H02)', async () => {
    const tier3Item = { ...baseItem, priceTier: 3 };
    const dto: CreateSaleDto = {
      customerId: 'cust-uuid',
      invoiceType: 'BOLETA',
      items: [tier3Item],
      payments: [{ method: 'CASH', amount: 72 }],
    };

    await expect(service.createSale(dto, 'seller-uuid')).rejects.toThrow(
      'Las ventas con Precio 3 (mayorista) requieren obligatoriamente de una proforma aprobada por gerencia.',
    );
  });

  it('debe lanzar BadRequestException si la venta no contiene ítems', async () => {
    const dto = {
      items: [],
      payments: [{ method: 'CASH', amount: 100 }],
    } as unknown as CreateSaleDto;

    await expect(service.createSale(dto, 'seller-uuid')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('debe lanzar BadRequestException si el pago no cuadra con el monto total', async () => {
    const dto: CreateSaleDto = {
      customerId: 'cust-uuid',
      invoiceType: 'BOLETA',
      items: [baseItem], // Total = S/ 100.00
      payments: [{ method: 'CASH', amount: 80 }], // Descuadre (faltan S/ 20.00)
    };

    await expect(service.createSale(dto, 'seller-uuid')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('debe exigir cliente con RUC válido de 11 dígitos al emitir FACTURA', async () => {
    vi.mocked(repository.findCustomerById!).mockResolvedValue({
      id: 'cust-uuid',
      documentNumber: '12345678', // Solo 8 dígitos (DNI)
    } as any);

    const dto: CreateSaleDto = {
      customerId: 'cust-uuid',
      invoiceType: 'FACTURA',
      items: [baseItem],
      payments: [{ method: 'CASH', amount: 100 }],
    };

    await expect(service.createSale(dto, 'seller-uuid')).rejects.toThrow(
      'Para emitir Factura electrónica (F001) es obligatorio asignar un cliente con RUC válido de 11 dígitos.',
    );
  });

  it('debe exigir identificación en BOLETA si el monto total es >= S/ 700.00 y el cliente es comodín', async () => {
    vi.mocked(repository.findCustomerById!).mockResolvedValue({
      id: 'cust-uuid',
      documentNumber: '00000000', // Cliente mostrador / comodín
    } as any);

    // 15 unidades a S/ 50.00 del catálogo oficial = S/ 750.00
    const expensiveItem = { ...baseItem, quantity: 15 };

    const dto: CreateSaleDto = {
      customerId: 'cust-uuid',
      invoiceType: 'BOLETA',
      items: [expensiveItem],
      payments: [{ method: 'CASH', amount: 750 }],
    };

    await expect(service.createSale(dto, 'seller-uuid')).rejects.toThrow(
      /Por disposición de SUNAT, las Boletas por montos mayores o iguales a S\/ 700.00/,
    );
  });

  it('debe lanzar BadRequestException si la proforma está en PENDING_APPROVAL', async () => {
    prisma.proforma.findUnique.mockResolvedValue({
      id: 'prof-uuid',
      status: 'PENDING_APPROVAL',
      expiresAt: new Date(Date.now() + 100000),
    });

    const dto: CreateSaleDto = {
      proformaId: 'prof-uuid',
      customerId: 'cust-uuid',
      invoiceType: 'BOLETA',
      items: [baseItem],
      payments: [{ method: 'CASH', amount: 100 }],
    };

    await expect(service.createSale(dto, 'seller-uuid')).rejects.toThrow(
      'No se puede procesar la venta: la proforma está pendiente de aprobación gerencial.',
    );
  });

  it('debe rechazar la venta si incluye Precio 3 pero la proforma asociada no está APPROVED (H02)', async () => {
    prisma.proforma.findUnique.mockResolvedValue({
      id: 'prof-tier1',
      status: 'PENDING', // Proforma común no aprobada
      expiresAt: new Date(Date.now() + 100000),
    });

    const dto: CreateSaleDto = {
      proformaId: 'prof-tier1',
      customerId: 'cust-uuid',
      invoiceType: 'BOLETA',
      items: [{ ...baseItem, priceTier: 3 }],
      payments: [{ method: 'CASH', amount: 72 }],
    };

    await expect(service.createSale(dto, 'seller-uuid')).rejects.toThrow(
      'Para procesar una venta con Precio 3, la proforma debe contar con aprobación gerencial previa (APPROVED).',
    );
  });

  it('debe rechazar la venta directa si el producto está marcado como inactivo (H08)', async () => {
    prisma.product.findMany.mockResolvedValue([
      {
        id: baseItem.productId,
        name: 'Filtro Descontinuado',
        isActive: false, // Producto inactivo
        priceTiers: [{ tier: 1, price: 50 }],
      },
    ]);

    const dto: CreateSaleDto = {
      customerId: 'cust-uuid',
      invoiceType: 'BOLETA',
      items: [baseItem],
      payments: [{ method: 'CASH', amount: 100 }],
    };

    await expect(service.createSale(dto, 'seller-uuid')).rejects.toThrow(
      /se encuentra inactivo y no puede ser vendido/,
    );
  });

  it('debe calcular Subtotal, IGV (18%), generar la serie correspondiente y persistir la transacción', async () => {
    vi.mocked(repository.findCustomerById!).mockResolvedValue({
      id: 'cust-uuid',
      documentNumber: '71234567',
    } as any);
    vi.mocked(repository.createSales!).mockResolvedValue([
      { id: 'sale-uuid', invoice: { type: 'NOTA_VENTA' } },
    ]);

    const dto: CreateSaleDto = {
      customerId: 'cust-uuid',
      invoiceType: 'BOLETA',
      items: [baseItem], // Total = S/ 100.00
      payments: [{ method: 'CASH', amount: 100 }],
    };

    await service.createSale(dto, 'seller-uuid');

    expect(repository.createSales).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          totalAmount: 100,
          subtotal: 84.75, // 100 / 1.18 = 84.745... -> redondeado a 84.75
          igvAmount: 15.25, // 100 - 84.75 = 15.25
          // El correlativo lo asigna el repositorio dentro de la transacción
          invoice: {
            type: 'BOLETA',
            series: 'B001',
            status: 'PENDING_TRANSMISSION',
          },
        }),
      ],
      undefined,
    );
  });

  it('no debe llamar a NubeFact si la venta no se pudo guardar', async () => {
    vi.mocked(repository.findCustomerById!).mockResolvedValue({
      id: 'cust-uuid',
      documentNumber: '71234567',
    } as any);
    vi.mocked(repository.createSales!).mockRejectedValue(
      new BadRequestException('Stock insuficiente'),
    );

    await expect(
      service.createSale(
        {
          customerId: 'cust-uuid',
          invoiceType: 'BOLETA',
          items: [baseItem],
          payments: [{ method: 'CASH', amount: 100 }],
        },
        'seller-uuid',
      ),
    ).rejects.toThrow('Stock insuficiente');
    expect(nubefact.emitComprobante).not.toHaveBeenCalled();
  });

  it('debe rechazar Precio 3 con una proforma aprobada de otro cliente o por más cantidad', async () => {
    const proforma = {
      id: 'prof',
      status: 'APPROVED',
      customerId: 'otro-cliente',
      expiresAt: new Date(Date.now() + 100000),
      details: [
        { productId: baseItem.productId, priceTier: 3, quantity: 2, unitPrice: 36 },
      ],
    };
    prisma.proforma.findUnique.mockResolvedValue(proforma);
    const dto: CreateSaleDto = {
      proformaId: 'prof',
      customerId: 'cust-uuid',
      invoiceType: 'BOLETA',
      items: [{ ...baseItem, priceTier: 3 }],
      payments: [{ method: 'CASH', amount: 72 }],
    };

    await expect(service.createSale(dto, 'seller-uuid')).rejects.toThrow(
      'pertenece a otro cliente',
    );

    prisma.proforma.findUnique.mockResolvedValue({
      ...proforma,
      customerId: 'cust-uuid',
    });
    await expect(
      service.createSale(
        { ...dto, items: [{ ...baseItem, priceTier: 3, quantity: 60 }] },
        'seller-uuid',
      ),
    ).rejects.toThrow('La cantidad supera la aprobada');
  });

  describe('anulación y baja del comprobante', () => {
    const accepted = (extra: object = {}) => ({
      id: 's1', notes: null,
      invoice: { type: 'BOLETA', series: 'B001', correlative: 5, fullCode: 'B001-0000005', status: 'ACCEPTED', externalId: 'B001-0000005', ...extra },
    });
    const wire = (invoiceSale: object, nf: object) => {
      vi.mocked(repository.findSaleById!).mockResolvedValue(invoiceSale as never);
      vi.mocked(repository.cancelSale!).mockResolvedValue({ ok: true } as never);
      (prisma as any).saleReturn = { count: vi.fn().mockResolvedValue(0) };
      return new SalesService(repository as ISalesRepository, prisma as any, nf as any);
    };

    it('da de baja en NubeFact antes de anular una venta con comprobante aceptado', async () => {
      const nf = { isConfigured: () => true, anularComprobante: vi.fn().mockResolvedValue({ ok: true }) };
      await wire(accepted(), nf).cancelSale('s1', 'u1', 'error');
      expect(nf.anularComprobante).toHaveBeenCalledWith('BOLETA', 'B001', 5, 'error');
      expect(repository.cancelSale).toHaveBeenCalled();
    });

    it('si la baja falla, la venta NO se anula', async () => {
      const nf = { isConfigured: () => true, anularComprobante: vi.fn().mockResolvedValue({ ok: false, message: 'caído' }) };
      await expect(wire(accepted(), nf).cancelSale('s1', 'u1', 'x')).rejects.toThrow(/no fue anulada/);
      expect(repository.cancelSale).not.toHaveBeenCalled();
    });

    it('un comprobante simulado (DEMO-) o una nota de venta no pasan por NubeFact', async () => {
      const nf = { isConfigured: () => true, anularComprobante: vi.fn() };
      await wire(accepted({ externalId: 'DEMO-B001-0000005' }), nf).cancelSale('s1', 'u1', 'x');
      await wire(accepted({ type: 'NOTA_VENTA' }), nf).cancelSale('s1', 'u1', 'x');
      expect(nf.anularComprobante).not.toHaveBeenCalled();
    });

    it('no anula una venta con devoluciones ni ya anulada', async () => {
      const nf = { isConfigured: () => true, anularComprobante: vi.fn() };
      const svc = wire(accepted(), nf);
      (prisma as any).saleReturn.count.mockResolvedValue(1);
      await expect(svc.cancelSale('s1', 'u1', 'x')).rejects.toThrow(/devoluciones/);
      await expect(wire({ ...accepted(), notes: '[ANULADA] ya' }, nf).cancelSale('s1', 'u1', 'x')).rejects.toThrow(/ya se encuentra anulada/);
      expect(nf.anularComprobante).not.toHaveBeenCalled();
    });
  });
});
