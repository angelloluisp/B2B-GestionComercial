import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import type { InventorySummary } from '../../../core/models/dashboard.model';

@Component({
  selector: 'app-inventory-summary',
  standalone: true,
  imports: [DatePipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="space-y-3">
      @if (detailed()) {
        <div class="grid grid-cols-3 gap-3">
          <div class="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 text-amber-900">
            <span class="text-2xl font-black font-mono block">{{ data().counts.toReplenish }}</span>
            <span class="text-xs font-semibold">Por reponer</span>
          </div>
          <div class="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 text-rose-800">
            <span class="text-2xl font-black font-mono block">{{ data().counts.outOfStock }}</span>
            <span class="text-xs font-semibold">Agotados</span>
          </div>
          <div class="bg-white border border-slate-200 rounded-2xl p-3.5 text-slate-700">
            <span class="text-2xl font-black font-mono block">{{ data().counts.guaranteeUnits }}</span>
            <span class="text-xs font-semibold">Unidades en garantía</span>
          </div>
        </div>
      }

      <div id="por-reponer" class="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
        <div class="flex flex-wrap items-baseline justify-between gap-2 mb-2">
          <h3 class="text-xs font-bold text-slate-900">Por reponer</h3>
          <a routerLink="/catalog" class="text-[11px] font-semibold text-emerald-800 hover:text-emerald-950">
            Ir al catálogo &rarr;
          </a>
        </div>
        @if (data().replenish.length) {
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead>
                <tr class="text-[9px] font-mono font-bold uppercase tracking-wider text-slate-400 border-b border-slate-200">
                  <th class="py-2 pr-3">Producto</th>
                  <th class="py-2 px-3 text-center">Stock</th>
                  <th class="py-2 px-3 text-center">Mínimo</th>
                  <th class="py-2 px-3 text-center" title="Hasta completar el doble del mínimo">Sugerido</th>
                  <th class="py-2 pl-3 hidden sm:table-cell">Proveedor</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                @for (item of data().replenish; track item.id) {
                  <tr>
                    <td class="py-2 pr-3">
                      <span class="font-mono text-[10px] text-slate-400 block">{{ item.code }}</span>
                      <span class="font-semibold text-slate-800">{{ item.name }}</span>
                      <span class="block sm:hidden text-[10px] text-slate-400">{{ item.suppliers || 'Sin proveedor' }}</span>
                    </td>
                    <td
                      class="py-2 px-3 text-center font-mono font-bold"
                      [class]="item.stock === 0 ? 'text-rose-700' : 'text-amber-700'"
                    >
                      {{ item.stock === 0 ? 'Agotado' : item.stock }}
                    </td>
                    <td class="py-2 px-3 text-center font-mono text-slate-500">{{ item.minStock }}</td>
                    <td class="py-2 px-3 text-center font-mono font-bold text-slate-900">{{ item.suggested }}</td>
                    <td class="py-2 pl-3 text-slate-500 hidden sm:table-cell">{{ item.suppliers || 'Sin proveedor' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          @if (data().counts.toReplenish > data().replenish.length) {
            <p class="text-[11px] text-slate-400 font-mono mt-2">
              Se muestran los {{ data().replenish.length }} más urgentes de {{ data().counts.toReplenish }}.
            </p>
          }
        } @else {
          <p class="text-xs text-slate-400 py-3">Todo está por encima del stock mínimo.</p>
        }
      </div>

      @if (detailed()) {
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
            <h3 class="text-xs font-bold text-slate-900 mb-2">Stock en garantía</h3>
            @for (item of data().guarantee; track item.id) {
              <div class="py-1.5 border-b border-slate-100 last:border-0 text-xs flex justify-between gap-3">
                <span class="min-w-0">
                  <span class="block truncate text-slate-800">{{ item.name }}</span>
                  <span class="block text-[10px] font-mono text-slate-400">
                    {{ item.code }} &bull; {{ item.supplier }}
                  </span>
                </span>
                <strong class="font-mono whitespace-nowrap">{{ item.quantity }} un</strong>
              </div>
            } @empty {
              <p class="text-xs text-slate-400 py-3">No hay productos en garantía.</p>
            }
          </div>

          <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
            <h3 class="text-xs font-bold text-slate-900 mb-2">Devoluciones recientes</h3>
            @for (ret of data().recentReturns; track ret.code) {
              <div class="py-1.5 border-b border-slate-100 last:border-0 text-xs">
                <div class="flex justify-between gap-2">
                  <span class="font-mono font-bold text-slate-800">{{ ret.code }}</span>
                  <span
                    class="text-[10px] font-bold"
                    [class]="ret.condition === 'DEFECTIVE' ? 'text-rose-700' : 'text-emerald-700'"
                  >
                    {{ ret.condition === 'DEFECTIVE' ? 'Con falla' : 'Vuelve a stock' }}
                  </span>
                </div>
                @for (line of ret.items; track $index) {
                  <span class="block truncate text-slate-600">{{ line.quantity }} × {{ line.name }}</span>
                }
                <span class="block text-[10px] text-slate-400">
                  {{ ret.createdAt | date: 'dd/MM HH:mm' }} &bull; {{ ret.reason }}
                </span>
              </div>
            } @empty {
              <p class="text-xs text-slate-400 py-3">Sin devoluciones registradas.</p>
            }
          </div>

          <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
            <h3 class="text-xs font-bold text-slate-900 mb-2">Mayor rotación (30 días)</h3>
            @for (item of data().topRotation; track item.code) {
              <div class="py-1.5 border-b border-slate-100 last:border-0 text-xs flex justify-between gap-3">
                <span class="truncate text-slate-800">{{ item.name }}</span>
                <span class="font-mono whitespace-nowrap text-slate-500">
                  {{ item.units }} vend. &bull;
                  <strong class="text-slate-900">{{ item.stock }} en stock</strong>
                </span>
              </div>
            } @empty {
              <p class="text-xs text-slate-400 py-3">Sin ventas en los últimos 30 días.</p>
            }
          </div>
        </div>
      }
    </section>
  `,
})
export class InventorySummaryComponent {
  readonly data = input.required<InventorySummary>();
  /** Vista completa para almacén; gerencia solo ve la lista por reponer */
  readonly detailed = input(false);
}
