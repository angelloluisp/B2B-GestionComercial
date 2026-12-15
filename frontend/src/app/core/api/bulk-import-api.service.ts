import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment.development';

export interface BulkRow {
  row: number;
  internalCode?: string;
  barcode?: string;
  name?: string;
  brand?: string;
  category?: string;
  minStock?: number;
  isTaxable?: boolean;
  price1?: number;
  price2?: number;
  price3?: number;
  supplierRuc?: string;
  supplierSku?: string;
  stock?: number;
  costPrice?: number;
}

export interface BulkRowResult {
  row: number;
  internalCode: string;
  status: 'ok' | 'skipped' | 'error';
  message?: string;
}

export interface BulkImportResult {
  dryRun: boolean;
  total: number;
  created: number;
  skipped: number;
  errors: number;
  rows: BulkRowResult[];
}

@Injectable({ providedIn: 'root' })
export class BulkImportApiService {
  private readonly http = inject(HttpClient);

  run(rows: BulkRow[], dryRun: boolean): Observable<BulkImportResult> {
    return this.http.post<BulkImportResult>(`${environment.apiUrl}/products/bulk-import`, { dryRun, rows });
  }
}
