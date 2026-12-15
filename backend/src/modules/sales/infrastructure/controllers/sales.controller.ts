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
  Headers,
  BadRequestException,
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
import { isUUID } from 'class-validator';
import { PageQueryDto } from '../../../../core/pagination/page-query.dto.js';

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

  /** El vendedor solo accede a lo suyo */
  private ownerScope(req: AuthenticatedRequest): string | undefined {
    return req.user?.role === Role.SELLER ? this.extractUserId(req) : undefined;
  }

  @Post()
  @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER)
  create(
    @Body() dto: CreateSaleDto,
    @Req() req: AuthenticatedRequest,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    if (idempotencyKey && !isUUID(idempotencyKey)) {
      throw new BadRequestException('Idempotency-Key debe ser un UUID.');
    }
    return this.salesService.createSale(dto, this.extractUserId(req), {
      idempotencyKey,
      onlyOwn: Boolean(this.ownerScope(req)),
    });
  }

  @Get()
  @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER)
  findAll(@Req() req: AuthenticatedRequest) {
    return this.salesService.getAllSales(this.ownerScope(req));
  }

  /** Página de ventas (con búsqueda en el servidor). Va antes de ':id' */
  @Get('page')
  @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER)
  findPage(@Query() query: PageQueryDto, @Req() req: AuthenticatedRequest) {
    return this.salesService.getSalesPage(query, this.ownerScope(req));
  }

  @Get('summary')
  @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER)
  summary(@Req() req: AuthenticatedRequest) {
    return this.salesService.getSalesSummary(this.ownerScope(req), req.user?.role !== Role.SELLER);
  }

  @Get('returns/history')
  @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER, Role.WAREHOUSE)
  findAllReturns(@Req() req: AuthenticatedRequest) {
    return this.saleReturnsService.findAll(this.ownerScope(req));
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
  async createReturn(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateSaleReturnDto,
    @Req() req: AuthenticatedRequest,
  ) {
    await this.salesService.assertCanAccess(id, this.ownerScope(req));
    return this.saleReturnsService.createReturn(
      id,
      dto,
      this.extractUserId(req),
    );
  }

  @Get(':id')
  @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER, Role.WAREHOUSE)
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.salesService.getSaleById(id, this.ownerScope(req));
  }

  @Post(':id/invoice/retry')
  @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER)
  async retryInvoice(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    await this.salesService.assertCanAccess(id, this.ownerScope(req));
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
