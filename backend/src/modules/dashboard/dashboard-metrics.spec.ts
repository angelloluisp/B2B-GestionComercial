import { describe, expect, it } from 'vitest';
import { businessMetrics, type SaleRow } from './dashboard-metrics.js';
import { periodRange } from './dashboard-period.js';

// 10 dic 2026, 15:00 en Lima
const now = new Date('2026-12-10T20:00:00Z');

const sale = (createdAt: string, total: number, cost: number): SaleRow => ({
  createdAt: new Date(createdAt),
  subtotal: total / 1.18,
  totalAmount: total,
  seller: 'ana',
  details: [
    { productId: 'p', supplierId: 's', name: 'Filtro', quantity: 1, subtotal: total, costPrice: cost },
  ],
  payments: [{ method: 'CASH', amount: total }],
});

describe('periodRange', () => {
  it('"hoy" empieza a medianoche de Lima y se compara con ayer a la misma hora', () => {
    const range = periodRange('today', now);
    expect(range.from.toISOString()).toBe('2026-12-10T05:00:00.000Z');
    expect(range.previousFrom.toISOString()).toBe('2026-12-09T05:00:00.000Z');
    expect(range.previousTo.toISOString()).toBe('2026-12-09T20:00:00.000Z');
    expect(range.chartDays).toHaveLength(7);
    expect(range.chartDays.at(-1)).toBe('2026-12-10');
  });

  it('el mes anterior más corto no se solapa con el actual', () => {
    const range = periodRange('month', new Date('2026-03-31T20:00:00Z'));
    expect(range.previousTo.toISOString()).toBe('2026-03-01T05:00:00.000Z');
  });
});

describe('businessMetrics', () => {
  it('resta devoluciones y asigna cada venta a su día de Lima', () => {
    const result = businessMetrics(
      [
        sale('2026-12-10T14:00:00Z', 118, 60),
        sale('2026-12-10T03:00:00Z', 236, 100), // 9 dic a las 22:00 en Lima
        sale('2026-12-09T15:00:00Z', 59, 30),
      ],
      [
        {
          createdAt: new Date('2026-12-10T16:00:00Z'),
          totalRefund: 118,
          seller: 'ana',
          items: [{ productId: 'p', name: 'Filtro', quantity: 1, subtotal: 118, unitCost: 60 }],
        },
      ],
      periodRange('today', now),
    );

    expect(result.current.netSales).toBe(0);
    expect(result.current.margin).toBe(0);
    expect(result.current.salesCount).toBe(1);
    expect(result.previous.netSales).toBe(59); // la de las 22:00 queda fuera del tramo
    expect(result.daily.at(-2)).toEqual({ date: '2026-12-09', total: 295 });
    expect(result.topProducts).toEqual([]);
    expect(result.payments[0]).toEqual({ method: 'CASH', amount: 118 });
  });
});
