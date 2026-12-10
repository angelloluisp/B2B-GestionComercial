import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service.js';
import { NubefactService } from '../../infrastructure/services/nubefact.service.js';
import { SalesService } from './sales.service.js';

const MINUTE = 60_000;
const BATCH_SIZE = 20;
/** Margen para no competir con el envío que se hace al cobrar */
const MIN_AGE = 2 * MINUTE;
/** Primeras revisiones cada 10 minutos; después, cada hora */
const FAST_ATTEMPTS = 6;
const FAST_RETRY = 10 * MINUTE;
const SLOW_RETRY = 60 * MINUTE;

/**
 * Actualiza solo los comprobantes que quedaron pendientes de SUNAT.
 * NUBEFACT_SYNC_INTERVAL_MINUTES cambia la frecuencia (0 la desactiva).
 */
@Injectable()
export class InvoiceSyncService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(InvoiceSyncService.name);
  private timers: NodeJS.Timeout[] = [];
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly salesService: SalesService,
    private readonly nubefactService: NubefactService,
  ) {}

  onModuleInit() {
    const configured = process.env['NUBEFACT_SYNC_INTERVAL_MINUTES']?.trim();
    const minutes = configured ? Number(configured) : 10;
    if (!(minutes > 0)) return;

    const run = () => void this.syncPending();
    // Una pasada poco después de arrancar: el servidor pudo estar dormido
    this.timers = [
      setTimeout(run, 30_000),
      setInterval(run, minutes * MINUTE),
    ];
    this.timers.forEach((timer) => timer.unref());
  }

  onModuleDestroy() {
    this.timers.forEach((timer) => clearTimeout(timer));
  }

  async syncPending(now = new Date()): Promise<number> {
    // Sin credenciales la emisión es simulada: no hay nada que consultar
    if (this.running || !this.nubefactService.isConfigured()) return 0;
    this.running = true;
    const ago = (ms: number) => new Date(now.getTime() - ms);
    let checked = 0;
    try {
      const due = await this.prisma.invoice.findMany({
        where: {
          status: 'PENDING_TRANSMISSION',
          type: { in: ['BOLETA', 'FACTURA'] },
          issuedAt: { lt: ago(MIN_AGE) },
          OR: [
            { lastCheckedAt: null },
            {
              syncAttempts: { lt: FAST_ATTEMPTS },
              lastCheckedAt: { lt: ago(FAST_RETRY) },
            },
            { lastCheckedAt: { lt: ago(SLOW_RETRY) } },
          ],
        },
        // Los menos revisados primero, para que ninguno se quede sin turno
        orderBy: { lastCheckedAt: { sort: 'asc', nulls: 'first' } },
        take: BATCH_SIZE,
        select: { saleId: true, fullCode: true },
      });

      // De uno en uno: sin ráfagas hacia NubeFact ni carga extra en la base
      for (const invoice of due) {
        try {
          await this.salesService.syncInvoice(invoice.saleId);
          checked++;
        } catch (error) {
          this.logger.error(`No se pudo revisar ${invoice.fullCode}: ${error}`);
        }
      }
    } catch (error) {
      this.logger.error(`Falló la revisión de pendientes: ${error}`);
    } finally {
      this.running = false;
    }
    return checked;
  }
}
