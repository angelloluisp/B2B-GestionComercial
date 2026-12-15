import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../core/prisma/prisma.service.js';
import { recordCostChange, recordStockChange, recordTierChange } from '../../../../core/history/change-recorder.js';
import { isFeatureEnabled } from '../../../../core/features/feature-flags.js';
import type { BulkImportDto, BulkProductRowDto } from '../dtos/bulk-import.dto.js';

export interface BulkRowResult {
  row: number;
  internalCode: string;
  status: 'ok' | 'skipped' | 'error';
  message?: string;
}

export interface BulkImportResult {
  dryRun: boolean;
  total: number;
  created: number; // En dryRun: cuántas se crearían
  skipped: number;
  errors: number;
  rows: BulkRowResult[];
}

@Injectable()
export class BulkImportService {
  constructor(private readonly prisma: PrismaService) {}

  async import(dto: BulkImportDto, userId?: string): Promise<BulkImportResult> {
    // Funcionalidad temporal: apagada, el endpoint "no existe"
    if (!isFeatureEnabled('FEATURE_BULK_PRODUCT_IMPORT')) {
      throw new NotFoundException();
    }

    const codes = dto.rows.map((r) => r.internalCode?.trim()).filter((c): c is string => !!c);
    const barcodes = dto.rows.map((r) => r.barcode?.trim()).filter((c): c is string => !!c);
    const rucs = [...new Set(dto.rows.map((r) => r.supplierRuc?.trim()).filter((c): c is string => !!c))];

    const [existingCodes, existingBarcodes, suppliers] = await Promise.all([
      this.prisma.product.findMany({ where: { internalCode: { in: codes } }, select: { internalCode: true } }),
      barcodes.length
        ? this.prisma.product.findMany({ where: { barcode: { in: barcodes } }, select: { barcode: true } })
        : Promise.resolve([]),
      rucs.length
        ? this.prisma.supplier.findMany({ where: { ruc: { in: rucs } }, select: { id: true, ruc: true } })
        : Promise.resolve([]),
    ]);
    const codeSet = new Set(existingCodes.map((p) => p.internalCode.toLowerCase()));
    const barcodeSet = new Set(existingBarcodes.map((p) => p.barcode).filter((b): b is string => !!b));
    const supplierByRuc = new Map(suppliers.map((s) => [s.ruc, s.id]));

    const seenCodes = new Set<string>();
    const seenBarcodes = new Set<string>();
    const results: BulkRowResult[] = [];
    const toCreate: { row: BulkProductRowDto; supplierId?: string }[] = [];

    for (const row of dto.rows) {
      const code = row.internalCode?.trim() ?? '';
      const fail = (message: string, status: 'error' | 'skipped' = 'error') =>
        results.push({ row: row.row, internalCode: code, status, message });

      const problems: string[] = [];
      if (!code) problems.push('falta el código');
      if (!row.name?.trim()) problems.push('falta el nombre');
      if (!row.brand?.trim()) problems.push('falta la marca');
      if (!row.category?.trim()) problems.push('falta la categoría');
      if (row.price1 == null || row.price1 <= 0) problems.push('falta el precio 1 (mayor a 0)');
      if (row.minStock != null && !Number.isInteger(row.minStock)) problems.push('el stock mínimo debe ser entero');
      const ladder = [row.price1, row.price2, row.price3].filter((p): p is number => p != null && p > 0);
      if (ladder.some((p, i) => i > 0 && p > ladder[i - 1] + 0.005)) problems.push('los precios deben ir de mayor a menor (precio 1 ≥ 2 ≥ 3)');
      if ([row.price2, row.price3, row.costPrice].some((p) => p != null && p < 0)) problems.push('hay precios negativos');

      const hasStock = row.stock != null && row.stock > 0;
      let supplierId: string | undefined;
      const ruc = row.supplierRuc?.trim();
      if (ruc) {
        supplierId = supplierByRuc.get(ruc);
        if (!supplierId) problems.push(`el proveedor con RUC ${ruc} no existe`);
      }
      if (row.stock != null && !Number.isInteger(row.stock)) problems.push('el stock debe ser entero');
      if (hasStock) {
        if (!ruc) problems.push('con stock se necesita el RUC del proveedor');
        if (row.costPrice == null || row.costPrice <= 0) problems.push('con stock se necesita el costo');
      }

      if (problems.length) {
        fail(problems.join('; '));
        continue;
      }

      const key = code.toLowerCase();
      if (seenCodes.has(key)) { fail('código repetido en el archivo', 'skipped'); continue; }
      if (codeSet.has(key)) { fail('ya existe en el catálogo', 'skipped'); continue; }
      const barcode = row.barcode?.trim();
      if (barcode && (seenBarcodes.has(barcode) || barcodeSet.has(barcode))) {
        fail('código de barras repetido o ya registrado', 'skipped');
        continue;
      }
      seenCodes.add(key);
      if (barcode) seenBarcodes.add(barcode);

      toCreate.push({ row, supplierId });
      results.push({ row: row.row, internalCode: code, status: 'ok' });
    }

    if (!dto.dryRun && toCreate.length) {
      await this.prisma.$transaction(async (tx) => {
        for (const { row, supplierId } of toCreate) {
          const tiers = [row.price1, row.price2, row.price3]
            .map((price, i) => ({ tier: i + 1, price }))
            .filter((t): t is { tier: number; price: number } => t.price != null && t.price > 0);
          const created = await tx.product.create({
            data: {
              internalCode: row.internalCode!.trim(),
              barcode: row.barcode?.trim() || null,
              name: row.name!.trim(),
              brand: row.brand!.trim(),
              category: row.category!.trim(),
              minStock: row.minStock ?? 5,
              isTaxable: row.isTaxable ?? true,
              priceTiers: { create: tiers.map((t) => ({ tier: t.tier, price: new Prisma.Decimal(t.price) })) },
              ...(supplierId && row.stock != null && row.stock > 0 && {
                stocks: {
                  create: [{
                    supplierId,
                    supplierSku: row.supplierSku?.trim() || null,
                    stock: row.stock,
                    costPrice: new Prisma.Decimal(row.costPrice!),
                  }],
                },
              }),
            },
          });
          const audit = { userId, source: 'BULK_IMPORT' as const };
          for (const t of tiers) await recordTierChange(tx, created.id, t.tier, null, t.price, audit);
          if (supplierId && row.stock != null && row.stock > 0) {
            await recordCostChange(tx, created.id, supplierId, null, row.costPrice!, audit);
            await recordStockChange(tx, created.id, supplierId, null, row.stock, audit);
          }
        }
      }, { timeout: 60_000, maxWait: 10_000 });
    }

    return {
      dryRun: dto.dryRun,
      total: dto.rows.length,
      created: toCreate.length,
      skipped: results.filter((r) => r.status === 'skipped').length,
      errors: results.filter((r) => r.status === 'error').length,
      rows: results.sort((a, b) => a.row - b.row),
    };
  }
}
