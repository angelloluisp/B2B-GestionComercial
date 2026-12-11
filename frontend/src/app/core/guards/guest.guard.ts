import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

/** Con sesión abierta no se vuelve al login (p. ej. al pulsar "atrás") */
export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  if (!auth.isAuthenticated()) return true;

  const home = auth.currentUser()?.role === 'WAREHOUSE' ? '/catalog' : '/proformas/create';
  return inject(Router).createUrlTree([home]);
};
