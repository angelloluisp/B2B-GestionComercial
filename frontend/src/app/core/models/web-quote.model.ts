export type WebQuoteStatus = 'NEW' | 'SEEN' | 'ATTENDED';

export interface FeaturedProduct {
  id: string;
  name: string;
  category: string;
  brand: string;
  imageUrl: string | null;
}

export interface WebQuoteItem {
  id: string;
  productId: string | null;
  productName: string;
  quantity: number;
}

export interface WebQuoteSummary {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  company: string | null;
  city: string | null;
  status: WebQuoteStatus;
  createdAt: string;
  _count: { items: number };
}

export interface WebQuoteDetail extends Omit<WebQuoteSummary, '_count'> {
  message: string | null;
  consentAt: string;
  seenAt: string | null;
  items: WebQuoteItem[];
}

export interface WebQuotePage {
  items: WebQuoteSummary[];
  total: number;
  page: number;
  pageSize: number;
}

export interface CreateWebQuotePayload {
  fullName: string;
  phone: string;
  email?: string;
  company?: string;
  city?: string;
  message?: string;
  items: { productId?: string; productName?: string; quantity: number }[];
  acceptPrivacy: boolean;
  website?: string;
}
