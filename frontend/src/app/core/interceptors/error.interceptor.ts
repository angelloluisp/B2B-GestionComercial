import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError, timeout, TimeoutError } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { ToastService } from '../services/toast.service';

/** El hosting puede tardar en despertar; por eso los márgenes son amplios */
const READ_TIMEOUT_MS = 45_000;
const WRITE_TIMEOUT_MS = 60_000;

export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const toast = inject(ToastService);
  const isRead = req.method === 'GET';

  return next(req).pipe(
    timeout(isRead ? READ_TIMEOUT_MS : WRITE_TIMEOUT_MS),
    catchError((error: unknown) => {
      const status = error instanceof HttpErrorResponse ? error.status : undefined;

      if (status === 401 && !req.url.includes('/auth/')) {
        auth.logout();
        router.navigate(['/login']);
      } else if (error instanceof TimeoutError || status === 0) {
        toast.show(
          isRead
            ? 'Sin respuesta del servidor. Intente nuevamente.'
            : 'Sin respuesta del servidor. Verifique si la operación se registró antes de repetirla.',
          'error',
          8000,
        );
      } else if (isRead && status !== undefined && status >= 500) {
        toast.show('El servidor tuvo un error; la información puede estar incompleta.', 'error', 6000);
      }

      return throwError(() => error);
    }),
  );
};
