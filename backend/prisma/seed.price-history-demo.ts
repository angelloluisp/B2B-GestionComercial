// Historial de precios y stock de MUESTRA (6 meses hacia atrás) para probar el módulo.
// Uso, tras migrar:  pnpm exec tsx prisma/seed.price-history-demo.ts
// Reemplaza el historial de los productos que toca; no cambia los precios actuales.
import { PrismaClient, Prisma } from '@prisma/client';

const prisma = new PrismaClient();
const DAY = 86_400_000;
const MONTHS = 6;

// Generador pseudoaleatorio determinista: mismos datos en cada corrida
let seed = 42;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);

/** Serie mensual que termina en `finalValue`, con variaciones de ±1 % a ±7 % */
function monthlySeries(finalValue: number, trend: number): number[] {
  const values = [finalValue];
  for (let i = 1; i < MONTHS; i++) {
    const step = (rnd() * 0.06 + 0.01) * (rnd() < 0.7 ? trend : -trend);
    values.unshift(Math.max(0.5, Math.round((values[0] / (1 + step)) * 100) / 100));
  }
  return values;
}

async function main() {
  const users = await prisma.user.findMany({
    where: { role: { in: ['ADMIN', 'MANAGER'] }, isActive: true },
    select: { id: true },
  });
  const pick = () => users[Math.floor(rnd() * users.length)]?.id ?? null;

  const products = await prisma.product.findMany({
    where: { isActive: true },
    include: { priceTiers: true, stocks: true },
    orderBy: { internalCode: 'asc' },
    take: 12,
  });

  let rows = 0;
  for (const product of products) {
    await prisma.priceHistory.deleteMany({ where: { productId: product.id } });
    await prisma.stockMovement.deleteMany({ where: { productId: product.id } });
    const trend = rnd() < 0.7 ? 1 : -1; // La mayoría de los productos sube

    const at = (monthIndex: number, extraDays = 0) =>
      new Date(Date.now() - (MONTHS - 1 - monthIndex) * 30 * DAY + (extraDays - rnd() * 6) * DAY);

    const writes: Prisma.PriceHistoryCreateManyInput[] = [];

    for (const tier of product.priceTiers) {
      const values = monthlySeries(Number(tier.price), trend);
      values.forEach((v, m) => {
        if (m > 0 && v === values[m - 1]) return;
        writes.push({
          productId: product.id, kind: 'SALE_TIER', tier: tier.tier,
          oldValue: m === 0 ? null : values[m - 1], newValue: v,
          source: 'DEMO', changedById: m === 0 ? null : pick(),
          createdAt: m === MONTHS - 1 ? new Date(Date.now() - (2 + rnd() * 8) * DAY) : at(m),
        });
      });
    }
    for (const st of product.stocks) {
      const values = monthlySeries(Number(st.costPrice), trend);
      values.forEach((v, m) => {
        if (m > 0 && v === values[m - 1]) return;
        writes.push({
          productId: product.id, kind: 'COST', supplierId: st.supplierId,
          oldValue: m === 0 ? null : values[m - 1], newValue: v,
          source: 'DEMO', changedById: m === 0 ? null : pick(),
          createdAt: m === MONTHS - 1 ? new Date(Date.now() - (3 + rnd() * 8) * DAY) : at(m, 1),
        });
      });
    }
    await prisma.priceHistory.createMany({ data: writes });
    rows += writes.length;

    // Movimientos de stock: alta inicial y reposiciones/ajustes hasta llegar al stock actual
    for (const st of product.stocks) {
      const moves = [{ delta: 0, kind: 'start' as const }, ...Array.from({ length: 3 }, () => ({ delta: Math.round(rnd() * 20) - 6, kind: 'move' as const }))];
      let stock = Math.max(0, st.stock - moves.reduce((a, m) => a + m.delta, 0));
      const initial = stock;
      const data: Prisma.StockMovementCreateManyInput[] = [
        { productId: product.id, supplierId: st.supplierId, oldStock: null, newStock: initial, delta: initial, source: 'DEMO', changedById: null, createdAt: at(0) },
      ];
      moves.slice(1).forEach((m, i) => {
        const next = stock + m.delta;
        data.push({
          productId: product.id, supplierId: st.supplierId, oldStock: stock, newStock: next, delta: m.delta,
          source: 'DEMO', changedById: pick(), createdAt: at(i + 2, 2),
        });
        stock = next;
      });
      await prisma.stockMovement.createMany({ data });
    }
  }
  console.log(`✅ Historial de muestra: ${products.length} productos, ${rows} cambios de precio, 6 meses.`);
}

main().finally(() => prisma.$disconnect());
