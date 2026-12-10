import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  StreamableFile,
} from '@nestjs/common';
import { map, Observable } from 'rxjs';

/** El vendedor no ve costos de compra en ninguna respuesta */
@Injectable()
export class HideCostInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const { user } = context
      .switchToHttp()
      .getRequest<{ user?: { role?: string } }>();
    if (user?.role !== 'SELLER') return next.handle();

    return next.handle().pipe(
      map((data) => {
        if (!data || data instanceof StreamableFile) return data;
        return JSON.parse(
          JSON.stringify(data, (key, value) =>
            key === 'costPrice' ? undefined : value,
          ),
        );
      }),
    );
  }
}
