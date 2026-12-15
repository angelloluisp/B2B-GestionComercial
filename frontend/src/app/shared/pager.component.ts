import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

/** Paginador compartido: "Mostrando x–y de z", páginas con puntos suspensivos y selector de filas */
@Component({
  selector: 'app-pager',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="p-3 sm:p-3.5 border-t border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
      <div class="flex items-center gap-3 flex-wrap justify-center">
        <span class="text-[11px]">
          @if (total() === 0) { Sin resultados } @else {
            Mostrando <strong>{{ from() }}–{{ to() }}</strong> de <strong>{{ total() }}</strong> {{ label() }}
          }
        </span>
        <label class="flex items-center gap-1.5 text-[11px]">
          Filas
          <select
            [value]="pageSize()"
            (change)="sizeChange.emit(+$any($event.target).value)"
            class="border border-slate-200 rounded-lg bg-white px-1.5 py-1 text-xs cursor-pointer"
          >
            @for (s of sizes; track s) { <option [value]="s" [selected]="s === pageSize()">{{ s }}</option> }
          </select>
        </label>
      </div>

      @if (totalPages() > 1) {
        <nav class="flex items-center gap-1" aria-label="Paginación">
          <button type="button" (click)="go(page() - 1)" [disabled]="page() <= 1" aria-label="Página anterior"
            class="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer">‹</button>
          @for (p of pages(); track $index) {
            @if (p === 0) {
              <span class="px-1 text-slate-400">…</span>
            } @else {
              <button type="button" (click)="go(p)" [attr.aria-current]="p === page() ? 'page' : null"
                class="min-w-7 px-2 py-1 rounded-lg border cursor-pointer"
                [class]="p === page() ? 'bg-slate-900 text-white font-bold border-slate-900' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'">{{ p }}</button>
            }
          }
          <button type="button" (click)="go(page() + 1)" [disabled]="page() >= totalPages()" aria-label="Página siguiente"
            class="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer">›</button>
        </nav>
      }
    </div>
  `,
})
export class PagerComponent {
  readonly page = input.required<number>();
  readonly pageSize = input.required<number>();
  readonly total = input.required<number>();
  readonly label = input('registros');
  readonly pageChange = output<number>();
  readonly sizeChange = output<number>();
  protected readonly sizes = [10, 25, 50];

  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize())));
  readonly from = computed(() => (this.page() - 1) * this.pageSize() + 1);
  readonly to = computed(() => Math.min(this.page() * this.pageSize(), this.total()));

  /** 0 representa "…" */
  readonly pages = computed(() => {
    const n = this.totalPages(), c = this.page();
    if (n <= 7) return Array.from({ length: n }, (_, i) => i + 1);
    const set = new Set([1, 2, c - 1, c, c + 1, n - 1, n].filter((p) => p >= 1 && p <= n));
    const sorted = [...set].sort((a, b) => a - b);
    const out: number[] = [];
    sorted.forEach((p, i) => { if (i && p - sorted[i - 1] > 1) out.push(0); out.push(p); });
    return out;
  });

  protected go(p: number): void {
    if (p >= 1 && p <= this.totalPages() && p !== this.page()) this.pageChange.emit(p);
  }
}
