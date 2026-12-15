// backend/src/modules/prospects/infrastructure/controllers/prospects.controller.ts
import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
  ParseUUIDPipe,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../../auth/infrastructure/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../../auth/infrastructure/guards/roles.guard.js';
import { Roles } from '../../../auth/infrastructure/decorators/roles.decorator.js';
import { Role } from '@prisma/client';
import { PageQueryDto } from '../../../../core/pagination/page-query.dto.js';
import { ProspectsService } from '../../application/services/prospects.service.js';
import {
  CreateProspectDto,
  UpdateProspectDto,
  ConvertProspectDto,
} from '../../application/dtos/prospect.dto.js';

interface AuthenticatedRequest {
  user?: {
    id?: string;
    userId?: string;
    sub?: string;
    role: Role;
  };
}

@Controller('prospects')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ProspectsController {
  constructor(private readonly prospectsService: ProspectsService) {}

  private extractUserId(req: AuthenticatedRequest): string {
    const uid = req.user?.userId ?? req.user?.id ?? req.user?.sub;
    if (!uid) {
      throw new UnauthorizedException(
        'No se pudo identificar al usuario autenticado.',
      );
    }
    return uid;
  }

  @Get()
  @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER)
  findAll(@Query('query') query?: string) {
    return this.prospectsService.findAll(query);
  }

  @Get('page')
  @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER)
  findPage(@Query() query: PageQueryDto) {
    return this.prospectsService.findPage(query);
  }

  @Post()
  @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER)
  create(@Body() dto: CreateProspectDto, @Req() req: AuthenticatedRequest) {
    return this.prospectsService.create(dto, this.extractUserId(req));
  }

  @Patch(':id')
  @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProspectDto,
  ) {
    return this.prospectsService.update(id, dto);
  }

  @Post(':id/convert')
  @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER)
  convert(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConvertProspectDto,
  ) {
    return this.prospectsService.convertToCustomer(id, dto);
  }

  @Delete(':id')
  @Roles(Role.ADMIN, Role.MANAGER)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.prospectsService.remove(id);
  }
}
