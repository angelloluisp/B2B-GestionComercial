export type PaymentMethod = 'CASH' | 'CARD_POS' | 'BANK_TRANSFER' | 'YAPE_PLIN';
export type InvoiceType = 'BOLETA' | 'FACTURA' | 'NOTA_VENTA';
export type InvoiceStatus = 'PENDING_TRANSMISSION' | 'ACCEPTED' | 'REJECTED' | 'ANULLED';

export interface PaymentItem {
  id?: string;
  method: PaymentMethod;
  amount: number;
  receivedAmount?: number;
  changeAmount?: number;
  operationCode?: string;
  createdAt?: string;
}

export interface SaleDetailItem {
  id?: string;
  productId: string;
  supplierId: string;
  quantity: number;
  unitPrice: number;
  priceTier: number;
  costPrice?: number;
  subtotal: number;
  product?: {
    internalCode: string;
    name: string;
    brand: string;
  };
  supplier?: {
    name: string;
    ruc: string;
  };
}

export interface InvoiceItem {
  id: string;
  saleId: string;
  type: InvoiceType;
  series: string;
  correlative: number;
  fullCode: string;
  status: InvoiceStatus;
  externalId?: string;
  cdrHash?: string;
  pdfUrl?: string;
  lastCheckedAt?: string | null;
  errorMessage?: string;
  issuedAt: string;
}

export interface Sale {
  id: string;
  code: string;
  proformaId?: string | null;
  customerId: string;
  sellerId: string;
  subtotal: number;
  igvAmount: number;
  totalAmount: number;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  customer?: {
    id: string;
    name: string;
    documentNumber: string;
    type: 'NATURAL' | 'BUSINESS';
    email?: string;
    phone?: string;
    address?: string;
  };
  seller?: {
    email: string;
  };
  details: SaleDetailItem[];
  payments: PaymentItem[];
  invoice?: InvoiceItem | null;
}

export interface CreateSalePayload {
  proformaId?: string;
  customerId: string;
  invoiceType: InvoiceType;
  voucherCode?: string;
  notes?: string;
  items: {
    productId: string;
    supplierId: string;
    quantity: number;
    unitPrice: number;
    priceTier: number;
  }[];
  payments: {
    method: PaymentMethod;
    amount: number;
    receivedAmount?: number;
    changeAmount?: number;
    operationCode?: string;
  }[];
}

export type ReturnCondition = 'GOOD_CONDITION' | 'DEFECTIVE';
export type CreditVoucherStatus = 'ACTIVE' | 'REDEEMED' | 'EXPIRED';

export interface CreditVoucher {
  id: string;
  code: string;
  saleReturnId: string;
  customerId: string;
  amount: string | number;
  status: CreditVoucherStatus;
  redeemedSaleId?: string | null;
  redeemedAt?: string | null;
  expiresAt: string;
  createdAt: string;
  customer?: {
    id: string;
    name: string;
    documentNumber: string;
  };
  saleReturn?: {
    id: string;
    code: string;
    reason: string;
  };
}

export interface SaleReturnItem {
  id: string;
  saleReturnId: string;
  productId: string;
  supplierId: string;
  quantity: number;
  unitPrice: string | number;
  subtotal: string | number;
  condition: ReturnCondition;
  product?: {
    id?: string;
    internalCode: string;
    name: string;
  };
  supplier?: {
    id?: string;
    name: string;
  };
}

export interface SaleReturn {
  id: string;
  code: string;
  saleId: string;
  customerId: string;
  processedById: string;
  condition: ReturnCondition;
  reason: string;
  totalRefund: string | number;
  createdAt: string;
  sale?: {
    id: string;
    code: string;
    invoice?: { fullCode: string; type: InvoiceType } | null;
  };
  customer?: {
    id: string;
    name: string;
    documentNumber: string;
  };
  processedBy?: {
    id: string;
    email: string;
  };
  items: SaleReturnItem[];
  voucher?: CreditVoucher | null;
}

export interface CreateSaleReturnPayload {
  condition: ReturnCondition;
  reason: string;
  generateVoucher?: boolean;
  items: {
    productId: string;
    supplierId: string;
    quantity: number;
  }[];
}
