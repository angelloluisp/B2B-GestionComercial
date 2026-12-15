import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environment.development';
import type {
  CreateWebQuotePayload,
  FeaturedProduct,
  WebQuoteDetail,
  WebQuotePage,
  WebQuoteStatus,
} from '../models/web-quote.model';

@Injectable({ providedIn: 'root' })
export class WebQuotesApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiUrl;

  /** Contador de solicitudes nuevas que alimenta la campana del panel */
  readonly unreadCount = signal(0);

  // ── Público (landing) ──────────────────────────────────────────────
  featuredProducts(): Observable<FeaturedProduct[]> {
    return this.http.get<FeaturedProduct[]>(`${this.baseUrl}/public/catalog/featured`);
  }

  submit(payload: CreateWebQuotePayload): Observable<{ ok: boolean }> {
    return this.http.post<{ ok: boolean }>(`${this.baseUrl}/public/web-quotes`, payload);
  }

  // ── Panel interno ──────────────────────────────────────────────────
  list(filters: {
    query?: string;
    status?: WebQuoteStatus | '';
    page: number;
    pageSize: number;
  }): Observable<WebQuotePage> {
    let params = new HttpParams().set('page', filters.page).set('pageSize', filters.pageSize);
    if (filters.query?.trim()) params = params.set('query', filters.query.trim());
    if (filters.status) params = params.set('status', filters.status);
    return this.http.get<WebQuotePage>(`${this.baseUrl}/web-quotes`, { params });
  }

  /** Abrir el detalle marca la solicitud como vista en el servidor */
  detail(id: string): Observable<WebQuoteDetail> {
    return this.http.get<WebQuoteDetail>(`${this.baseUrl}/web-quotes/${id}`);
  }

  setStatus(id: string, status: WebQuoteStatus): Observable<WebQuoteDetail> {
    return this.http.patch<WebQuoteDetail>(`${this.baseUrl}/web-quotes/${id}/status`, { status });
  }

  refreshUnread(): void {
    this.http
      .get<{ count: number }>(`${this.baseUrl}/web-quotes/unread-count`, { headers: { 'X-Silent': '1' } })
      .pipe(tap((r) => this.unreadCount.set(r.count)))
      .subscribe({ error: () => undefined });
  }
}
