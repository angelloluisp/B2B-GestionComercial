import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subject, debounceTime, distinctUntilChanged, firstValueFrom, switchMap, of } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../../core/services/auth.service';
import { ProductsApiService } from '../../core/api/products-api.service';
import {
  PriceHistoryApiService,
  type Granularity,
  type HistorySeries,
  type PriceHistoryResult,
  type StockChange,
} from '../../core/api/price-history-api.service';
import { SkeletonComponent } from '../../shared/skeleton.component';
import type { Product } from '../../core/models/product.model';

const COLORS: Record<string, string> = { t1: '#059669', t2: '#2563eb', t3: '#d97706' };
const COST_COLORS = ['#7c3aed', '#db2777', '#0891b2', '#64748b'];
const SOURCES: Record<string, string> = {
  INITIAL: 'Registro inicial', MANUAL: 'Edición manual', BULK_IMPORT: 'Carga masiva', DEMO: 'Datos de muestra',
  SALE: 'Venta', SALE_CANCEL: 'Anulación de venta', RETURN: 'Devolución',
};

const W = 720, H = 280, PL = 52, PR = 16, PT = 14, PB = 32;

@Component({
  selector: 'app-price-history',
  standalone: true,
  imports: [FormsModule, DatePipe, DecimalPipe, SkeletonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-4 max-w-5xl">
      <div class="bg-white border border-slate-200 rounded-xl p-4 relative">
        <label class="text-xs font-medium text-slate-500">Buscar producto (código o nombre)</label>
        <input
          type="text" [ngModel]="query()" (ngModelChange)="onQuery($event)" placeholder="Ej. pastillas de freno"
          class="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
        />
        @if (results().length && !selected()) {
          <ul class="absolute z-10 left-4 right-4 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-64 overflow-auto">
            @for (p of results(); track p.id) {
              <li>
                <button type="button" (click)="select(p)" class="w-full text-left px-3 py-2 text-sm hover:bg-emerald-50">
                  <span class="font-mono text-xs text-slate-500">{{ p.internalCode }}</span> · {{ p.name }}
                </button>
              </li>
            }
          </ul>
        }
      </div>

      @if (!data() && !loading()) {
        <div class="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center text-sm text-slate-500">
          Busca un producto para ver cómo variaron sus precios.
        </div>
      }
      @if (loading()) {
        <div class="space-y-4">
          <app-skeleton variant="kpis" />
          <app-skeleton variant="chart" />
          <app-skeleton variant="table" [rows]="4" />
        </div>
      }
      @if (error()) {
        <div class="bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-sm">{{ error() }}</div>
      }

      @if (data(); as d) {
        <div class="bg-white border border-slate-200 rounded-xl p-4">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="min-w-0">
              <h2 class="text-base font-semibold text-slate-900 truncate">{{ d.product.name }}</h2>
              <p class="text-xs text-slate-500">
                <span class="font-mono">{{ d.product.internalCode }}</span>
                @if (d.product.brand) { · {{ d.product.brand }} }
                @if (d.product.category) { · {{ d.product.category }} }
              </p>
            </div>
            <div class="flex flex-wrap gap-2 text-xs">
              <div class="inline-flex rounded-lg border border-slate-300 overflow-hidden">
                @for (m of [6, 12]; track m) {
                  <button type="button" (click)="setMonths(m)" class="px-3 py-1.5"
                    [class]="months() === m ? 'bg-emerald-700 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'">{{ m }} meses</button>
                }
              </div>
              <div class="inline-flex rounded-lg border border-slate-300 overflow-hidden">
                <button type="button" (click)="setGran('month')" class="px-3 py-1.5"
                  [class]="gran() === 'month' ? 'bg-emerald-700 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'">Mensual</button>
                <button type="button" (click)="setGran('fortnight')" class="px-3 py-1.5"
                  [class]="gran() === 'fortnight' ? 'bg-emerald-700 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'">Quincenal</button>
              </div>
            </div>
          </div>

          <div class="mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            @for (s of d.series; track s.key) {
              <div class="border border-slate-200 rounded-lg p-3">
                <div class="flex items-center gap-1.5 text-xs text-slate-500">
                  <span class="inline-block w-2.5 h-2.5 rounded-full" [style.background]="colorOf(s)"></span>{{ s.label }}
                </div>
                <div class="mt-1 text-lg font-semibold text-slate-900">S/ {{ s.current | number: '1.2-2' }}</div>
                @if (s.pct !== null && s.delta !== null) {
                  <div class="text-xs font-medium" [class]="varClass(s)">
                    {{ s.delta > 0 ? '▲' : s.delta < 0 ? '▼' : '=' }}
                    {{ s.pct > 0 ? '+' : '' }}{{ s.pct | number: '1.1-1' }}% ({{ s.delta > 0 ? '+' : '' }}S/ {{ s.delta | number: '1.2-2' }})
                  </div>
                } @else {
                  <div class="text-xs text-slate-400">Sin datos previos</div>
                }
              </div>
            }
          </div>
        </div>

        <div class="bg-white border border-slate-200 rounded-xl p-4">
          <div class="flex items-center justify-between mb-2">
            <h3 class="text-sm font-semibold text-slate-800">Evolución de precios</h3>
            <div class="flex flex-wrap gap-3 text-xs text-slate-600">
              @for (s of d.series; track s.key) {
                <span class="inline-flex items-center gap-1.5">
                  <svg width="18" height="4"><line x1="0" y1="2" x2="18" y2="2" [attr.stroke]="colorOf(s)" stroke-width="2.5" [attr.stroke-dasharray]="s.kind === 'COST' ? '4 3' : null"/></svg>{{ s.label }}
                </span>
              }
            </div>
          </div>
          @if (chart(); as c) {
            <svg [attr.viewBox]="'0 0 ' + W + ' ' + H" class="w-full h-auto" role="img" aria-label="Gráfico de precios">
              @for (t of c.yTicks; track t.y) {
                <line [attr.x1]="PL" [attr.x2]="W - PR" [attr.y1]="t.y" [attr.y2]="t.y" stroke="#e2e8f0" stroke-width="1"/>
                <text [attr.x]="PL - 6" [attr.y]="t.y + 3" text-anchor="end" font-size="10" fill="#64748b">{{ t.label }}</text>
              }
              @for (x of c.xLabels; track x.x) {
                <text [attr.x]="x.x" [attr.y]="H - 10" text-anchor="middle" font-size="10" fill="#64748b">{{ x.label }}</text>
              }
              @for (l of c.lines; track l.key) {
                @for (seg of l.segments; track $index) {
                  <polyline [attr.points]="seg" fill="none" [attr.stroke]="l.color" stroke-width="2.2"
                    stroke-linejoin="round" stroke-linecap="round" [attr.stroke-dasharray]="l.dashed ? '5 4' : null"/>
                }
                @for (pt of l.dots; track $index) {
                  <circle [attr.cx]="pt.x" [attr.cy]="pt.y" r="3.2" [attr.fill]="l.color" stroke="#fff" stroke-width="1.2">
                    <title>{{ l.label }} · {{ pt.label }}: S/ {{ pt.value | number: '1.2-2' }}</title>
                  </circle>
                }
              }
            </svg>
          }
        </div>

        <div class="bg-white border border-slate-200 rounded-xl">
          <div class="flex border-b border-slate-200 text-sm">
            <button type="button" (click)="tab.set('prices')" class="px-4 py-2.5 -mb-px border-b-2"
              [class]="tab() === 'prices' ? 'border-emerald-600 text-emerald-700 font-medium' : 'border-transparent text-slate-500'">Cambios de precio</button>
            @if (canSeeStock()) {
              <button type="button" (click)="openStock()" class="px-4 py-2.5 -mb-px border-b-2"
                [class]="tab() === 'stock' ? 'border-emerald-600 text-emerald-700 font-medium' : 'border-transparent text-slate-500'">Movimientos de stock</button>
            }
          </div>
          <div class="overflow-x-auto">
            @if (tab() === 'prices') {
              <table class="w-full text-xs">
                <thead class="bg-slate-50 text-slate-500 text-left">
                  <tr><th class="px-3 py-2">Fecha</th><th class="px-3 py-2">Precio</th><th class="px-3 py-2">Antes → Ahora</th><th class="px-3 py-2">Usuario</th><th class="px-3 py-2">Origen</th></tr>
                </thead>
                <tbody>
                  @for (c of d.changes; track c.id) {
                    <tr class="border-t border-slate-100">
                      <td class="px-3 py-2 whitespace-nowrap">{{ c.date | date: 'dd/MM/yyyy HH:mm' }}</td>
                      <td class="px-3 py-2">{{ c.label }}</td>
                      <td class="px-3 py-2 whitespace-nowrap">
                        {{ c.oldValue === null ? '—' : 'S/ ' + (c.oldValue | number: '1.2-2') }} → <b>S/ {{ c.newValue | number: '1.2-2' }}</b>
                      </td>
                      <td class="px-3 py-2">{{ c.user ?? 'Sistema' }}</td>
                      <td class="px-3 py-2">{{ sourceLabel(c.source) }}</td>
                    </tr>
                  } @empty {
                    <tr><td colspan="5" class="px-3 py-8 text-center text-slate-400">Sin cambios registrados en este período.</td></tr>
                  }
                </tbody>
              </table>
            } @else {
              <table class="w-full text-xs">
                <thead class="bg-slate-50 text-slate-500 text-left">
                  <tr><th class="px-3 py-2">Fecha</th><th class="px-3 py-2">Proveedor</th><th class="px-3 py-2">Stock</th><th class="px-3 py-2">Variación</th><th class="px-3 py-2">Usuario</th><th class="px-3 py-2">Origen</th></tr>
                </thead>
                <tbody>
                  @for (s of stock(); track s.id) {
                    <tr class="border-t border-slate-100">
                      <td class="px-3 py-2 whitespace-nowrap">{{ s.date | date: 'dd/MM/yyyy HH:mm' }}</td>
                      <td class="px-3 py-2">{{ s.supplier }}</td>
                      <td class="px-3 py-2">{{ s.oldStock ?? '—' }} → <b>{{ s.newStock }}</b></td>
                      <td class="px-3 py-2 font-medium" [class]="s.delta >= 0 ? 'text-emerald-700' : 'text-red-600'">{{ s.delta > 0 ? '+' : '' }}{{ s.delta }}</td>
                      <td class="px-3 py-2">{{ s.user ?? 'Sistema' }}</td>
                      <td class="px-3 py-2">{{ sourceLabel(s.source) }}</td>
                    </tr>
                  } @empty {
                    <tr><td colspan="6" class="px-3 py-8 text-center text-slate-400">Sin movimientos de stock en este período.</td></tr>
                  }
                </tbody>
              </table>
            }
          </div>
        </div>
      }
    </div>
  `,
})
export class PriceHistoryComponent {
  private readonly api = inject(PriceHistoryApiService);
  private readonly products = inject(ProductsApiService);
  private readonly auth = inject(AuthService);

  protected readonly W = W; protected readonly H = H; protected readonly PL = PL; protected readonly PR = PR;

  readonly query = signal('');
  readonly results = signal<Product[]>([]);
  readonly selected = signal<Product | null>(null);
  readonly data = signal<PriceHistoryResult | null>(null);
  readonly stock = signal<StockChange[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly months = signal(6);
  readonly gran = signal<Granularity>('month');
  readonly tab = signal<'prices' | 'stock'>('prices');
  readonly canSeeStock = computed(() => ['ADMIN', 'MANAGER'].includes(this.auth.currentUser()?.role ?? ''));

  private readonly query$ = new Subject<string>();

  constructor() {
    this.query$
      .pipe(
        debounceTime(300),
        distinctUntilChanged(),
        switchMap((q) => (q.trim().length >= 2 ? this.products.search({ query: q, limit: 8 }) : of([] as Product[]))),
        takeUntilDestroyed(),
      )
      .subscribe((r) => this.results.set(r));
  }

  onQuery(v: string): void {
    this.query.set(v);
    this.selected.set(null);
    this.query$.next(v);
  }

  select(p: Product): void {
    this.selected.set(p);
    this.query.set(`${p.internalCode} · ${p.name}`);
    this.results.set([]);
    this.tab.set('prices');
    void this.load();
  }

  setMonths(m: number): void { this.months.set(m); void this.load(); }
  setGran(g: Granularity): void { this.gran.set(g); void this.load(); }

  async load(): Promise<void> {
    const p = this.selected();
    if (!p) return;
    this.loading.set(true);
    this.error.set('');
    try {
      this.data.set(await firstValueFrom(this.api.prices(p.id, this.months(), this.gran())));
      if (this.tab() === 'stock') await this.openStock();
    } catch (e: unknown) {
      this.data.set(null);
      this.error.set((e as { status?: number }).status === 404 ? 'El historial de precios no está disponible.' : 'No se pudo cargar el historial.');
    } finally {
      this.loading.set(false);
    }
  }

  async openStock(): Promise<void> {
    const p = this.selected();
    if (!p) return;
    this.tab.set('stock');
    try { this.stock.set(await firstValueFrom(this.api.stock(p.id, this.months()))); } catch { this.stock.set([]); }
  }

  sourceLabel(s: string): string { return SOURCES[s] ?? s; }

  colorOf(s: HistorySeries): string {
    if (COLORS[s.key]) return COLORS[s.key];
    const costs = this.data()?.series.filter((x) => x.kind === 'COST') ?? [];
    return COST_COLORS[Math.max(0, costs.findIndex((x) => x.key === s.key)) % COST_COLORS.length];
  }

  varClass(s: HistorySeries): string {
    // En costos, subir es malo (rojo); en precios de venta, subir es bueno (verde)
    const up = (s.delta ?? 0) > 0, down = (s.delta ?? 0) < 0;
    if (!up && !down) return 'text-slate-500';
    const good = s.kind === 'COST' ? down : up;
    return good ? 'text-emerald-600' : 'text-red-600';
  }

  /** Gráfico de líneas dibujado a mano en SVG: los valores nulos cortan la línea */
  readonly chart = computed(() => {
    const d = this.data();
    if (!d || !d.points.length) return null;
    const vals = d.points.flatMap((p) => Object.values(p.values)).filter((v): v is number => v !== null);
    if (!vals.length) return null;
    let min = Math.min(...vals), max = Math.max(...vals);
    const pad = (max - min || max * 0.1 || 1) * 0.15;
    min = Math.max(0, min - pad); max += pad;
    const n = d.points.length;
    const x = (i: number) => (n === 1 ? (W + PL - PR) / 2 : PL + (i * (W - PL - PR)) / (n - 1));
    const y = (v: number) => PT + (1 - (v - min) / (max - min)) * (H - PT - PB);
    const yTicks = Array.from({ length: 5 }, (_, k) => {
      const v = min + ((max - min) * k) / 4;
      return { y: y(v), label: v.toFixed(2) };
    });
    const step = Math.ceil(n / 8);
    const xLabels = d.points.map((p, i) => ({ x: x(i), label: p.label, i })).filter((l) => l.i % step === 0 || l.i === n - 1);
    const lines = d.series.map((s) => {
      const segments: string[] = [];
      let cur: string[] = [];
      const dots: { x: number; y: number; value: number; label: string }[] = [];
      d.points.forEach((p, i) => {
        const v = p.values[s.key];
        if (v === null || v === undefined) {
          if (cur.length > 1) segments.push(cur.join(' '));
          cur = [];
          return;
        }
        cur.push(`${x(i).toFixed(1)},${y(v).toFixed(1)}`);
        dots.push({ x: x(i), y: y(v), value: v, label: p.label });
      });
      if (cur.length > 1) segments.push(cur.join(' '));
      return { key: s.key, label: s.label, color: this.colorOf(s), dashed: s.kind === 'COST', segments, dots };
    });
    return { yTicks, xLabels, lines };
  });
}
