export interface CreateSaleData {
  proformaId?: string | null;
  idempotencyKey?: string;
  customerId: string;
  sellerId: string;
  subtotal: number;
  igvAmount: number;
  totalAmount: number;
  notes?: string;
  /** Texto que enlaza con la venta creada justo antes en la misma operación */
  linkNote?: (previousCode: string) => string;
  items: {
    productId: string;
    supplierId: string;
    quantity: number;
    unitPrice: number;
    priceTier: number;
    costPrice: number;
    subtotal: number;
  }[];
  payments: {
    method: 'CASH' | 'CARD_POS' | 'BANK_TRANSFER' | 'YAPE_PLIN';
    amount: number;
    receivedAmount?: number;
    changeAmount?: number;
    operationCode?: string;
  }[];
  invoice: {
    type: 'BOLETA' | 'FACTURA' | 'NOTA_VENTA';
    series: string;
    status: 'PENDING_TRANSMISSION' | 'ACCEPTED';
  };
}

export interface InvoiceUpdate {
  status: 'PENDING_TRANSMISSION' | 'ACCEPTED' | 'REJECTED';
  externalId?: string | null;
  qrCodeUrl?: string | null;
  pdfUrl?: string | null;
  cdrHash?: string | null;
  errorMessage?: string | null;
  lastCheckedAt?: Date;
  /** Suma una revisión automática */
  countAttempt?: boolean;
}

export const SALES_REPOSITORY = Symbol('SALES_REPOSITORY');

export interface ISalesRepository {
  /** Crea todas las ventas de una operación en una sola transacción */
  createSales(
    sales: CreateSaleData[],
    voucher?: { id: string; customerId: string },
  ): Promise<any[]>;
  updateInvoice(saleId: string, data: InvoiceUpdate): Promise<any>;
  findSaleById(id: string): Promise<any>;
  findAllSales(sellerId?: string): Promise<any[]>;
  findSalesPage(
    q: { page: number; pageSize: number; search?: string },
    sellerId?: string,
  ): Promise<{ items: any[]; total: number }>;
  salesSummary(
    sellerId?: string,
    withMargin?: boolean,
  ): Promise<{ activeCount: number; totalAmount: number; invoicesCount: number; margin: number | null }>;
  cancelSale(
    saleId: string,
    cancelledById: string,
    reason: string,
  ): Promise<any>;
  findCustomerById(id: string): Promise<{
    id: string;
    documentNumber: string;
    name: string;
    address?: string | null;
    email?: string | null;
  } | null>;
}
