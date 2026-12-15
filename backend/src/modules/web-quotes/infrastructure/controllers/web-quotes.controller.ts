import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../../../auth/infrastructure/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../../auth/infrastructure/guards/roles.guard.js';
import { Roles } from '../../../auth/infrastructure/decorators/roles.decorator.js';
import { WebQuotesService } from '../../application/services/web-quotes.service.js';
import {
  CreateWebQuoteDto,
  QueryWebQuotesDto,
  UpdateWebQuoteStatusDto,
} from '../../application/dtos/web-quote.dto.js';

/** Endpoints públicos de la landing: sin JWT, con límite de peticiones */
@Controller('public')
export class PublicLandingController {
  constructor(private readonly service: WebQuotesService) {}

  @Get('catalog/featured')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  featured() {
    return this.service.featuredProducts();
  }

  @Post('web-quotes')
  @HttpCode(201)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  create(@Body() dto: CreateWebQuoteDto) {
    return this.service.create(dto);
  }
}

/** Gestión interna de las cotizaciones recibidas por la web */
@Controller('web-quotes')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN, Role.MANAGER, Role.SELLER)
export class WebQuotesController {
  constructor(private readonly service: WebQuotesService) {}

  @Get()
  findAll(@Query() query: QueryWebQuotesDto) {
    return this.service.findAll(query);
  }

  @Get('unread-count')
  unreadCount() {
    return this.service.unreadCount();
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.findOne(id);
  }

  @Patch(':id/status')
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateWebQuoteStatusDto,
  ) {
    return this.service.updateStatus(id, dto.status);
  }
}
