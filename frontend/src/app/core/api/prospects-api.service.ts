import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment.development';
import type { Page } from '../models/page.model';
import type {
  WorkshopProspect,
  CreateProspectPayload,
  ConvertProspectPayload,
} from '../models/prospect.model';

@Injectable({
  providedIn: 'root',
})
export class ProspectsApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/prospects`;

  page(q: { page: number; pageSize: number; search?: string }): Observable<Page<WorkshopProspect>> {
    let params = new HttpParams().set('page', q.page).set('pageSize', q.pageSize);
    if (q.search?.trim()) params = params.set('search', q.search.trim());
    return this.http.get<Page<WorkshopProspect>>(`${this.baseUrl}/page`, { params });
  }

  getAll(query?: string): Observable<WorkshopProspect[]> {
    let params = new HttpParams();
    if (query?.trim()) {
      params = params.set('query', query.trim());
    }
    return this.http.get<WorkshopProspect[]>(this.baseUrl, { params });
  }

  create(payload: CreateProspectPayload): Observable<WorkshopProspect> {
    return this.http.post<WorkshopProspect>(this.baseUrl, payload);
  }

  update(id: string, payload: Partial<CreateProspectPayload>): Observable<WorkshopProspect> {
    return this.http.patch<WorkshopProspect>(`${this.baseUrl}/${id}`, payload);
  }

  convertToCustomer(
    id: string,
    payload: ConvertProspectPayload,
  ): Observable<{ prospect: WorkshopProspect; customer: { id: string; name: string } }> {
    return this.http.post<{ prospect: WorkshopProspect; customer: { id: string; name: string } }>(
      `${this.baseUrl}/${id}/convert`,
      payload,
    );
  }

  delete(id: string): Observable<{ deleted: boolean }> {
    return this.http.delete<{ deleted: boolean }>(`${this.baseUrl}/${id}`);
  }
}
