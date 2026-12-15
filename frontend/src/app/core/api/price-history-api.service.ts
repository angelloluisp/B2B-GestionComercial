import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import { environment } from '../../../environments/environment.development';

export type Granularity = 'month' | 'fortnight';

export interface HistorySeries {
  key: string; label: string; kind: 'SALE_TIER' | 'COST';
  current: number | null; first: number | null; delta: number | null; pct: number | null;
}
export interface HistoryPoint { label: string; date: string; values: Record<string, number | null> }
export interface HistoryChange {
  id: string; date: string; series: string; label: string;
  oldValue: number | null; newValue: number; source: string; user: string | null;
}
export interface PriceHistoryResult {
  product: { id: string; internalCode: string; name: string; brand: string | null; category: string | null };
  months: number; granularity: Granularity; canSeeCost: boolean;
  series: HistorySeries[]; points: HistoryPoint[]; changes: HistoryChange[];
}
export interface StockChange {
  id: string; date: string; supplier: string; oldStock: number | null; newStock: number;
  delta: number; source: string; user: string | null;
}

@Injectable({ providedIn: 'root' })
export class PriceHistoryApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/price-history/products`;

  prices(id: string, months: number, granularity: Granularity): Observable<PriceHistoryResult> {
    const params = new HttpParams().set('months', months).set('granularity', granularity);
    return this.http.get<PriceHistoryResult>(`${this.base}/${id}`, { params });
  }

  stock(id: string, months: number): Observable<StockChange[]> {
    return this.http.get<StockChange[]>(`${this.base}/${id}/stock`, { params: new HttpParams().set('months', months) });
  }
}
