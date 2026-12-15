import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment.development';

export interface FeatureFlags {
  bulkProductImport: boolean;
  priceHistory: boolean;
}

/** Banderas de funcionalidades temporales; las controla el servidor (variables de entorno) */
@Injectable({ providedIn: 'root' })
export class FeaturesService {
  private readonly http = inject(HttpClient);
  readonly flags = signal<FeatureFlags>({ bulkProductImport: false, priceHistory: false });
  private loaded = false;

  async load(force = false): Promise<FeatureFlags> {
    if (this.loaded && !force) return this.flags();
    try {
      this.flags.set(await firstValueFrom(this.http.get<FeatureFlags>(`${environment.apiUrl}/features`)));
      this.loaded = true;
    } catch {
      this.flags.set({ bulkProductImport: false, priceHistory: false });
    }
    return this.flags();
  }
}
