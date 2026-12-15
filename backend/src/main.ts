import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ValidationPipe, Logger } from '@nestjs/common';
import helmet from 'helmet';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const isProduction = process.env['NODE_ENV'] === 'production';

  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Los lotes de la carga masiva superan el límite por defecto de 100 kb
  app.useBodyParser('json', { limit: '1mb' });

  app.use(helmet());

  // Detrás de un proxy (Render) el límite de peticiones debe usar la IP real
  const proxies = Number(process.env['TRUST_PROXY'] ?? (isProduction ? 1 : 0));
  app.getHttpAdapter().getInstance().set('trust proxy', proxies);
  app.enableShutdownHooks();

  // Construir lista blanca estricta de orígenes permitidos
  const rawOrigins = [
    process.env['FRONTEND_URL'],
    ...(process.env['CORS_ORIGINS']?.split(',') ?? []),
  ]
    .map((o) => o?.trim().replace(/\/$/, ''))
    .filter((o): o is string => Boolean(o));

  const allowedOrigins = new Set<string>(rawOrigins);

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      // Peticiones server-to-server o herramientas sin header Origin
      if (!origin) return callback(null, true);

      const normalizedOrigin = origin.replace(/\/$/, '');

      if (allowedOrigins.has(normalizedOrigin)) {
        return callback(null, true);
      }

      // Permitir localhost solo en desarrollo/pruebas locales
      if (
        !isProduction &&
        /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalizedOrigin)
      ) {
        return callback(null, true);
      }

      logger.warn(`Origen bloqueado por CORS: ${origin}`);
      // Sin cabeceras CORS el navegador bloquea; no es un error del servidor
      callback(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const PORT = process.env['PORT'] || 3000;
  await app.listen(PORT, '0.0.0.0');
  logger.log(
    `Servidor escuchando en: http://localhost:${PORT} (NODE_ENV=${process.env['NODE_ENV'] || 'development'})`,
  );
}
bootstrap();
