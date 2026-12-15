import { Component, DestroyRef, OnInit, HostListener, inject, signal, computed } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, debounceTime, distinctUntilChanged, type Subscription } from 'rxjs';
import { CommonModule } from '@angular/common';
import { ProformasApiService, type ProformaSummary } from '../../core/api/proformas-api.service';
import { ToastService } from '../../core/services/toast.service';
import { ProformasHeaderComponent } from './components/proformas-header.component';
import { ProformasKpisComponent } from './components/proformas-kpis.component';
import { ProformasFiltersComponent, type StatusTab } from './components/proformas-filters.component';
import { SkeletonComponent } from '../../shared/skeleton.component';
import { ProformasTableComponent } from './components/proformas-table.component';
import { PagerComponent } from '../../shared/pager.component';
import type { Proforma } from '../../core/models/proforma.model';

@Component({
  selector: 'app-proformas-list',
  standalone: true,
  imports: [
    SkeletonComponent,
    CommonModule,
    ProformasHeaderComponent,
    ProformasKpisComponent,
    ProformasFiltersComponent,
    ProformasTableComponent,
    PagerComponent
  ],
  template: `
    <div class="space-y-4">
      <app-proformas-header (refresh)="loadProformas()" (exportExcel)="exportExcel()" />

      <app-proformas-kpis 
        [totalCount]="summary().total" 
        [approvedCount]="approvedCount()" 
        [pendingCount]="pendingCount()" 
        [totalAmount]="totalAmount()" />

      <app-proformas-filters 
        [tabs]="statusTabs()" 
        [selectedStatus]="selectedStatus()" 
        [searchQuery]="searchQuery()" 
        [onlyTier3]="onlyTier3()" 
        (statusChange)="onStatusChange($event)" 
        (searchChange)="onSearchChange($event)" 
        (tier3Toggle)="onTier3Toggle($event)" />

      <div class="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        @if (loading() && proformas().length === 0) {
          <app-skeleton variant="table" [rows]="6" />
        } @else {
        <div class="transition-opacity" [class.opacity-50]="loading()" [class.pointer-events-none]="loading()">
        <app-proformas-table 
          [proformas]="proformas()" 
          [downloadingId]="downloadingId()" 
          (downloadPdf)="onDownloadPdf($event)" 
          (facturar)="onFacturar($event)" />
        </div>
        }

        <app-pager
          [page]="currentPage()"
          [pageSize]="pageSize()"
          [total]="total()"
          label="proformas"
          (pageChange)="goToPage($event)"
          (sizeChange)="changePageSize($event)" />
      </div>
    </div>
  `
})
export class ProformasListComponent implements OnInit {
  private readonly api = inject(ProformasApiService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  proformas = signal<Proforma[]>([]);
  summary = signal<ProformaSummary>({ total: 0, approved: 0, pendingApproval: 0, rejected: 0, totalAmount: 0 });
  total = signal(0);
  loading = signal(true);
  searchQuery = signal('');
  selectedStatus = signal('ALL');
  onlyTier3 = signal(false);
  currentPage = signal(1);
  pageSize = signal(10);
  downloadingId = signal<string | null>(null);

  private readonly search$ = new Subject<string>();
  private request: Subscription | null = null;

  @HostListener('window:keydown', ['$event'])
  handleShortcuts(e: KeyboardEvent): void {
    if (e.key === 'F5') { e.preventDefault(); this.loadProformas(); }
  }

  approvedCount = computed(() => this.summary().approved);
  pendingCount = computed(() => this.summary().pendingApproval);
  totalAmount = computed(() => this.summary().totalAmount);

  statusTabs = computed<StatusTab[]>(() => [
    { key: 'ALL', label: 'Todas', count: this.summary().total },
    { key: 'APPROVED', label: 'Listas para Facturar', count: this.approvedCount(), icon: '🟢' },
    { key: 'PENDING_APPROVAL', label: 'Pendientes T3', count: this.pendingCount(), icon: '⚠️' },
    { key: 'REJECTED', label: 'Rechazadas', count: this.summary().rejected }
  ]);

  constructor() {
    // Restaura la vista al volver con "atrás": la página y los filtros viven en la URL
    const q = this.route.snapshot.queryParamMap;
    this.currentPage.set(Math.max(1, Number(q.get('page')) || 1));
    this.pageSize.set([10, 25, 50].includes(Number(q.get('size'))) ? Number(q.get('size')) : 10);
    this.searchQuery.set(q.get('q') ?? '');
    this.selectedStatus.set(q.get('status') ?? 'ALL');
    this.onlyTier3.set(q.get('tier3') === '1');

    this.search$.pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef)).subscribe((v) => {
      this.searchQuery.set(v);
      this.currentPage.set(1);
      this.loadPage();
    });
  }

  ngOnInit(): void {
    this.loadPage();
    this.loadSummary();
  }

  /** Recarga lista y cifras (botón "actualizar" y tecla F5) */
  loadProformas(): void {
    this.loadPage();
    this.loadSummary();
  }

  private loadPage(): void {
    this.loading.set(true);
    this.syncUrl();
    this.request?.unsubscribe();
    this.request = this.api
      .page({
        page: this.currentPage(),
        pageSize: this.pageSize(),
        search: this.searchQuery(),
        status: this.selectedStatus(),
        tier3: this.onlyTier3(),
      })
      .subscribe({
        next: (res) => {
          // Si se borró la última página (p. ej. al filtrar), vuelve a la última que exista
          const last = Math.max(1, Math.ceil(res.total / this.pageSize()));
          if (res.items.length === 0 && this.currentPage() > last) {
            this.currentPage.set(last);
            return this.loadPage();
          }
          this.proformas.set(res.items);
          this.total.set(res.total);
          this.loading.set(false);
        },
        error: () => { this.loading.set(false); this.toast.show('Error al cargar proformas', 'error'); },
      });
  }

  private loadSummary(): void {
    this.api.summary().subscribe({ next: (s) => this.summary.set(s), error: () => undefined });
  }

  private syncUrl(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      replaceUrl: true,
      queryParams: {
        page: this.currentPage() > 1 ? this.currentPage() : null,
        size: this.pageSize() !== 10 ? this.pageSize() : null,
        q: this.searchQuery() || null,
        status: this.selectedStatus() !== 'ALL' ? this.selectedStatus() : null,
        tier3: this.onlyTier3() ? 1 : null,
      },
    });
  }

  onSearchChange(val: string): void { this.searchQuery.set(val); this.search$.next(val); }
  onStatusChange(val: string): void { this.selectedStatus.set(val); this.currentPage.set(1); this.loadPage(); }
  onTier3Toggle(val: boolean): void { this.onlyTier3.set(val); this.currentPage.set(1); this.loadPage(); }
  goToPage(p: number): void { this.currentPage.set(p); this.loadPage(); }
  changePageSize(n: number): void { this.pageSize.set(n); this.currentPage.set(1); this.loadPage(); }

  onDownloadPdf(p: Proforma): void {
    this.downloadingId.set(p.id);
    this.api.downloadPdf(p.id, `${p.code}.pdf`).subscribe({
      next: () => { this.downloadingId.set(null); this.toast.show(`PDF descargado`, 'success'); },
      error: () => { this.downloadingId.set(null); this.toast.show('Error al descargar PDF', 'error'); }
    });
  }

  onFacturar(p: Proforma): void {
    this.toast.show(`Proforma ${p.code} lista para facturación`, 'info');
  }

  exportExcel(): void {
    this.toast.show('Exportación programada para la siguiente fase', 'info');
  }
}
