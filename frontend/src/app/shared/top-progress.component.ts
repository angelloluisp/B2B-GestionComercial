import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { LoadingService } from '../core/services/loading.service';

/** Barra fina arriba: aparece si una consulta tarda más de ~200 ms (evita parpadeos) */
@Component({
  selector: 'app-top-progress',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (visible()) {
      <div class="fixed top-0 left-0 right-0 h-0.5 z-[100] overflow-hidden bg-emerald-100" role="progressbar" aria-label="Cargando">
        <div class="h-full w-1/3 bg-emerald-600 top-progress-bar"></div>
      </div>
    }
  `,
  styles: [`
    .top-progress-bar { animation: top-progress 1.1s ease-in-out infinite; }
    @keyframes top-progress { 0% { transform: translateX(-100%); } 100% { transform: translateX(300%); } }
  `],
})
export class TopProgressComponent {
  private readonly loading = inject(LoadingService);
  protected readonly visible = signal(false);
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    effect(() => {
      if (this.loading.busy()) {
        this.timer ??= setTimeout(() => this.visible.set(true), 200);
      } else {
        if (this.timer) clearTimeout(this.timer);
        this.timer = null;
        this.visible.set(false);
      }
    });
  }
}
