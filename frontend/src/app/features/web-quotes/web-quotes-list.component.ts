import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, catchError, debounceTime, of, switchMap, tap } from 'rxjs';
import { WebQuotesApiService } from '../../core/api/web-quotes-api.service';
import { ToastService } from '../../core/services/toast.service';
import type {
  WebQuoteDetail,
  WebQuoteStatus,
  WebQuoteSummary,
} from '../../core/models/web-quote.model';

const STATUS_LABEL: Record<WebQuoteStatus, string> = {
  NEW: 'Nueva',
  SEEN: 'Vista',
  ATTENDED: 'Atendida',
};
const STATUS_CLASS: Record<WebQuoteStatus, string> = {
  NEW: 'bg-rose-50 text-rose-700 border-rose-200',
  SEEN: 'bg-amber-50 text-amber-800 border-amber-200',
  ATTENDED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
};

import { SkeletonComponent } from '../../shared/skeleton.component';
@Component({
  selector: 'app-web-quotes-list',
  standalone: true,
  imports: [FormsModule, DatePipe, SkeletonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-4 sm:space-y-5 font-sans w-full pb-12">
      <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
        <div class="text-[10px] font-mono font-bold tracking-wider text-slate-400 uppercase">
          COMERCIAL &bull; CAPTACIÓN WEB
        </div>
        <h1 class="text-base font-extrabold text-slate-900 tracking-tight mt-0.5">
          Cotizaciones Web &mdash; Usuarios nuevos
        </h1>
        <p class="text-xs text-slate-500 mt-0.5">
          Solicitudes enviadas por los visitantes desde la landing page.
        </p>
      </div>

      <!-- FILTROS -->
      <div
        class="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row gap-2.5 items-center justify-between"
      >
        <div class="flex flex-col sm:flex-row gap-2.5 w-full sm:w-auto">
          <div class="relative w-full sm:w-80">
            <input
              type="text"
              [ngModel]="query()"
              (ngModelChange)="onSearch($event)"
              placeholder="Buscar por nombre o correo..."
              class="w-full text-xs bg-slate-50 border border-slate-300 rounded-xl pl-8 pr-3 py-2 focus:bg-white focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700 outline-none"
            />
            <span class="absolute left-2.5 top-2 text-slate-400 text-xs">🔍</span>
          </div>
          <select
            [ngModel]="status()"
            (ngModelChange)="onStatus($event)"
            class="text-xs bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 outline-none focus:border-emerald-700"
          >
            <option value="">Todos los estados</option>
            <option value="NEW">Nuevas</option>
            <option value="SEEN">Vistas</option>
            <option value="ATTENDED">Atendidas</option>
          </select>
        </div>
        <span class="text-[11px] text-slate-500 font-mono">
          {{ loading() ? 'Consultando...' : total() + ' solicitudes' }}
        </span>
      </div>

      <!-- TABLA -->
      @if (loading() && rows().length === 0) {
        <app-skeleton variant="table" [rows]="8" />
      }
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden transition-opacity"
           [class.hidden]="loading() && rows().length === 0" [class.opacity-60]="loading() && rows().length > 0">
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead class="bg-slate-50 text-[10px] font-mono uppercase tracking-wider text-slate-400">
              <tr>
                <th class="px-4 py-3">Fecha</th>
                <th class="px-4 py-3">Nombre</th>
                <th class="px-4 py-3">Correo</th>
                <th class="px-4 py-3 hidden md:table-cell">Teléfono</th>
                <th class="px-4 py-3 text-center">Productos</th>
                <th class="px-4 py-3">Estado</th>
                <th class="px-4 py-3 text-right">Detalle</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              @for (r of rows(); track r.id) {
                <tr class="hover:bg-slate-50/70" [class.bg-rose-50/30]="r.status === 'NEW'">
                  <td class="px-4 py-3 text-slate-500 whitespace-nowrap font-mono">
                    {{ r.createdAt | date: 'dd/MM/yy HH:mm' }}
                  </td>
                  <td class="px-4 py-3 font-bold text-slate-900">
                    {{ r.fullName }}
                    @if (r.company) {
                      <span class="block text-[11px] font-normal text-slate-400">{{ r.company }}</span>
                    }
                  </td>
                  <td class="px-4 py-3 text-slate-600">{{ r.email || '—' }}</td>
                  <td class="px-4 py-3 text-slate-600 font-mono hidden md:table-cell">{{ r.phone }}</td>
                  <td class="px-4 py-3 text-center font-mono font-bold">{{ r._count.items }}</td>
                  <td class="px-4 py-3">
                    <span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold border" [class]="statusClass(r.status)">{{
                      statusLabel(r.status)
                    }}</span>
                  </td>
                  <td class="px-4 py-3 text-right">
                    <button
                      type="button"
                      (click)="open(r)"
                      title="Ver detalle"
                      aria-label="Ver detalle"
                      class="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-500 hover:text-emerald-800 hover:bg-emerald-50 cursor-pointer"
                    >
                      <svg class="w-4.5 h-4.5" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                    </button>
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="7" class="px-4 py-10 text-center text-slate-400">
                    {{ loading() ? 'Cargando...' : 'No hay cotizaciones que coincidan.' }}
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        @if (totalPages() > 1) {
          <div class="flex items-center justify-between px-4 py-3 border-t border-slate-100 text-xs text-slate-500">
            <button type="button" [disabled]="page() <= 1" (click)="goTo(page() - 1)" class="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40 cursor-pointer">&larr; Anterior</button>
            <span class="font-mono">Página {{ page() }} de {{ totalPages() }}</span>
            <button type="button" [disabled]="page() >= totalPages()" (click)="goTo(page() + 1)" class="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40 cursor-pointer">Siguiente &rarr;</button>
          </div>
        }
      </div>
    </div>

    <!-- POPUP DE DETALLE -->
    @if (selected(); as d) {
      <div class="fixed inset-0 z-[60] flex items-center justify-center p-4" role="dialog" aria-modal="true">
        <div class="absolute inset-0 bg-slate-900/50 backdrop-blur-2xs" (click)="close()"></div>
        <div class="relative bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
          <div class="flex items-start justify-between gap-3 p-5 border-b border-slate-100">
            <div class="min-w-0">
              <div class="text-[10px] font-mono font-bold tracking-wider text-slate-400 uppercase">Solicitud web</div>
              <h2 class="text-base font-extrabold text-slate-900 truncate">{{ d.fullName }}</h2>
              <p class="text-[11px] text-slate-400 font-mono mt-0.5">{{ d.createdAt | date: 'dd/MM/yyyy HH:mm' }}</p>
            </div>
            <button type="button" (click)="close()" class="text-slate-400 hover:text-slate-700 text-xl leading-none cursor-pointer" aria-label="Cerrar">&times;</button>
          </div>

          <div class="p-5 space-y-5">
            <dl class="grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
              <div><dt class="text-slate-400">Teléfono</dt><dd class="font-bold font-mono text-slate-800">{{ d.phone }}</dd></div>
              <div><dt class="text-slate-400">Correo</dt><dd class="font-bold text-slate-800 break-all">{{ d.email || '—' }}</dd></div>
              <div><dt class="text-slate-400">Taller / empresa</dt><dd class="font-bold text-slate-800">{{ d.company || '—' }}</dd></div>
              <div><dt class="text-slate-400">Distrito</dt><dd class="font-bold text-slate-800">{{ d.city || '—' }}</dd></div>
            </dl>

            <div>
              <h3 class="text-[10px] font-mono font-bold tracking-wider text-slate-400 uppercase mb-1.5">Productos solicitados</h3>
              <ul class="border border-slate-200 rounded-xl divide-y divide-slate-100">
                @for (i of d.items; track i.id) {
                  <li class="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                    <span class="font-semibold text-slate-800">{{ i.productName }}</span>
                    <span class="font-mono font-bold text-emerald-800 shrink-0">x {{ i.quantity }}</span>
                  </li>
                }
              </ul>
            </div>

            @if (d.message) {
              <div>
                <h3 class="text-[10px] font-mono font-bold tracking-wider text-slate-400 uppercase mb-1.5">Mensaje</h3>
                <p class="text-xs text-slate-700 bg-slate-50 rounded-xl p-3 whitespace-pre-line">{{ d.message }}</p>
              </div>
            }

            <p class="text-[10px] text-slate-400">
              Consentimiento de privacidad aceptado el {{ d.consentAt | date: 'dd/MM/yyyy HH:mm' }}.
            </p>
          </div>

          <div class="flex items-center justify-between gap-3 p-4 border-t border-slate-100 bg-slate-50 rounded-b-2xl">
            <span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold border" [class]="statusClass(d.status)">{{ statusLabel(d.status) }}</span>
            <div class="flex gap-2">
              @if (d.status !== 'ATTENDED') {
                <button type="button" (click)="mark(d, 'ATTENDED')" class="text-xs font-bold bg-emerald-800 hover:bg-emerald-900 text-white px-3.5 py-2 rounded-xl cursor-pointer">Marcar como atendida</button>
              } @else {
                <button type="button" (click)="mark(d, 'SEEN')" class="text-xs font-semibold text-slate-600 bg-white border border-slate-300 hover:bg-slate-100 px-3.5 py-2 rounded-xl cursor-pointer">Reabrir</button>
              }
              <button type="button" (click)="close()" class="text-xs font-semibold text-slate-600 hover:bg-slate-200 px-3.5 py-2 rounded-xl cursor-pointer">Cerrar</button>
            </div>
          </div>
        </div>
      </div>
    }
  `,
})
export class WebQuotesListComponent implements OnInit {
  private readonly api = inject(WebQuotesApiService);
  private readonly toast = inject(ToastService);

  readonly rows = signal<WebQuoteSummary[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly pageSize = 15;
  readonly loading = signal(false);
  readonly query = signal('');
  readonly status = signal<WebQuoteStatus | ''>('');
  readonly selected = signal<WebQuoteDetail | null>(null);
  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize)));

  private readonly load$ = new Subject<void>();

  constructor() {
    this.load$
      .pipe(
        debounceTime(250),
        tap(() => this.loading.set(true)),
        switchMap(() =>
          this.api
            .list({
              query: this.query(),
              status: this.status(),
              page: this.page(),
              pageSize: this.pageSize,
            })
            .pipe(catchError(() => of(null))),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((res) => {
        this.loading.set(false);
        if (!res) {
          this.toast.show('No se pudo cargar la lista.', 'error');
          return;
        }
        this.rows.set(res.items);
        this.total.set(res.total);
      });
  }

  ngOnInit(): void {
    this.load$.next();
  }

  statusLabel(s: WebQuoteStatus): string {
    return STATUS_LABEL[s];
  }
  statusClass(s: WebQuoteStatus): string {
    return STATUS_CLASS[s];
  }

  onSearch(value: string): void {
    this.query.set(value);
    this.page.set(1);
    this.load$.next();
  }

  onStatus(value: WebQuoteStatus | ''): void {
    this.status.set(value);
    this.page.set(1);
    this.load$.next();
  }

  goTo(page: number): void {
    this.page.set(page);
    this.load$.next();
  }

  open(row: WebQuoteSummary): void {
    this.api.detail(row.id).subscribe({
      next: (detail) => {
        this.selected.set(detail);
        this.syncRow(detail);
        this.api.refreshUnread();
      },
      error: () => this.toast.show('No se pudo abrir la solicitud.', 'error'),
    });
  }

  mark(detail: WebQuoteDetail, status: WebQuoteStatus): void {
    this.api.setStatus(detail.id, status).subscribe({
      next: (updated) => {
        this.selected.set(updated);
        this.syncRow(updated);
        this.api.refreshUnread();
        this.toast.show(`Solicitud marcada como ${STATUS_LABEL[status].toLowerCase()}.`);
      },
      error: () => this.toast.show('No se pudo actualizar el estado.', 'error'),
    });
  }

  close(): void {
    this.selected.set(null);
  }

  private syncRow(detail: WebQuoteDetail): void {
    this.rows.update((rows) =>
      rows.map((r) => (r.id === detail.id ? { ...r, status: detail.status } : r)),
    );
  }
}
