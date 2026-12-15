import { Injectable, computed, signal } from '@angular/core';

/** Cuenta las peticiones HTTP en curso para la barra de progreso superior */
@Injectable({ providedIn: 'root' })
export class LoadingService {
  private readonly pending = signal(0);
  readonly busy = computed(() => this.pending() > 0);
  start(): void { this.pending.update((n) => n + 1); }
  end(): void { this.pending.update((n) => Math.max(0, n - 1)); }
}
