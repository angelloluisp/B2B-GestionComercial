import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { Observable, Subscription } from 'rxjs';
import { DashboardApiService } from '../../core/api/dashboard-api.service';
import { AuthService } from '../../core/services/auth.service';
import type {
  BusinessSummary,
  DashboardPeriod,
  InventorySummary,
} from '../../core/models/dashboard.model';
import { BusinessSummaryComponent } from './components/business-summary.component';
import { InventorySummaryComponent } from './components/inventory-summary.component';

import { SkeletonComponent } from '../../shared/skeleton.component';
@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [SkeletonComponent, BusinessSummaryComponent, InventorySummaryComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-4 font-sans">
      <header class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-lg font-extrabold text-slate-900 tracking-tight">Inicio</h1>
          <p class="text-xs text-slate-500">
            {{ showBusiness() ? 'Resumen del negocio' : 'Resumen de inventario' }}
          </p>
        </div>
        <div class="flex items-center gap-1.5">
          @if (showBusiness()) {
            @for (option of periods; track option.id) {
              <button
                type="button"
                (click)="selectPeriod(option.id)"
                [attr.aria-pressed]="period() === option.id"
                class="px-3 py-1.5 rounded-full text-xs cursor-pointer transition-all"
                [class]="
                  period() === option.id
                    ? 'bg-emerald-900 text-white font-bold shadow-xs'
                    : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                "
              >
                {{ option.label }}
              </button>
            }
          }
          <button
            type="button"
            (click)="load()"
            [disabled]="isLoading()"
            class="px-3 py-1.5 rounded-full text-xs bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 cursor-pointer disabled:opacity-40"
          >
            {{ isLoading() ? 'Cargando…' : 'Actualizar' }}
          </button>
        </div>
      </header>

      @if (failed()) {
        <div class="bg-rose-50 border border-rose-200 text-rose-800 p-3 rounded-xl text-xs" role="alert">
          No se pudo cargar el resumen. Pulse "Actualizar" para intentarlo de nuevo.
        </div>
      }

      @if (showBusiness() && business(); as summary) {
        <app-business-summary class="block" [data]="summary" />
      }
      @if (inventory(); as stock) {
        <app-inventory-summary class="block" [data]="stock" [detailed]="!showBusiness()" />
      }

      @if (isLoading() && !inventory()) {
        <div class="space-y-4">
          <app-skeleton variant="kpis" />
          <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div class="lg:col-span-2"><app-skeleton variant="chart" /></div>
            <app-skeleton variant="chart" />
          </div>
          <app-skeleton variant="table" [rows]="4" />
        </div>
      }
    </div>
  `,
})
export class DashboardComponent implements OnInit {
  private readonly api = inject(DashboardApiService);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  readonly periods: { id: DashboardPeriod; label: string }[] = [
    { id: 'today', label: 'Hoy' },
    { id: '7d', label: '7 días' },
    { id: 'month', label: 'Mes' },
  ];

  readonly period = signal<DashboardPeriod>('today');
  readonly business = signal<BusinessSummary | null>(null);
  readonly inventory = signal<InventorySummary | null>(null);
  readonly failed = signal(false);
  private readonly pending = signal(0);
  readonly isLoading = computed(() => this.pending() > 0);

  readonly showBusiness = computed(() => {
    const role = this.auth.currentUser()?.role;
    return role === 'ADMIN' || role === 'MANAGER';
  });

  private businessRequest?: Subscription;
  private inventoryRequest?: Subscription;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.failed.set(false);
    this.loadBusiness();
    this.inventoryRequest?.unsubscribe();
    this.inventoryRequest = this.track(this.api.inventory(), (data) => this.inventory.set(data));
  }

  selectPeriod(period: DashboardPeriod): void {
    this.period.set(period);
    this.failed.set(false);
    this.loadBusiness();
  }

  private loadBusiness(): void {
    if (!this.showBusiness()) return;
    // Una respuesta atrasada no debe pisar al periodo elegido después
    this.businessRequest?.unsubscribe();
    this.businessRequest = this.track(this.api.business(this.period()), (data) =>
      this.business.set(data),
    );
  }

  private track<T>(request: Observable<T>, next: (value: T) => void): Subscription {
    this.pending.update((n) => n + 1);
    const subscription = request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next,
      error: () => this.failed.set(true),
    });
    // Se descuenta al terminar, fallar o cancelarse
    subscription.add(() => this.pending.update((n) => n - 1));
    return subscription;
  }
}
