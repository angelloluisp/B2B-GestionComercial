import {
  ArgumentsHost,
  Catch,
  ConflictException,
  ExceptionFilter,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { BaseExceptionFilter, HttpAdapterHost } from '@nestjs/core';
import { Prisma } from '@prisma/client';

/** Errores conocidos de la base como respuestas claras, no como error 500 */
@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter implements ExceptionFilter {
  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(error: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const messages: Record<string, HttpException> = {
      P2002: new ConflictException('Ya existe un registro con esos datos.'),
      P2003: new ConflictException(
        'No se puede completar: el registro está relacionado con otros.',
      ),
      P2025: new NotFoundException('El registro no existe.'),
    };
    new BaseExceptionFilter(this.adapterHost.httpAdapter).catch(
      messages[error.code] ?? error,
      host,
    );
  }
}
