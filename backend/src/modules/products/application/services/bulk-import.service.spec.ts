import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { BulkImportService } from './bulk-import.service.js';
import type { PrismaService } from '../../../../core/prisma/prisma.service.js';
import type { BulkImportDto } from '../dtos/bulk-import.dto.js';

const row = (n: number, extra: Record<string, unknown> = {}) => ({
  row: n, internalCode: `COD-${n}`, name: 'Producto', brand: 'Marca', category: 'Cat', price1: 10, ...extra,
});

describe('BulkImportService', () => {
  let service: BulkImportService;
  let tx: { product: { create: ReturnType<typeof vi.fn> } };
  let prisma: Record<string, unknown>;

  beforeEach(() => {
    process.env['FEATURE_BULK_PRODUCT_IMPORT'] = 'true';
    tx = { product: { create: vi.fn().mockResolvedValue({}) } };
    prisma = {
      product: { findMany: vi.fn().mockResolvedValue([]) },
      supplier: { findMany: vi.fn().mockResolvedValue([{ id: 'sup-1', ruc: '20500000011' }]) },
      $transaction: vi.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
    };
    service = new BulkImportService(prisma as unknown as PrismaService);
  });
  afterEach(() => { delete process.env['FEATURE_BULK_PRODUCT_IMPORT']; });

  it('con la bandera apagada el endpoint no existe', async () => {
    process.env['FEATURE_BULK_PRODUCT_IMPORT'] = 'false';
    await expect(service.import({ dryRun: false, rows: [row(1)] } as BulkImportDto)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('dryRun valida sin guardar', async () => {
    const r = await service.import({ dryRun: true, rows: [row(1), row(2)] } as BulkImportDto);
    expect(r).toMatchObject({ created: 2, errors: 0, dryRun: true });
    expect(prisma['$transaction']).not.toHaveBeenCalled();
  });

  it('crea productos con escalones de precio y stock del proveedor', async () => {
    const r = await service.import({
      dryRun: false,
      rows: [row(1, { price2: 9, supplierRuc: '20500000011', stock: 5, costPrice: 6 })],
    } as BulkImportDto);
    expect(r.created).toBe(1);
    const data = tx.product.create.mock.calls[0][0].data;
    expect(data.priceTiers.create.map((t: { tier: number }) => t.tier)).toEqual([1, 2]);
    expect(data.stocks.create[0]).toMatchObject({ supplierId: 'sup-1', stock: 5 });
  });

  it('reporta errores por fila y no frena las demás', async () => {
    const r = await service.import({
      dryRun: false,
      rows: [row(1), row(2, { name: '' }), row(3, { stock: 3 }), row(4, { supplierRuc: '999', stock: 1, costPrice: 1 })],
    } as BulkImportDto);
    expect(r.created).toBe(1);
    expect(r.errors).toBe(3);
    expect(r.rows.find((x) => x.row === 3)?.message).toContain('RUC');
    expect(r.rows.find((x) => x.row === 4)?.message).toContain('no existe');
  });

  it('omite códigos repetidos en el archivo y los que ya existen', async () => {
    (prisma['product'] as { findMany: ReturnType<typeof vi.fn> }).findMany.mockResolvedValueOnce([{ internalCode: 'cod-2' }]);
    const r = await service.import({ dryRun: true, rows: [row(1), row(1, { row: 5 }), row(2)] } as BulkImportDto);
    expect(r).toMatchObject({ created: 1, skipped: 2 });
  });
});
