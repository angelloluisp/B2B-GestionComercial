import { limaDay, type PeriodRange } from './dashboard-period.js';

export interface SaleRow {
  createdAt: Date;
  subtotal: number; // sin IGV
  totalAmount: number;
  seller: string;
  details: {
    productId: string;
    supplierId: string;
    name: string;
    quantity: number;
    subtotal: number;
    costPrice: number;
  }[];
  payments: { method: string; amount: number }[];
}

export interface ReturnRow {
  createdAt: Date;
  totalRefund: number;
  seller: string;
  items: {
    productId: string;
    name: string;
    quantity: number;
    subtotal: number;
    unitCost: number;
  }[];
}

const round = (value: number) => Math.round(value * 100) / 100;
const within = (date: Date, from: Date, to: Date) => date >= from && date <= to;

function totals(sales: SaleRow[], returns: ReturnRow[]) {
  let net = 0;
  let gross = 0;
  let revenue = 0; // sin IGV, igual que el margen del historial de ventas
  let cost = 0;

  for (const sale of sales) {
    net += sale.totalAmount;
    gross += sale.totalAmount;
    revenue += sale.subtotal;
    for (const d of sale.details) cost += d.costPrice * d.quantity;
  }
  for (const ret of returns) {
    net -= ret.totalRefund;
    revenue -= ret.totalRefund / 1.18;
    for (const item of ret.items) cost -= item.unitCost * item.quantity;
  }

  const margin = revenue - cost;
  return {
    netSales: round(net),
    margin: round(margin),
    marginPercent: revenue > 0 ? round((margin / revenue) * 100) : 0,
    salesCount: sales.length,
    averageTicket: sales.length ? round(gross / sales.length) : 0,
  };
}

export function businessMetrics(
  allSales: SaleRow[],
  allReturns: ReturnRow[],
  range: PeriodRange,
) {
  const sales = allSales.filter((s) => within(s.createdAt, range.from, range.to));
  const returns = allReturns.filter((r) => within(r.createdAt, range.from, range.to));
  // El límite superior del periodo anterior no incluye el inicio del actual
  const isPrevious = (date: Date) =>
    date >= range.previousFrom && date < range.previousTo;

  const daily = new Map(range.chartDays.map((day) => [day, 0]));
  const addDay = (date: Date, amount: number) => {
    const day = limaDay(date);
    if (daily.has(day)) daily.set(day, daily.get(day)! + amount);
  };
  allSales.forEach((s) => addDay(s.createdAt, s.totalAmount));
  allReturns.forEach((r) => addDay(r.createdAt, -r.totalRefund));

  const payments = new Map<string, number>(
    ['CASH', 'YAPE_PLIN', 'CARD_POS', 'BANK_TRANSFER'].map((m) => [m, 0]),
  );
  const sellers = new Map<string, number>();
  const products = new Map<string, { name: string; units: number; amount: number }>();
  const addSeller = (name: string, amount: number) =>
    sellers.set(name, (sellers.get(name) ?? 0) + amount);
  const addProduct = (id: string, name: string, units: number, amount: number) => {
    const current = products.get(id) ?? { name, units: 0, amount: 0 };
    current.units += units;
    current.amount += amount;
    products.set(id, current);
  };

  for (const sale of sales) {
    addSeller(sale.seller, sale.totalAmount);
    for (const p of sale.payments) {
      payments.set(p.method, (payments.get(p.method) ?? 0) + p.amount);
    }
    for (const d of sale.details) addProduct(d.productId, d.name, d.quantity, d.subtotal);
  }
  for (const ret of returns) {
    addSeller(ret.seller, -ret.totalRefund);
    for (const i of ret.items) addProduct(i.productId, i.name, -i.quantity, -i.subtotal);
  }

  return {
    current: totals(sales, returns),
    previous: totals(
      allSales.filter((s) => isPrevious(s.createdAt)),
      allReturns.filter((r) => isPrevious(r.createdAt)),
    ),
    daily: [...daily].map(([date, total]) => ({ date, total: round(total) })),
    payments: [...payments].map(([method, amount]) => ({ method, amount: round(amount) })),
    sellers: [...sellers]
      .map(([name, total]) => ({ name, total: round(total) }))
      .sort((a, b) => b.total - a.total),
    topProducts: [...products.values()]
      .filter((p) => p.units > 0)
      .sort((a, b) => b.units - a.units || b.amount - a.amount)
      .slice(0, 5)
      .map((p) => ({ ...p, amount: round(p.amount) })),
  };
}
