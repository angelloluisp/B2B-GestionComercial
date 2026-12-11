import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment.development';
import type {
  BusinessSummary,
  DashboardPeriod,
  InventorySummary,
} from '../models/dashboard.model';

@Injectable({ providedIn: 'root' })
export class DashboardApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/dashboard`;

  business(period: DashboardPeriod): Observable<BusinessSummary> {
    return this.http.get<BusinessSummary>(`${this.baseUrl}/business`, { params: { period } });
  }

  inventory(): Observable<InventorySummary> {
    return this.http.get<InventorySummary>(`${this.baseUrl}/inventory`);
  }
}
