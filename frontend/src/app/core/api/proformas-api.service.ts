import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environment.development';

import type { Page } from '../models/page.model';
import type {
    Proforma,
    CreateProformaPayload,
} from '../models/proforma.model';

export interface ProformaSummary {
    total: number; approved: number; pendingApproval: number; rejected: number; totalAmount: number;
}

@Injectable({
    providedIn: 'root',
})
export class ProformasApiService {
    private readonly http = inject(HttpClient);
    private readonly baseUrl = `${environment.apiUrl}/proformas`;

    readonly isSubmitting = signal<boolean>(false);
    readonly lastCreatedProforma = signal<Proforma | null>(null);

    getAll(filters?: { customerId?: string; sellerId?: string; status?: string }): Observable<Proforma[]> {
        let params = new HttpParams();
        if (filters?.customerId) params = params.set('customerId', filters.customerId);
        if (filters?.sellerId) params = params.set('sellerId', filters.sellerId);
        if (filters?.status && filters.status !== 'ALL') params = params.set('status', filters.status);

        return this.http.get<Proforma[]>(this.baseUrl, { params });
    }

    page(q: { page: number; pageSize: number; search?: string; status?: string; tier3?: boolean }): Observable<Page<Proforma>> {
        let params = new HttpParams().set('page', q.page).set('pageSize', q.pageSize);
        if (q.search?.trim()) params = params.set('search', q.search.trim());
        if (q.status && q.status !== 'ALL') params = params.set('status', q.status);
        if (q.tier3) params = params.set('tier3', 'true');
        return this.http.get<Page<Proforma>>(`${this.baseUrl}/page`, { params });
    }

    summary(): Observable<ProformaSummary> {
        return this.http.get<ProformaSummary>(`${this.baseUrl}/summary`);
    }

    create(payload: CreateProformaPayload): Observable<Proforma> {
        this.isSubmitting.set(true);
        return this.http.post<Proforma>(this.baseUrl, payload).pipe(
            tap({
                next: (proforma) => {
                    this.lastCreatedProforma.set(proforma);
                    this.isSubmitting.set(false);
                },
                error: () => this.isSubmitting.set(false),
            }),
        );
    }

    getById(id: string): Observable<Proforma> {
        return this.http.get<Proforma>(`${this.baseUrl}/${id}`);
    }

    downloadPdf(id: string, fileName: string): Observable<Blob> {
        return this.http.get(`${this.baseUrl}/${id}/pdf`, {
            responseType: 'blob',
        }).pipe(
            tap((blob) => {
                const url = window.URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = fileName;
                a.click();
                window.URL.revokeObjectURL(url);
            }),
        );
    }
}