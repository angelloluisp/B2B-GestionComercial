import { Subject, of, timer, catchError, debounce, switchMap } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  Component,
  OnInit,
  inject,
  signal,
  computed,
  ChangeDetectionStrategy,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ProspectsApiService } from '../../core/api/prospects-api.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { ProspectModalComponent } from './components/prospect-modal.component';
import { ProspectConvertModalComponent } from './components/prospect-convert-modal.component';
import type {
  WorkshopProspect,
  CreateProspectPayload,
  ConvertProspectPayload,
} from '../../core/models/prospect.model';

import { ActivatedRoute, Router } from '@angular/router';
import { PagerComponent } from '../../shared/pager.component';
import { SkeletonComponent } from '../../shared/skeleton.component';
@Component({
  selector: 'app-prospects-list',
  standalone: true,
  imports: [CommonModule, FormsModule, SkeletonComponent, PagerComponent, ProspectModalComponent, ProspectConvertModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-4 sm:space-y-5 font-sans w-full pb-12">
      <!-- HEADER -->
      <div
        class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs"
      >
        <div>
          <div class="text-[10px] font-mono font-bold tracking-wider text-slate-400 uppercase">
            ALMACÉN &bull; MAESTROS &bull; CAPTACIÓN EN CAMPO
          </div>
          <div class="flex items-center gap-2 mt-0.5 flex-wrap">
            <h1 class="text-base font-extrabold text-slate-900 tracking-tight">
              Prospectos de Talleres &amp; Clientes Potenciales
            </h1>
            <span
              class="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-50 text-amber-800 border border-amber-200"
            >
              Sin RUC / En Ruta
            </span>
          </div>
          <p class="text-xs text-slate-500 mt-0.5">
            Registro rápido de maestros mecánicos y talleres visitados antes de su formalización
            fiscal.
          </p>
        </div>

        <button
          type="button"
          (click)="openModal()"
          class="text-xs bg-emerald-800 hover:bg-emerald-900 text-white font-bold px-3.5 py-2 rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer self-end sm:self-auto shrink-0"
        >
          <span>+</span>
          <span>Registrar Prospecto</span>
        </button>
      </div>

      <!-- BUSCADOR -->
      <div
        class="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row gap-2.5 items-center justify-between"
      >
        <div class="relative w-full sm:w-96">
          <input
            type="text"
            [ngModel]="searchQuery()"
            (ngModelChange)="onSearch($event)"
            placeholder="Buscar por nombre, taller, teléfono o ubicación..."
            class="w-full text-xs bg-slate-50 border border-slate-300 rounded-xl pl-8 pr-3 py-2 focus:bg-white focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700 outline-none"
          />
          <span class="absolute left-2.5 top-2 text-slate-400 text-xs">🔍</span>
        </div>
        <span class="text-[11px] text-slate-500 font-mono self-end sm:self-auto">
          {{ isLoading() ? 'Consultando...' : total() + ' prospectos registrados' }}
        </span>
      </div>

      @if (isLoading() && prospects().length === 0) {
        <app-skeleton variant="table" [rows]="6" />
      }

      <!-- MÓVIL (< md): Cards -->
      <div class="md:hidden space-y-2.5" [class.hidden]="isLoading() && prospects().length === 0" [class.block]="!(isLoading() && prospects().length === 0)">
        @for (p of prospects(); track p.id) {
          <div class="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs space-y-2.5">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <span class="text-xs font-bold text-slate-900 block"
                  >{{ p.firstName }} {{ p.lastName }}</span
                >
                @if (p.workshopName) {
                  <span class="text-[11px] font-semibold text-emerald-800 block"
                    >🔧 {{ p.workshopName }}</span
                  >
                }
              </div>
              <span
                class="px-2 py-0.5 rounded text-[9px] font-mono font-bold border shrink-0"
                [ngClass]="
                  p.convertedCustomerId
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                "
              >
                {{ p.convertedCustomerId ? '✓ Formalizado' : 'En Seguimiento' }}
              </span>
            </div>

            <div class="text-[11px] text-slate-600 space-y-0.5 border-t border-slate-100 pt-2">
              <div class="font-mono font-bold">📞 {{ p.phone }}</div>
              <div class="text-slate-500">📍 {{ p.location }}</div>
              @if (p.notes) {
                <div class="text-slate-400 italic text-[10px]">"{{ p.notes }}"</div>
              }
            </div>

            <div class="flex items-center justify-end gap-2 pt-1 border-t border-slate-100">
              @if (!p.convertedCustomerId) {
                <button
                  type="button"
                  (click)="openConvertModal(p)"
                  class="px-2.5 py-1 text-[11px] font-bold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg cursor-pointer"
                >
                  ⚡ Formalizar
                </button>
              }
              <button
                type="button"
                (click)="openModal(p)"
                class="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                Editar
              </button>
            </div>
          </div>
        } @empty {
          @if (!isLoading()) {
            <div
              class="p-8 text-center text-xs text-slate-400 bg-white rounded-2xl border border-slate-200"
            >
              No hay prospectos registrados aún.
            </div>
          }
        }
      </div>

      <!-- DESKTOP (>= md): Tabla formal -->
      <div
        class="hidden md:block bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden"
        [class.md:hidden]="isLoading() && prospects().length === 0"
      >
        <div class="overflow-x-auto w-full">
          <table class="w-full text-left text-xs border-collapse">
            <thead>
              <tr
                class="border-b border-slate-200 bg-slate-50/70 text-slate-500 uppercase text-[9px] font-mono font-bold tracking-wider"
              >
                <th class="py-3 px-4">Contacto / Maestro</th>
                <th class="py-3 px-4">Taller Mecánico</th>
                <th class="py-3 px-4">Teléfono</th>
                <th class="py-3 px-4">Ubicación / Referencia</th>
                <th class="py-3 px-4 text-center">Estado</th>
                <th class="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              @for (p of prospects(); track p.id) {
                <tr class="hover:bg-slate-50/60 transition-colors">
                  <td class="py-3 px-4">
                    <span class="font-bold text-slate-900 block"
                      >{{ p.firstName }} {{ p.lastName }}</span
                    >
                    @if (p.notes) {
                      <span class="text-[10px] text-slate-400 truncate max-w-[220px] block">{{
                        p.notes
                      }}</span>
                    }
                  </td>
                  <td class="py-3 px-4 font-semibold text-slate-700">
                    {{ p.workshopName || '—' }}
                  </td>
                  <td class="py-3 px-4 font-mono font-bold text-slate-800">
                    {{ p.phone }}
                  </td>
                  <td class="py-3 px-4 text-slate-600 max-w-[260px] truncate">
                    {{ p.location }}
                  </td>
                  <td class="py-3 px-4 text-center">
                    <span
                      class="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-bold border"
                      [ngClass]="
                        p.convertedCustomerId
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      "
                    >
                      {{ p.convertedCustomerId ? '✓ Cliente Formal' : 'Prospecto Activo' }}
                    </span>
                  </td>
                  <td class="py-3 px-4 text-right whitespace-nowrap">
                    <div class="inline-flex items-center gap-1.5">
                      @if (!p.convertedCustomerId) {
                        <button
                          type="button"
                          (click)="openConvertModal(p)"
                          class="px-2.5 py-1 text-[11px] font-bold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg cursor-pointer"
                        >
                          ⚡ Formalizar
                        </button>
                      }
                      <button
                        type="button"
                        (click)="openModal(p)"
                        class="text-emerald-800 hover:text-emerald-950 font-semibold text-xs cursor-pointer px-1.5 py-1 rounded hover:bg-emerald-50"
                      >
                        Editar
                      </button>
                      @if (canDelete()) {
                        <button
                          type="button"
                          (click)="deleteProspect(p)"
                          class="text-rose-600 hover:text-rose-800 font-semibold text-xs cursor-pointer px-1.5 py-1 rounded hover:bg-rose-50"
                        >
                          Eliminar
                        </button>
                      }
                    </div>
                  </td>
                </tr>
              } @empty {
                @if (!isLoading()) {
                  <tr>
                    <td colspan="6" class="py-12 text-center text-slate-400 text-xs">
                      No se encontraron prospectos de talleres registrados.
                    </td>
                  </tr>
                }
              }
            </tbody>
          </table>
        </div>
      </div>

      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <app-pager [page]="currentPage()" [pageSize]="pageSize()" [total]="total()" label="prospectos"
          (pageChange)="goToPage($event)" (sizeChange)="changePageSize($event)" />
      </div>

      @if (showModal()) {
        <app-prospect-modal
          [prospect]="selectedProspect()"
          [isSaving]="isSaving()"
          [serverError]="serverError()"
          (close)="showModal.set(false)"
          (save)="handleSave($event)"
        />
      }

      @if (convertingProspect(); as target) {
        <app-prospect-convert-modal
          [prospect]="target"
          [isConverting]="isConverting()"
          [serverError]="serverError()"
          (close)="convertingProspect.set(null)"
          (confirm)="handleConvert($event)"
        />
      }
    </div>
  `,
})
export class ProspectsListComponent implements OnInit {
  private readonly prospectsApi = inject(ProspectsApiService);
  private readonly authService = inject(AuthService);
  private readonly toast = inject(ToastService);

  prospects = signal<WorkshopProspect[]>([]);
  isLoading = signal<boolean>(false);
  total = signal(0);
  currentPage = signal(1);
  pageSize = signal(10);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  private syncUrl(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      replaceUrl: true,
      queryParams: {
        page: this.currentPage() > 1 ? this.currentPage() : null,
        size: this.pageSize() !== 10 ? this.pageSize() : null,
        q: this.searchQuery().trim() || null,
      },
    });
  }

  goToPage(p: number): void { this.currentPage.set(p); this.loadProspects(); }
  changePageSize(n: number): void { this.pageSize.set(n); this.currentPage.set(1); this.loadProspects(); }

  isSaving = signal<boolean>(false);
  isConverting = signal<boolean>(false);
  searchQuery = signal<string>('');

  showModal = signal<boolean>(false);
  selectedProspect = signal<WorkshopProspect | null>(null);
  convertingProspect = signal<WorkshopProspect | null>(null);
  serverError = signal<string | null>(null);

  canDelete = computed(() => {
    const role = this.authService.currentUser()?.role;
    return role === 'ADMIN' || role === 'MANAGER';
  });

  ngOnInit(): void {
    this.loadProspects();
  }

  private readonly search$ = new Subject<number>();

  constructor() {
    const qp = this.route.snapshot.queryParamMap;
    this.currentPage.set(Math.max(1, Number(qp.get('page')) || 1));
    this.pageSize.set([10, 25, 50].includes(Number(qp.get('size'))) ? Number(qp.get('size')) : 10);
    this.searchQuery.set(qp.get('q') ?? '');
    this.search$
      .pipe(
        debounce((delay) => timer(delay)),
        switchMap(() => {
          this.syncUrl();
          return this.prospectsApi
            .page({ page: this.currentPage(), pageSize: this.pageSize(), search: this.searchQuery() })
            .pipe(catchError(() => of(null)));
        }),
        takeUntilDestroyed(),
      )
      .subscribe((res) => {
        if (res) {
          const last = Math.max(1, Math.ceil(res.total / this.pageSize()));
          if (res.items.length === 0 && this.currentPage() > last) {
            this.currentPage.set(last);
            return this.loadProspects();
          }
          this.prospects.set(res.items);
          this.total.set(res.total);
        }
        this.isLoading.set(false);
      });
  }

  loadProspects(delayMs = 0): void {
    this.isLoading.set(true);
    this.search$.next(delayMs);
  }

  onSearch(val: string): void {
    this.searchQuery.set(val);
    this.currentPage.set(1);
    this.loadProspects(300);
  }

  openModal(prospect?: WorkshopProspect): void {
    this.selectedProspect.set(prospect ?? null);
    this.serverError.set(null);
    this.showModal.set(true);
  }

  openConvertModal(prospect: WorkshopProspect): void {
    this.convertingProspect.set(prospect);
    this.serverError.set(null);
  }

  handleSave(ev: { id?: string; payload: CreateProspectPayload }): void {
    this.isSaving.set(true);
    this.serverError.set(null);

    const req$ = ev.id
      ? this.prospectsApi.update(ev.id, ev.payload)
      : this.prospectsApi.create(ev.payload);

    req$.subscribe({
      next: () => {
        this.isSaving.set(false);
        this.showModal.set(false);
        this.toast.show('Prospecto guardado correctamente.', 'success');
        this.loadProspects();
      },
      error: (err: { error?: { message?: string | string[] } }) => {
        this.isSaving.set(false);
        const msg = err?.error?.message || 'Error al guardar prospecto.';
        this.serverError.set(Array.isArray(msg) ? msg.join(', ') : msg);
      },
    });
  }

  handleConvert(payload: ConvertProspectPayload): void {
    const target = this.convertingProspect();
    if (!target) return;

    this.isConverting.set(true);
    this.serverError.set(null);

    this.prospectsApi.convertToCustomer(target.id, payload).subscribe({
      next: (res) => {
        this.isConverting.set(false);
        this.convertingProspect.set(null);
        this.toast.show(`"${res.customer.name}" formalizado en Cartera de Clientes.`, 'success');
        this.loadProspects();
      },
      error: (err: { error?: { message?: string | string[] } }) => {
        this.isConverting.set(false);
        const msg = err?.error?.message || 'Error al formalizar el prospecto.';
        this.serverError.set(Array.isArray(msg) ? msg.join(', ') : msg);
      },
    });
  }

  deleteProspect(prospect: WorkshopProspect): void {
    this.prospectsApi.delete(prospect.id).subscribe({
      next: () => {
        this.toast.show('Prospecto eliminado.', 'info');
        this.loadProspects();
      },
      error: () => this.toast.show('No se pudo eliminar el prospecto.', 'error'),
    });
  }
}
