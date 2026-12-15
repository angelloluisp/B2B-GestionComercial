import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * Marcador de posición mientras llegan los datos.
 *  - table: filas de una tabla (en móvil se ven como tarjetas)
 *  - kpis:  fila de tarjetas con cifras
 *  - chart: bloque para gráficos
 */
@Component({
  selector: 'app-skeleton',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div role="status" aria-live="polite" aria-label="Cargando información" class="animate-pulse">
      @switch (variant()) {
        @case ('kpis') {
          <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
            @for (i of items(); track i) {
              <div class="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                <div class="h-2.5 w-20 bg-slate-200 rounded"></div>
                <div class="h-6 w-28 bg-slate-200 rounded"></div>
                <div class="h-2.5 w-24 bg-slate-100 rounded"></div>
              </div>
            }
          </div>
        }
        @case ('chart') {
          <div class="bg-white border border-slate-200 rounded-2xl p-4">
            <div class="h-3 w-40 bg-slate-200 rounded mb-4"></div>
            <div class="flex items-end gap-2 h-40">
              @for (h of bars; track $index) {
                <div class="flex-1 bg-slate-100 rounded-t" [style.height.%]="h"></div>
              }
            </div>
          </div>
        }
        @default {
          <div class="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div class="h-9 bg-slate-50 border-b border-slate-200"></div>
            @for (i of items(); track i) {
              <div class="flex items-center gap-4 px-4 py-3.5 border-b border-slate-100 last:border-0">
                <div class="h-8 w-8 rounded-full bg-slate-200 shrink-0"></div>
                <div class="flex-1 space-y-2 min-w-0">
                  <div class="h-3 bg-slate-200 rounded" [style.width.%]="55 + (i * 13) % 35"></div>
                  <div class="h-2.5 bg-slate-100 rounded w-1/3"></div>
                </div>
                <div class="hidden sm:block h-3 w-16 bg-slate-200 rounded"></div>
                <div class="hidden md:block h-5 w-20 bg-slate-100 rounded-full"></div>
              </div>
            }
          </div>
        }
      }
    </div>
  `,
})
export class SkeletonComponent {
  readonly variant = input<'table' | 'kpis' | 'chart'>('table');
  readonly rows = input(6);
  readonly items = computed(() => Array.from({ length: this.variant() === 'kpis' ? 4 : this.rows() }, (_, i) => i));
  protected readonly bars = [40, 65, 30, 80, 55, 70, 35, 90, 50, 60, 45, 75];
}
