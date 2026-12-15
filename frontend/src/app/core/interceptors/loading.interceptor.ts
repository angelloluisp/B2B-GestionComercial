import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { finalize } from 'rxjs';
import { LoadingService } from '../services/loading.service';

export const loadingInterceptor: HttpInterceptorFn = (req, next) => {
  // Consultas "mientras escribes" y comprobaciones silenciosas no encienden la barra
  if (req.headers.has('X-Silent')) return next(req.clone({ headers: req.headers.delete('X-Silent') }));
  const loading = inject(LoadingService);
  loading.start();
  return next(req).pipe(finalize(() => loading.end()));
};
