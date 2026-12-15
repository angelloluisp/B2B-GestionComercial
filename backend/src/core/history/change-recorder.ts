import type { ChangeSource, Prisma } from '@prisma/client';
import { isFeatureEnabled } from '../features/feature-flags.js';

/** Quién y por qué origen se hace un cambio; se guarda en el historial */
export interface AuditContext {
  userId?: string | null;
  source: ChangeSource;
}

/**
 * El historial solo se escribe con FEATURE_PRICE_HISTORY=true. Con la bandera apagada
 * estas funciones no hacen nada y la aplicación se comporta exactamente como antes.
 */
export const historyEnabled = (): boolean => isFeatureEnabled('FEATURE_PRICE_HISTORY');

const same = (a: number | null, b: number) => a !== null && Math.abs(a - b) < 0.005;

export async function recordTierChange(
  tx: Prisma.TransactionClient,
  productId: string,
  tier: number,
  oldPrice: number | null,
  newPrice: number,
  ctx?: AuditContext,
): Promise<void> {
  if (!ctx || !historyEnabled() || same(oldPrice, newPrice)) return;
  await tx.priceHistory.create({
    data: {
      productId, kind: 'SALE_TIER', tier, oldValue: oldPrice, newValue: newPrice,
      source: ctx.source, changedById: ctx.userId ?? null,
    },
  });
}

export async function recordCostChange(
  tx: Prisma.TransactionClient,
  productId: string,
  supplierId: string,
  oldCost: number | null,
  newCost: number,
  ctx?: AuditContext,
): Promise<void> {
  if (!ctx || !historyEnabled() || same(oldCost, newCost)) return;
  await tx.priceHistory.create({
    data: {
      productId, supplierId, kind: 'COST', oldValue: oldCost, newValue: newCost,
      source: ctx.source, changedById: ctx.userId ?? null,
    },
  });
}

export async function recordStockChange(
  tx: Prisma.TransactionClient,
  productId: string,
  supplierId: string,
  oldStock: number | null,
  newStock: number,
  ctx?: AuditContext,
): Promise<void> {
  if (!ctx || !historyEnabled() || oldStock === newStock) return;
  await tx.stockMovement.create({
    data: {
      productId, supplierId, oldStock, newStock, delta: newStock - (oldStock ?? 0),
      source: ctx.source, changedById: ctx.userId ?? null,
    },
  });
}
