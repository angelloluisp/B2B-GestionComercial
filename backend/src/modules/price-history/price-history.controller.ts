import { Controller, Get, Param, ParseUUIDPipe, Query, Req, UseGuards } from '@nestjs/common';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/infrastructure/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/infrastructure/guards/roles.guard.js';
import { Roles } from '../auth/infrastructure/decorators/roles.decorator.js';
import { PriceHistoryService, type Granularity } from './price-history.service.js';

class HistoryQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(12)
  months?: number;

  @IsOptional() @IsIn(['month', 'fortnight'])
  granularity?: Granularity;
}

/** Historial de precios y movimientos de stock. Solo con FEATURE_PRICE_HISTORY=true */
@Controller('price-history')
@UseGuards(JwtAuthGuard, RolesGuard)
export class PriceHistoryController {
  constructor(private readonly service: PriceHistoryService) {}

  // El vendedor ve únicamente precios de venta; los costos se omiten en el servicio
  @Get('products/:id')
  @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER)
  prices(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() q: HistoryQueryDto,
    @Req() req: { user: { role: string } },
  ) {
    return this.service.priceHistory(id, q.months ?? 6, q.granularity ?? 'month', req.user.role);
  }

  @Get('products/:id/stock')
  @Roles(Role.ADMIN, Role.MANAGER, Role.WAREHOUSE)
  stock(@Param('id', ParseUUIDPipe) id: string, @Query() q: HistoryQueryDto) {
    return this.service.stockHistory(id, q.months ?? 6);
  }
}
