import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { homePathFor } from '../auth/home-path';

/** Con sesión abierta no se vuelve al login (p. ej. al pulsar "atrás") */
export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  if (!auth.isAuthenticated()) return true;

  return inject(Router).createUrlTree([homePathFor(auth.currentUser()?.role)]);
};
