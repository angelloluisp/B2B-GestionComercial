import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
  ParseUUIDPipe,
  UnauthorizedException,
} from '@nestjs/common';
import { SalesService } from '../../application/services/sales.service.js';
import { SaleReturnsService } from '../../application/services/sale-returns.service.js';
import { CreateSaleDto } from '../../application/dtos/create-sale.dto.js';
import { CreateSaleReturnDto } from '../../application/dtos/create-sale-return.dto.js';
import { JwtAuthGuard } from '../../../auth/infrastructure/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../../auth/infrastructure/guards/roles.guard.js';
import { Roles } from '../../../auth/infrastructure/decorators/roles.decorator.js';
import { Role } from '@prisma/client';

interface AuthenticatedRequest {
  user?: {
    id?: string;
    userId?: string;
    sub?: string;
    role: Role;
  };
}

@Controller('sales')
@UseGuards(JwtAuthGuard, RolesGuard)
export class SalesController {
  constructor(
    private readonly salesService: SalesService,
    private readonly saleReturnsService: SaleReturnsService,
  ) {}

  private extractUserId(req: AuthenticatedRequest): string {
    const uid = req.user?.userId ?? req.user?.id ?? req.user?.sub;
    if (!uid) {
      throw new UnauthorizedException(
        'No se pudo identificar al usuario autenticado.',
      );
    }
    return uid;
  }

  @Post()
  @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER)
  create(@Body() dto: CreateSaleDto, @Req() req: AuthenticatedRequest) {
    return this.salesService.createSale(dto, this.extractUserId(req));
  }

  @Get()
  @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER)
  findAll() {
    return this.salesService.getAllSales();
  }

  @Get('returns/history')
  @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER, Role.WAREHOUSE)
  findAllReturns() {
    return this.saleReturnsService.findAll();
  }

  @Get('vouchers/active')
  @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER)
  findActiveVouchers(@Query('customerId') customerId?: string) {
    return this.saleReturnsService.findActiveVouchers(customerId);
  }

  @Post('vouchers/:code/redeem')
  @Roles(Role.ADMIN, Role.MANAGER)
  redeemVoucher(@Param('code') code: string, @Body('saleId') saleId?: string) {
    return this.saleReturnsService.redeemVoucher(code, saleId);
  }

  @Post(':id/returns')
  @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER)
  createReturn(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateSaleReturnDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.saleReturnsService.createReturn(
      id,
      dto,
      this.extractUserId(req),
    );
  }

  @Get(':id')
  @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER, Role.WAREHOUSE)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.salesService.getSaleById(id);
  }

  @Post(':id/invoice/retry')
  @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER)
  retryInvoice(@Param('id', ParseUUIDPipe) id: string) {
    return this.salesService.retryInvoice(id);
  }

  @Post(':id/cancel')
  @Roles(Role.ADMIN, Role.MANAGER)
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('reason') reason: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.salesService.cancelSale(
      id,
      this.extractUserId(req),
      reason || 'Anulación por mostrador',
    );
  }
}
