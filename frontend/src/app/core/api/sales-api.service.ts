import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import type { Page } from '../models/page.model';
import type {
  Sale,
  CreateSalePayload,
  SaleReturn,
  CreateSaleReturnPayload,
  CreditVoucher,
} from '../models/sale.model';
import { environment } from '../../../environments/environment.development';

export interface SalesSummary {
  activeCount: number; totalAmount: number; invoicesCount: number; margin: number | null;
}

@Injectable({
  providedIn: 'root',
})
export class SalesApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/sales`;

  createSale(payload: CreateSalePayload, idempotencyKey?: string): Observable<Sale> {
    return this.http.post<Sale>(this.baseUrl, payload, {
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
    });
  }

  page(q: { page: number; pageSize: number; search?: string }): Observable<Page<Sale>> {
    let params = new HttpParams().set('page', q.page).set('pageSize', q.pageSize);
    if (q.search?.trim()) params = params.set('search', q.search.trim());
    return this.http.get<Page<Sale>>(`${this.baseUrl}/page`, { params });
  }

  summary(): Observable<SalesSummary> {
    return this.http.get<SalesSummary>(`${this.baseUrl}/summary`);
  }

  getAll(): Observable<Sale[]> {
    return this.http.get<Sale[]>(this.baseUrl);
  }

  getById(id: string): Observable<Sale> {
    return this.http.get<Sale>(`${this.baseUrl}/${id}`);
  }

  retryInvoice(saleId: string): Observable<Sale> {
    return this.http.post<Sale>(`${this.baseUrl}/${saleId}/invoice/retry`, {});
  }

  cancelSale(saleId: string, reason: string): Observable<Sale> {
    return this.http.post<Sale>(`${this.baseUrl}/${saleId}/cancel`, { reason });
  }

  createReturn(saleId: string, payload: CreateSaleReturnPayload): Observable<SaleReturn> {
    return this.http.post<SaleReturn>(`${this.baseUrl}/${saleId}/returns`, payload);
  }

  getReturnsHistory(): Observable<SaleReturn[]> {
    return this.http.get<SaleReturn[]>(`${this.baseUrl}/returns/history`);
  }
  getActiveVouchers(customerId?: string): Observable<CreditVoucher[]> {
    let params = new HttpParams();
    if (customerId) {
      params = params.set('customerId', customerId);
    }
    return this.http.get<CreditVoucher[]>(`${this.baseUrl}/vouchers/active`, { params });
  }

  redeemVoucher(code: string, saleId?: string): Observable<CreditVoucher> {
    return this.http.post<CreditVoucher>(
      `${this.baseUrl}/vouchers/${encodeURIComponent(code)}/redeem`,
      {
        saleId,
      },
    );
  }
}
