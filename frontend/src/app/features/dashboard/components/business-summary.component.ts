import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { BusinessSummary } from '../../../core/models/dashboard.model';

const PAYMENT_LABELS: Record<string, string> = {
  CASH: 'Efectivo',
  YAPE_PLIN: 'Yape / Plin',
  CARD_POS: 'Tarjeta POS',
  BANK_TRANSFER: 'Transferencia',
};

const PREVIOUS_LABELS = {
  today: 'vs. ayer a esta hora',
  '7d': 'vs. 7 días anteriores',
  month: 'vs. mes anterior a esta fecha',
};

interface Kpi {
  label: string;
  value: string;
  detail: string;
  change: number | null;
}

const money = (value: number) =>
  `S/ ${value.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** "2026-12-10" -> "10/12", sin pasar por la zona horaria del navegador */
const shortDay = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Sin base de comparación no se inventa un porcentaje */
const change = (current: number, previous: number) =>
  previous > 0 ? Math.round(((current - previous) / previous) * 100) : null;

@Component({
  selector: 'app-business-summary',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="space-y-4">
      <!-- Por atender -->
      <div>
        <h2 class="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400 mb-1.5">
          Por atender
        </h2>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <a routerLink="/approvals" [class]="alertClass(data().attention.pendingApprovals)">
            <span class="text-2xl font-black font-mono">{{ data().attention.pendingApprovals }}</span>
            <span class="text-xs font-semibold">Proformas por aprobar &rarr;</span>
          </a>
          <a
            routerLink="/sales"
            [class]="alertClass(invoicesToReview(), data().attention.rejectedInvoices > 0)"
          >
            <span class="text-2xl font-black font-mono">{{ invoicesToReview() }}</span>
            <span class="text-xs font-semibold">
              Comprobantes por revisar &rarr;
              @if (data().attention.rejectedInvoices > 0) {
                <span class="block text-[10px]">{{ data().attention.rejectedInvoices }} rechazados</span>
              }
            </span>
          </a>
          <button
            type="button"
            (click)="scrollToReplenish()"
            [class]="alertClass(data().attention.toReplenish)"
          >
            <span class="text-2xl font-black font-mono">{{ data().attention.toReplenish }}</span>
            <span class="text-xs font-semibold">Productos por reponer &darr;</span>
          </button>
        </div>
      </div>

      <!-- Resultados -->
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
        @for (kpi of kpis(); track kpi.label) {
          <div class="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs min-w-0">
            <span class="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider block">
              {{ kpi.label }}
            </span>
            <span class="text-lg sm:text-2xl font-black font-mono text-slate-900 block truncate">
              {{ kpi.value }}
            </span>
            <span class="text-[10px] font-mono text-slate-500 block">{{ kpi.detail }}</span>
            @if (kpi.change !== null) {
              <span
                class="text-[10px] font-mono font-bold block"
                [class]="kpi.change < 0 ? 'text-amber-700' : 'text-emerald-700'"
              >
                {{ kpi.change > 0 ? '▲ +' : kpi.change < 0 ? '▼ ' : '= ' }}{{ kpi.change }}%
                {{ previousLabel() }}
              </span>
            } @else {
              <span class="text-[10px] font-mono text-slate-400 block">Sin periodo para comparar</span>
            }
          </div>
        }
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <!-- Ventas por día -->
        <div class="lg:col-span-2 bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
          <div class="flex flex-wrap items-baseline justify-between gap-2 mb-3">
            <h3 class="text-xs font-bold text-slate-900">Ventas netas por día</h3>
            <span class="text-[11px] font-mono text-emerald-800 font-semibold" aria-live="polite">
              {{ activeBar().label }}: {{ activeBar().value }}
            </span>
          </div>
          <div class="flex gap-1 h-40">
            @for (bar of bars(); track bar.date) {
              <button
                type="button"
                class="flex-1 h-full flex flex-col justify-end cursor-pointer min-w-0"
                [attr.aria-label]="bar.label + ': ' + bar.value"
                [title]="bar.label + ': ' + bar.value"
                (mouseenter)="selectedDay.set(bar.date)"
                (focus)="selectedDay.set(bar.date)"
                (click)="selectedDay.set(bar.date)"
              >
                <span
                  class="block w-full rounded-t-md transition-colors"
                  [class]="bar.date === activeBar().date ? 'bg-emerald-800' : 'bg-emerald-300'"
                  [style.height.%]="bar.height"
                ></span>
              </button>
            }
          </div>
          <div class="flex justify-between text-[10px] font-mono text-slate-400 mt-1">
            <span>{{ bars()[0]?.label }}</span>
            <span>{{ bars()[bars().length - 1]?.label }}</span>
          </div>
        </div>

        <!-- Cobros -->
        <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs space-y-2.5">
          <h3 class="text-xs font-bold text-slate-900">Cobros por medio de pago</h3>
          @for (payment of payments(); track payment.label) {
            <div>
              <div class="flex justify-between text-[11px] mb-0.5">
                <span class="text-slate-600">{{ payment.label }}</span>
                <span class="font-mono font-bold text-slate-900">{{ payment.value }}</span>
              </div>
              <div class="h-2 rounded-full bg-slate-100">
                <div class="h-2 rounded-full bg-emerald-600" [style.width.%]="payment.width"></div>
              </div>
            </div>
          }
          @if (data().redeemedVouchers > 0) {
            <p class="text-[11px] text-slate-500 font-mono pt-1 border-t border-slate-100">
              Además, vales canjeados: {{ format(data().redeemedVouchers) }}
            </p>
          }
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
          <h3 class="text-xs font-bold text-slate-900 mb-2">Productos más vendidos</h3>
          @for (product of data().topProducts; track $index) {
            <div class="flex items-center justify-between gap-3 py-1.5 border-b border-slate-100 last:border-0 text-xs">
              <span class="truncate text-slate-700">{{ $index + 1 }}. {{ product.name }}</span>
              <span class="font-mono whitespace-nowrap text-slate-500">
                {{ product.units }} un &bull;
                <strong class="text-slate-900">{{ format(product.amount) }}</strong>
              </span>
            </div>
          } @empty {
            <p class="text-xs text-slate-400 py-3">Sin ventas en este periodo.</p>
          }
        </div>

        <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
          <h3 class="text-xs font-bold text-slate-900 mb-2">Ventas por vendedor</h3>
          @for (seller of data().sellers; track seller.name) {
            <div class="flex items-center justify-between gap-3 py-1.5 border-b border-slate-100 last:border-0 text-xs">
              <span class="truncate text-slate-700">{{ seller.name }}</span>
              <strong class="font-mono text-slate-900">{{ format(seller.total) }}</strong>
            </div>
          } @empty {
            <p class="text-xs text-slate-400 py-3">Sin ventas en este periodo.</p>
          }
        </div>
      </div>
    </section>
  `,
})
export class BusinessSummaryComponent {
  readonly data = input.required<BusinessSummary>();
  readonly selectedDay = signal<string | null>(null);

  readonly format = money;
  readonly previousLabel = computed(() => PREVIOUS_LABELS[this.data().period]);
  readonly invoicesToReview = computed(
    () => this.data().attention.pendingInvoices + this.data().attention.rejectedInvoices,
  );

  readonly kpis = computed<Kpi[]>(() => {
    const { current, previous } = this.data();
    return [
      {
        label: 'Ventas netas',
        value: money(current.netSales),
        detail: 'Con IGV, menos devoluciones',
        change: change(current.netSales, previous.netSales),
      },
      {
        label: 'Margen bruto',
        value: money(current.margin),
        detail: `${current.marginPercent}% de la venta sin IGV`,
        change: change(current.margin, previous.margin),
      },
      {
        label: 'N.º de ventas',
        value: String(current.salesCount),
        detail: 'Sin contar anuladas',
        change: change(current.salesCount, previous.salesCount),
      },
      {
        label: 'Ticket promedio',
        value: money(current.averageTicket),
        detail: 'Por venta',
        change: change(current.averageTicket, previous.averageTicket),
      },
    ];
  });

  readonly bars = computed(() => {
    const daily = this.data().daily;
    const max = Math.max(...daily.map((d) => d.total), 0);
    return daily.map((d) => ({
      date: d.date,
      label: shortDay(d.date),
      value: money(d.total),
      // Un mínimo visible para poder señalar los días sin ventas
      height: max > 0 && d.total > 0 ? Math.max((d.total / max) * 100, 3) : 1,
    }));
  });

  readonly activeBar = computed(() => {
    const bars = this.bars();
    return (
      bars.find((b) => b.date === this.selectedDay()) ??
      bars[bars.length - 1] ?? { date: '', label: '', value: '' }
    );
  });

  readonly payments = computed(() => {
    const rows = this.data().payments;
    const max = Math.max(...rows.map((p) => p.amount), 0);
    return rows.map((p) => ({
      label: PAYMENT_LABELS[p.method] ?? p.method,
      value: money(p.amount),
      width: max > 0 ? (p.amount / max) * 100 : 0,
    }));
  });

  alertClass(count: number, critical = false): string {
    const base =
      'flex items-center gap-3 p-3.5 rounded-2xl border shadow-2xs text-left transition-colors cursor-pointer ';
    if (critical) return base + 'bg-rose-50 border-rose-200 text-rose-800 hover:bg-rose-100';
    if (count > 0) return base + 'bg-amber-50 border-amber-200 text-amber-900 hover:bg-amber-100';
    return base + 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50';
  }

  scrollToReplenish(): void {
    document.getElementById('por-reponer')?.scrollIntoView({ behavior: 'smooth' });
  }
}
