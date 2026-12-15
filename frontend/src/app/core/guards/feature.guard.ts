import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { FeaturesService, FeatureFlags } from '../api/features-api.service';

/** Deja entrar solo si la bandera está activa en el servidor */
export const featureGuard =
  (flag: keyof FeatureFlags): CanActivateFn =>
  async () => {
    const flags = await inject(FeaturesService).load(true);
    return flags[flag] ? true : inject(Router).createUrlTree(['/catalog']);
  };
