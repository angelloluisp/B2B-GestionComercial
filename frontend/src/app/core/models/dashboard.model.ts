export type DashboardPeriod = 'today' | '7d' | 'month';

export interface BusinessTotals {
  netSales: number;
  margin: number;
  marginPercent: number;
  salesCount: number;
  averageTicket: number;
}

export interface BusinessSummary {
  period: DashboardPeriod;
  attention: {
    pendingApprovals: number;
    pendingInvoices: number;
    rejectedInvoices: number;
    toReplenish: number;
  };
  redeemedVouchers: number;
  current: BusinessTotals;
  previous: BusinessTotals;
  daily: { date: string; total: number }[];
  payments: { method: string; amount: number }[];
  sellers: { name: string; total: number }[];
  topProducts: { name: string; units: number; amount: number }[];
}

export interface InventorySummary {
  counts: { toReplenish: number; outOfStock: number; guaranteeUnits: number };
  replenish: {
    id: string;
    code: string;
    name: string;
    minStock: number;
    stock: number;
    suppliers: string;
    suggested: number;
  }[];
  guarantee: { id: string; code: string; name: string; supplier: string; quantity: number }[];
  recentReturns: {
    code: string;
    createdAt: string;
    condition: 'GOOD_CONDITION' | 'DEFECTIVE';
    reason: string;
    items: { name: string; quantity: number }[];
  }[];
  topRotation: { code: string; name: string; units: number; stock: number }[];
}
