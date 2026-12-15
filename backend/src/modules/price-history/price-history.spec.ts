import { describe, it, expect, afterEach, vi } from 'vitest';
import { buildCutoffs } from './price-history.service.js';
import { recordTierChange, recordStockChange } from '../../core/history/change-recorder.js';
import type { Prisma } from '@prisma/client';

describe('buildCutoffs', () => {
  const now = new Date(2026, 11, 15, 12);
  it('mensual: 6 cortes, el último es hoy', () => {
    const c = buildCutoffs(now, 6, 'month');
    expect(c).toHaveLength(6);
    expect(c.map((x) => x.label)).toEqual(['Jul 26', 'Ago 26', 'Sep 26', 'Oct 26', 'Nov 26', 'Dic 26']);
    expect(c[5].at).toEqual(now);
    expect(c[0].at.getMonth()).toBe(6); // fin de julio
  });
  it('quincenal: 12 cortes separados 15 días', () => {
    const c = buildCutoffs(now, 6, 'fortnight');
    expect(c).toHaveLength(12);
    expect(c[11].at.getTime() - c[10].at.getTime()).toBe(15 * 86_400_000);
  });
});

describe('registro de cambios', () => {
  const tx = { priceHistory: { create: vi.fn() }, stockMovement: { create: vi.fn() } };
  const t = tx as unknown as Prisma.TransactionClient;
  const ctx = { userId: 'u1', source: 'MANUAL' as const };
  afterEach(() => { delete process.env['FEATURE_PRICE_HISTORY']; vi.clearAllMocks(); });

  it('con la bandera apagada no escribe nada', async () => {
    await recordTierChange(t, 'p', 1, 10, 12, ctx);
    await recordStockChange(t, 'p', 's', 1, 5, ctx);
    expect(tx.priceHistory.create).not.toHaveBeenCalled();
    expect(tx.stockMovement.create).not.toHaveBeenCalled();
  });

  it('con la bandera activa guarda usuario, valor anterior y nuevo', async () => {
    process.env['FEATURE_PRICE_HISTORY'] = 'true';
    await recordTierChange(t, 'p', 2, 10, 12, ctx);
    expect(tx.priceHistory.create.mock.calls[0][0].data).toMatchObject({ tier: 2, oldValue: 10, newValue: 12, changedById: 'u1' });
    await recordStockChange(t, 'p', 's', 4, 9, ctx);
    expect(tx.stockMovement.create.mock.calls[0][0].data).toMatchObject({ oldStock: 4, newStock: 9, delta: 5 });
  });

  it('ignora cambios que no cambian el valor', async () => {
    process.env['FEATURE_PRICE_HISTORY'] = 'true';
    await recordTierChange(t, 'p', 1, 10, 10, ctx);
    await recordStockChange(t, 'p', 's', 3, 3, ctx);
    expect(tx.priceHistory.create).not.toHaveBeenCalled();
    expect(tx.stockMovement.create).not.toHaveBeenCalled();
  });
});
