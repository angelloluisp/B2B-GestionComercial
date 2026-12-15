import { Body, Controller, HttpCode, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../../../auth/infrastructure/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../../auth/infrastructure/guards/roles.guard.js';
import { Roles } from '../../../auth/infrastructure/decorators/roles.decorator.js';
import { BulkImportService } from '../../application/services/bulk-import.service.js';
import { BulkImportDto } from '../../application/dtos/bulk-import.dto.js';

/** Carga masiva temporal de productos. Solo funciona con FEATURE_BULK_PRODUCT_IMPORT=true */
@Controller('products/bulk-import')
@UseGuards(JwtAuthGuard, RolesGuard)
export class BulkImportController {
  constructor(private readonly service: BulkImportService) {}

  // Un archivo grande se envía en muchos lotes: se permite más que el límite general
  @Throttle({ default: { limit: 600, ttl: 60000 } })
  @Post()
  @HttpCode(HttpStatus.OK)
  @Roles(Role.ADMIN, Role.MANAGER)
  run(@Body() dto: BulkImportDto, @Req() req: { user?: { userId?: string; id?: string; sub?: string } }) {
    return this.service.import(dto, req.user?.userId ?? req.user?.id ?? req.user?.sub);
  }
}
