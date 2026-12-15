import { AuthService } from '../../core/services/auth.service';
import {
  Component,
  OnInit,
  DestroyRef,
  inject,
  signal,
  computed,
  ChangeDetectionStrategy,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, debounceTime, distinctUntilChanged, type Subscription } from 'rxjs';
import { PagerComponent } from '../../shared/pager.component';
import { SalesApiService, type SalesSummary } from '../../core/api/sales-api.service';
import { ToastService } from '../../core/services/toast.service';
import { SkeletonComponent } from '../../shared/skeleton.component';
import { SalesKpisComponent } from './components/sales-kpis.component';
import { SalesTableComponent } from './components/sales-table.component';
import { SalesAuditDrawerComponent } from './components/sales-audit-drawer.component';
import { SaleReturnModalComponent } from './components/sale-return-modal.component';
import type {
  Sale,
  SaleReturn,
  CreditVoucher,
  CreateSaleReturnPayload,
} from '../../core/models/sale.model';

type SalesTab = 'SALES' | 'RETURNS' | 'VOUCHERS';

@Component({
  selector: 'app-sales-list',
  standalone: true,
  imports: [
    CommonModule,
    SkeletonComponent,
    PagerComponent,
    FormsModule,
    SalesKpisComponent,
    SalesTableComponent,
    SalesAuditDrawerComponent,
    SaleReturnModalComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-4 sm:space-y-5 font-sans pb-12">
      <!-- HEADER ESTANDARIZADO -->
      <div
        class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs"
      >
        <div>
          <div class="text-[10px] font-mono font-bold tracking-wider text-slate-400 uppercase">
            COMERCIAL &bull; CAJA &bull; HISTORIAL Y POST-VENTA
          </div>
          <div class="flex items-center gap-2 mt-0.5 flex-wrap">
            <h1 class="text-base font-extrabold text-slate-900 tracking-tight">
              Historial de Ventas, Devoluciones &amp; Garantías
            </h1>
            <span
              class="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-100 text-slate-700 border border-slate-200"
            >
              Cierre &amp; Post-Venta
            </span>
          </div>
          <p class="text-xs text-slate-500 mt-0.5">
            Comprobantes electrónicos, trazabilidad Kardex, vales a favor y control de garantías.
          </p>
        </div>

        <div class="flex items-center gap-2 self-end sm:self-auto">
          <button
            type="button"
            (click)="goToCheckout()"
            class="text-xs bg-emerald-800 hover:bg-emerald-900 text-white font-bold px-3.5 py-2 rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <span>+</span>
            <span>Nueva Venta Directa</span>
            <kbd
              class="hidden md:inline-block text-[9px] font-mono bg-emerald-950 text-emerald-200 px-1 rounded"
              >F8</kbd
            >
          </button>
        </div>
      </div>

      <!-- KPIS -->
      @if (loading()) {
        <app-skeleton variant="kpis" />
      } @else {
      <app-sales-kpis
        [totalSales]="summary().totalAmount"
        [salesCount]="summary().activeCount"
        [invoicesCount]="summary().invoicesCount"
        [averageMargin]="summary().margin ?? 0"
        [showMargin]="canSeeCosts()"
      />
      }

      <!-- PESTAÑAS DE NAVEGACIÓN -->
      <div class="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
        <button
          type="button"
          (click)="activeTab.set('SALES')"
          class="px-3.5 py-2 rounded-xl font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5"
          [ngClass]="
            activeTab() === 'SALES'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          "
        >
          <span>🧾 Ventas Emitidas</span>
          <span
            class="text-[10px] font-mono px-1.5 rounded-full"
            [ngClass]="
              activeTab() === 'SALES'
                ? 'bg-slate-800 text-slate-200'
                : 'bg-slate-100 text-slate-500'
            "
          >
            {{ total() }}
          </span>
        </button>

        <button
          type="button"
          (click)="activeTab.set('RETURNS')"
          class="px-3.5 py-2 rounded-xl font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5"
          [ngClass]="
            activeTab() === 'RETURNS'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          "
        >
          <span>↩ Devoluciones &amp; Garantías</span>
          <span
            class="text-[10px] font-mono px-1.5 rounded-full"
            [ngClass]="
              activeTab() === 'RETURNS'
                ? 'bg-slate-800 text-slate-200'
                : 'bg-slate-100 text-slate-500'
            "
          >
            {{ returnsHistory().length }}
          </span>
        </button>

        <button
          type="button"
          (click)="activeTab.set('VOUCHERS')"
          class="px-3.5 py-2 rounded-xl font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5"
          [ngClass]="
            activeTab() === 'VOUCHERS'
              ? 'bg-emerald-900 text-white shadow-xs'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          "
        >
          <span>🎟️ Vales a Favor Activos</span>
          <span
            class="text-[10px] font-mono px-1.5 rounded-full"
            [ngClass]="
              activeTab() === 'VOUCHERS'
                ? 'bg-emerald-800 text-emerald-100'
                : 'bg-emerald-50 text-emerald-800'
            "
          >
            {{ activeVouchers().length }}
          </span>
        </button>
      </div>

      <!-- TAB 1: VENTAS -->
      @if (activeTab() === 'SALES') {
        <div class="bg-white p-3 rounded-2xl border border-slate-200 shadow-2xs">
          <input
            type="text"
            [ngModel]="searchQuery()"
            (ngModelChange)="onSearch($event)"
            placeholder="Buscar por código de venta, comprobante, cliente o documento…"
            class="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>
        @if (loading() && sales().length === 0) {
          <app-skeleton variant="table" [rows]="8" />
        } @else {
          <div class="transition-opacity" [class.opacity-50]="loading()" [class.pointer-events-none]="loading()">
            <app-sales-table
              [sales]="sales()"
              (viewAudit)="selectedSaleForAudit.set($event)"
              (requestReturn)="openReturnModal($event)"
              (requestCancel)="openCancelModal($event)"
            />
          </div>
          <div class="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <app-pager
              [page]="currentPage()"
              [pageSize]="pageSize()"
              [total]="total()"
              label="ventas"
              (pageChange)="goToPage($event)"
              (sizeChange)="changePageSize($event)"
            />
          </div>
        }
      }

      <!-- TAB 2: HISTORIAL DE DEVOLUCIONES Y GARANTÍAS -->
      @if (activeTab() === 'RETURNS') {
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          <div class="overflow-x-auto w-full">
            <table class="w-full text-left text-xs border-collapse">
              <thead>
                <tr
                  class="bg-slate-50/80 text-slate-500 font-mono font-bold uppercase text-[9px] border-b border-slate-200"
                >
                  <th class="px-4 py-3">Código / Fecha</th>
                  <th class="px-4 py-3">Venta Origen</th>
                  <th class="px-4 py-3">Cliente</th>
                  <th class="px-4 py-3">Tipo &amp; Destino Kardex</th>
                  <th class="px-4 py-3">Detalle / Motivo</th>
                  <th class="px-4 py-3 text-right">Monto / Vale</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                @for (ret of returnsHistory(); track ret.id) {
                  <tr class="hover:bg-slate-50/60">
                    <td class="px-4 py-3 font-mono">
                      <span class="font-bold text-slate-900 block">{{ ret.code }}</span>
                      <span class="text-[10px] text-slate-400">{{
                        ret.createdAt | date: 'dd/MM/yyyy HH:mm'
                      }}</span>
                    </td>
                    <td class="px-4 py-3 font-mono font-bold text-slate-800">
                      {{ ret.sale?.code }}
                      <span class="block text-[10px] text-slate-400">{{
                        ret.sale?.invoice?.fullCode || 'NV01'
                      }}</span>
                    </td>
                    <td class="px-4 py-3">
                      <span class="font-bold text-slate-900 block">{{ ret.customer?.name }}</span>
                      <span class="font-mono text-[10px] text-slate-400">{{
                        ret.customer?.documentNumber
                      }}</span>
                    </td>
                    <td class="px-4 py-3">
                      @if (ret.condition === 'DEFECTIVE') {
                        <span
                          class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-50 text-amber-900 border border-amber-200"
                        >
                          🛠️ Garantía → Stock Garantía
                        </span>
                      } @else {
                        <span
                          class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-50 text-emerald-800 border border-emerald-200"
                        >
                          📦 Devolución → Stock Vendible
                        </span>
                      }
                    </td>
                    <td class="px-4 py-3">
                      <div class="font-medium text-slate-800">
                        {{ ret.items.length }} SKU(s): {{ getReturnItemsSummary(ret) }}
                      </div>
                      <p class="text-[11px] text-slate-500 italic mt-0.5">"{{ ret.reason }}"</p>
                    </td>
                    <td class="px-4 py-3 text-right font-mono">
                      <span class="font-black text-slate-900 block"
                        >S/ {{ ret.totalRefund | number: '1.2-2' }}</span
                      >
                      @if (ret.voucher) {
                        <span
                          class="inline-block mt-0.5 px-1.5 py-0.2 rounded text-[9px] font-bold"
                          [ngClass]="
                            ret.voucher.status === 'ACTIVE'
                              ? 'bg-emerald-100 text-emerald-900'
                              : 'bg-slate-100 text-slate-500'
                          "
                        >
                          {{ ret.voucher.code }} ({{
                            ret.voucher.status === 'ACTIVE' ? 'Activo' : 'Canjeado'
                          }})
                        </span>
                      }
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="6" class="px-4 py-12 text-center text-slate-400 text-xs">
                      No se han registrado devoluciones ni garantías aún.
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      }

      <!-- TAB 3: VALES A FAVOR ACTIVOS -->
      @if (activeTab() === 'VOUCHERS') {
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          <div class="overflow-x-auto w-full">
            <table class="w-full text-left text-xs border-collapse">
              <thead>
                <tr
                  class="bg-slate-50/80 text-slate-500 font-mono font-bold uppercase text-[9px] border-b border-slate-200"
                >
                  <th class="px-4 py-3">Código de Vale</th>
                  <th class="px-4 py-3">Titular / Cliente</th>
                  <th class="px-4 py-3">Origen</th>
                  <th class="px-4 py-3">Vencimiento</th>
                  <th class="px-4 py-3 text-right">Saldo Disponible</th>
                  <th class="px-4 py-3 text-center">Acción</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                @for (v of activeVouchers(); track v.id) {
                  <tr class="hover:bg-slate-50/60">
                    <td class="px-4 py-3 font-mono font-black text-emerald-900">{{ v.code }}</td>
                    <td class="px-4 py-3">
                      <span class="font-bold text-slate-900 block">{{ v.customer?.name }}</span>
                      <span class="font-mono text-[10px] text-slate-400">{{
                        v.customer?.documentNumber
                      }}</span>
                    </td>
                    <td class="px-4 py-3 font-mono text-slate-600">{{ v.saleReturn?.code }}</td>
                    <td class="px-4 py-3 font-mono text-slate-500">
                      {{ v.expiresAt | date: 'dd/MM/yyyy' }}
                    </td>
                    <td class="px-4 py-3 text-right font-mono font-black text-emerald-800 text-sm">
                      S/ {{ v.amount | number: '1.2-2' }}
                    </td>
                    <td class="px-4 py-3 text-center">
                      <button
                        type="button"
                        (click)="copyVoucherCode(v.code)"
                        class="px-3 py-1 text-[11px] font-bold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer shadow-2xs"
                      >
                        📋 Copiar Código
                      </button>
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="6" class="px-4 py-12 text-center text-slate-400 text-xs">
                      No hay vales de saldo a favor pendientes de canje.
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      }

      <!-- DRAWER DE AUDITORÍA -->
      <app-sales-audit-drawer
        [sale]="selectedSaleForAudit()"
        (close)="selectedSaleForAudit.set(null)"
        (retryInvoice)="retryInvoice($event)"
      />

      <!-- MODAL DE DEVOLUCIÓN / GARANTÍA -->
      <app-sale-return-modal
        [sale]="saleForReturn()"
        [isSubmitting]="isProcessingReturn()"
        [serverError]="returnError()"
        (close)="saleForReturn.set(null)"
        (confirm)="submitSaleReturn($event)"
      />

      <!-- MODAL DE ANULACIÓN -->
      @if (saleToCancel()) {
        <div
          class="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
        >
          <div
            class="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-slate-100 space-y-4 my-auto"
          >
            <div
              class="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto text-xl font-bold"
            >
              ↩
            </div>
            <div class="text-center">
              <h3 class="text-sm font-bold text-slate-900">
                Anular Venta {{ saleToCancel()?.code }}
              </h3>
              <p class="text-xs text-slate-500 mt-1">
                Se anulará el comprobante completo y todos los repuestos retornarán al inventario.
              </p>
            </div>

            <div class="space-y-1 text-left">
              <label class="text-[10px] font-mono font-bold uppercase text-slate-500 block"
                >Motivo de Anulación:</label
              >
              <textarea
                [(ngModel)]="cancelReason"
                rows="2"
                placeholder="Ej: Error en emisión de comprobante..."
                class="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-rose-500 transition-colors"
              ></textarea>
            </div>

            <div class="flex gap-2 pt-1">
              <button
                type="button"
                (click)="saleToCancel.set(null)"
                class="flex-1 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                (click)="confirmCancelSale()"
                [disabled]="isCancelling()"
                class="flex-1 py-2 text-xs font-bold text-white bg-rose-700 hover:bg-rose-800 disabled:opacity-50 rounded-lg shadow-xs transition-colors cursor-pointer"
              >
                {{ isCancelling() ? 'Procesando...' : 'Confirmar Anulación' }}
              </button>
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class SalesListComponent implements OnInit {
  private readonly salesApi = inject(SalesApiService);
  private readonly authService = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  activeTab = signal<SalesTab>('SALES');
  sales = signal<Sale[]>([]);
  loading = signal(true);
  returnsHistory = signal<SaleReturn[]>([]);
  activeVouchers = signal<CreditVoucher[]>([]);

  selectedSaleForAudit = signal<Sale | null>(null);
  saleForReturn = signal<Sale | null>(null);
  isProcessingReturn = signal(false);
  returnError = signal<string | null>(null);

  saleToCancel = signal<Sale | null>(null);
  cancelReason = '';
  isCancelling = signal(false);

  summary = signal<SalesSummary>({ activeCount: 0, totalAmount: 0, invoicesCount: 0, margin: null });
  total = signal(0);
  searchQuery = signal('');
  currentPage = signal(1);
  pageSize = signal(10);
  private readonly search$ = new Subject<string>();
  private request: Subscription | null = null;

  constructor() {
    // La página y la búsqueda viven en la URL: al volver con "atrás" se conserva la vista
    const q = this.route.snapshot.queryParamMap;
    this.currentPage.set(Math.max(1, Number(q.get('page')) || 1));
    this.pageSize.set([10, 25, 50].includes(Number(q.get('size'))) ? Number(q.get('size')) : 10);
    this.searchQuery.set(q.get('q') ?? '');
    this.search$.pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef)).subscribe((v) => {
      this.searchQuery.set(v);
      this.currentPage.set(1);
      this.loadPage();
    });
  }

  ngOnInit(): void {
    this.loadAllData();
  }

  onSearch(v: string): void { this.searchQuery.set(v); this.search$.next(v); }
  goToPage(p: number): void { this.currentPage.set(p); this.loadPage(); }
  changePageSize(n: number): void { this.pageSize.set(n); this.currentPage.set(1); this.loadPage(); }

  private loadPage(): void {
    this.loading.set(true);
    void this.router.navigate([], {
      relativeTo: this.route,
      replaceUrl: true,
      queryParams: {
        page: this.currentPage() > 1 ? this.currentPage() : null,
        size: this.pageSize() !== 10 ? this.pageSize() : null,
        q: this.searchQuery() || null,
      },
    });
    this.request?.unsubscribe();
    this.request = this.salesApi
      .page({ page: this.currentPage(), pageSize: this.pageSize(), search: this.searchQuery() })
      .subscribe({
        next: (res) => {
          const last = Math.max(1, Math.ceil(res.total / this.pageSize()));
          if (res.items.length === 0 && this.currentPage() > last) {
            this.currentPage.set(last);
            return this.loadPage();
          }
          this.sales.set(res.items);
          this.total.set(res.total);
          this.loading.set(false);
        },
        // el interceptor avisa; no se borra lo ya cargado
        error: () => this.loading.set(false),
      });
  }

  loadAllData(): void {
    this.loadPage();
    this.salesApi.summary().subscribe({ next: (s) => this.summary.set(s), error: () => undefined });

    this.salesApi.getReturnsHistory().subscribe({
      next: (data) => this.returnsHistory.set(data ?? []),
      // el interceptor avisa; no se borra lo ya cargado
      error: () => undefined,
    });

    this.salesApi.getActiveVouchers().subscribe({
      next: (data) => this.activeVouchers.set(data ?? []),
      // el interceptor avisa; no se borra lo ya cargado
      error: () => undefined,
    });
  }

  canSeeCosts = computed(() => this.authService.currentUser()?.role !== 'SELLER');

  retryInvoice(sale: Sale): void {
    this.salesApi.retryInvoice(sale.id).subscribe({
      next: (updated) => {
        const status = updated.invoice?.status;
        this.toast.show(
          status === 'ACCEPTED'
            ? 'Comprobante aceptado por SUNAT.'
            : status === 'REJECTED'
              ? `Rechazado: ${updated.invoice?.errorMessage ?? 'sin detalle'}`
              : 'El comprobante sigue pendiente de SUNAT.',
          status === 'ACCEPTED' ? 'success' : status === 'REJECTED' ? 'error' : 'info',
          8000,
        );
        this.selectedSaleForAudit.set(updated);
        this.loadAllData();
      },
      error: (err) =>
        this.toast.show(err.error?.message || 'No se pudo reenviar el comprobante.', 'error'),
    });
  }

  openReturnModal(sale: Sale): void {
    this.returnError.set(null);
    this.saleForReturn.set(sale);
  }

  submitSaleReturn(ev: { saleId: string; payload: CreateSaleReturnPayload }): void {
    this.isProcessingReturn.set(true);
    this.returnError.set(null);

    this.salesApi.createReturn(ev.saleId, ev.payload).subscribe({
      next: (created) => {
        this.isProcessingReturn.set(false);
        this.saleForReturn.set(null);
        const destLabel =
          created.condition === 'DEFECTIVE' ? 'Stock de Garantía' : 'Stock Vendible';
        const voucherMsg = created.voucher
          ? ` | Vale generado: ${created.voucher.code} (S/ ${Number(created.voucher.amount).toFixed(2)})`
          : '';
        this.toast.show(`${created.code} registrada → ${destLabel}${voucherMsg}`, 'success');
        this.loadAllData();
        this.activeTab.set('RETURNS');
      },
      error: (err: { error?: { message?: string | string[] } }) => {
        this.isProcessingReturn.set(false);
        const msg = err?.error?.message || 'Error al registrar la devolución.';
        this.returnError.set(Array.isArray(msg) ? msg.join(', ') : msg);
      },
    });
  }

  copyVoucherCode(code: string): void {
    navigator.clipboard?.writeText(code);
    this.toast.show(`Código ${code} copiado. Pégalo en Caja & Checkout al cobrar.`, 'info');
  }

  getReturnItemsSummary(ret: SaleReturn): string {
    return (ret.items || [])
      .map((i) => `${i.quantity}x ${i.product?.name || 'Repuesto'}`)
      .join(', ');
  }

  openCancelModal(sale: Sale): void {
    this.cancelReason = '';
    this.saleToCancel.set(sale);
  }

  confirmCancelSale(): void {
    const sale = this.saleToCancel();
    if (!sale) return;

    this.isCancelling.set(true);
    const reason = this.cancelReason.trim() || 'Desistimiento / cambio de repuesto';

    this.salesApi.cancelSale(sale.id, reason).subscribe({
      next: () => {
        this.isCancelling.set(false);
        this.saleToCancel.set(null);
        this.toast.show(`Venta ${sale.code} anulada y stock devuelto a Kardex.`, 'success');
        this.loadAllData();
      },
      error: (err: { error?: { message?: string } }) => {
        this.isCancelling.set(false);
        this.toast.show(err.error?.message || 'Error al anular la venta.', 'error');
      },
    });
  }

  goToCheckout(): void {
    this.router.navigate(['/sales/checkout']);
  }
}
