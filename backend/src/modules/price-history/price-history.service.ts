import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service.js';
import { historyEnabled } from '../../core/history/change-recorder.js';

export type Granularity = 'month' | 'fortnight';

export interface SeriesInfo {
  key: string; // t1 | t2 | t3 | cost:<supplierId>
  label: string;
  kind: 'SALE_TIER' | 'COST';
  current: number | null;
  first: number | null; // Primer valor dentro de la ventana
  delta: number | null;
  pct: number | null;
}

const MONTHS_ES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const DAY = 86_400_000;

/** Fechas de corte (ascendentes): fin de cada mes, o cada 15 días hacia atrás desde hoy */
export function buildCutoffs(now: Date, months: number, granularity: Granularity): { at: Date; label: string }[] {
  if (granularity === 'fortnight') {
    const count = months * 2;
    return Array.from({ length: count }, (_, k) => {
      const at = new Date(now.getTime() - (count - 1 - k) * 15 * DAY);
      return { at, label: `${String(at.getDate()).padStart(2, '0')}/${String(at.getMonth() + 1).padStart(2, '0')}` };
    });
  }
  return Array.from({ length: months }, (_, k) => {
    const offset = months - 1 - k;
    const base = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const endOfMonth = new Date(base.getFullYear(), base.getMonth() + 1, 0, 23, 59, 59, 999);
    const at = offset === 0 ? now : endOfMonth;
    return { at, label: `${MONTHS_ES[base.getMonth()]} ${String(base.getFullYear()).slice(2)}` };
  });
}

@Injectable()
export class PriceHistoryService {
  constructor(private readonly prisma: PrismaService) {}

  private assertEnabled(): void {
    // Funcionalidad experimental: apagada, "no existe"
    if (!historyEnabled()) throw new NotFoundException();
  }

  async priceHistory(productId: string, months: number, granularity: Granularity, role: string) {
    this.assertEnabled();
    const canSeeCost = role !== 'SELLER';

    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { id: true, internalCode: true, name: true, brand: true, category: true },
    });
    if (!product) throw new NotFoundException('Producto no encontrado.');

    const rows = await this.prisma.priceHistory.findMany({
      where: { productId, ...(canSeeCost ? {} : { kind: 'SALE_TIER' }) },
      orderBy: { createdAt: 'asc' },
      include: { supplier: { select: { name: true } }, changedBy: { select: { email: true } } },
    });

    const keyOf = (r: (typeof rows)[number]) => (r.kind === 'SALE_TIER' ? `t${r.tier}` : `cost:${r.supplierId}`);
    const labelOf = (r: (typeof rows)[number]) =>
      r.kind === 'SALE_TIER' ? `Precio ${r.tier}` : `Costo · ${r.supplier?.name ?? 'Proveedor'}`;

    const seriesMeta = new Map<string, { label: string; kind: 'SALE_TIER' | 'COST' }>();
    for (const r of rows) if (!seriesMeta.has(keyOf(r))) seriesMeta.set(keyOf(r), { label: labelOf(r), kind: r.kind });
    const keys = [...seriesMeta.keys()].sort((a, b) => (a.startsWith('t') === b.startsWith('t') ? a.localeCompare(b) : a.startsWith('t') ? -1 : 1));

    const cutoffs = buildCutoffs(new Date(), months, granularity);
    const points = cutoffs.map(({ at, label }) => {
      const values: Record<string, number | null> = {};
      for (const key of keys) {
        let v: number | null = null;
        for (const r of rows) {
          if (keyOf(r) === key && r.createdAt <= at) v = Number(r.newValue);
        }
        values[key] = v;
      }
      return { label, date: at.toISOString(), values };
    });

    const series: SeriesInfo[] = keys.map((key) => {
      const meta = seriesMeta.get(key)!;
      const first = points.map((p) => p.values[key]).find((v) => v !== null) ?? null;
      const current = [...rows].reverse().find((r) => keyOf(r) === key);
      const cur = current ? Number(current.newValue) : null;
      const delta = first !== null && cur !== null ? Math.round((cur - first) * 100) / 100 : null;
      const pct = first && cur !== null ? Math.round(((cur - first) / first) * 1000) / 10 : null;
      return { key, label: meta.label, kind: meta.kind, current: cur, first, delta, pct };
    });

    const since = cutoffs[0].at.getTime() - (granularity === 'month' ? 31 * DAY : 15 * DAY);
    const changes = rows
      .filter((r) => r.createdAt.getTime() >= since)
      .reverse()
      .slice(0, 200)
      .map((r) => ({
        id: r.id,
        date: r.createdAt.toISOString(),
        series: keyOf(r),
        label: labelOf(r),
        oldValue: r.oldValue === null ? null : Number(r.oldValue),
        newValue: Number(r.newValue),
        source: r.source,
        user: r.changedBy?.email ?? null,
      }));

    return { product, months, granularity, canSeeCost, series, points, changes };
  }

  async stockHistory(productId: string, months: number) {
    this.assertEnabled();
    const since = new Date(Date.now() - months * 31 * DAY);
    const rows = await this.prisma.stockMovement.findMany({
      where: { productId, createdAt: { gte: since } },
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { supplier: { select: { name: true } }, changedBy: { select: { email: true } } },
    });
    return rows.map((r) => ({
      id: r.id,
      date: r.createdAt.toISOString(),
      supplier: r.supplier.name,
      oldStock: r.oldStock,
      newStock: r.newStock,
      delta: r.delta,
      source: r.source,
      user: r.changedBy?.email ?? null,
    }));
  }
}
