/** Perú no tiene horario de verano: siempre UTC-5 */
const LIMA_OFFSET_MS = 5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const DASHBOARD_PERIODS = ['today', '7d', 'month'] as const;
export type DashboardPeriod = (typeof DASHBOARD_PERIODS)[number];

export interface PeriodRange {
  from: Date;
  to: Date;
  /** Mismo tramo transcurrido del periodo anterior, para comparar en justicia */
  previousFrom: Date;
  previousTo: Date;
  /** Días (AAAA-MM-DD, hora de Lima) que dibuja el gráfico */
  chartDays: string[];
  chartFrom: Date;
}

export function limaDay(date: Date): string {
  return new Date(date.getTime() - LIMA_OFFSET_MS).toISOString().slice(0, 10);
}

/** Medianoche de Lima expresada en UTC */
function limaMidnight(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month, day) + LIMA_OFFSET_MS);
}

export function periodRange(period: DashboardPeriod, now: Date): PeriodRange {
  const local = new Date(now.getTime() - LIMA_OFFSET_MS);
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth();
  const day = local.getUTCDate();
  const today = limaMidnight(year, month, day);

  let from: Date;
  let previousFrom: Date;
  if (period === 'month') {
    from = limaMidnight(year, month, 1);
    previousFrom = limaMidnight(year, month - 1, 1);
  } else {
    const length = period === '7d' ? 7 : 1;
    from = new Date(today.getTime() - (length - 1) * DAY_MS);
    previousFrom = new Date(from.getTime() - length * DAY_MS);
  }

  // El mes anterior puede ser más corto: no se pasa del inicio del actual
  const previousTo = new Date(
    Math.min(previousFrom.getTime() + (now.getTime() - from.getTime()), from.getTime()),
  );

  // "Hoy" se grafica junto a los 6 días previos para dar contexto
  const chartFrom =
    period === 'month' ? from : new Date(today.getTime() - 6 * DAY_MS);
  const chartDays: string[] = [];
  for (let t = chartFrom.getTime(); t <= today.getTime(); t += DAY_MS) {
    chartDays.push(limaDay(new Date(t)));
  }

  return { from, to: now, previousFrom, previousTo, chartDays, chartFrom };
}
