// backend/src/modules/proformas/infrastructure/controllers/proforma.controller.ts
import { IsEnum, IsIn, IsOptional } from 'class-validator';
import { PageQueryDto } from '../../../../core/pagination/page-query.dto.js';

class ProformaPageQueryDto extends PageQueryDto {
    @IsOptional() @IsEnum(ProformaStatus)
    status?: ProformaStatus;

    @IsOptional() @IsIn(['true', 'false'])
    tier3?: string;
}
import { Controller, Post, Body, Get, Query, Param, Patch, UseGuards, ParseUUIDPipe, ParseEnumPipe, NotFoundException, Req, Res } from '@nestjs/common';
import { ProformaService } from '../../application/services/proformas.service.js';
import { CreateProformaDto } from '../../application/dtos/create-proforma.dto.js';
import { RejectProformaDto } from '../../application/dtos/reject-proforma.dto.js';
import { JwtAuthGuard } from '../../../auth/infrastructure/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../../auth/infrastructure/guards/roles.guard.js';
import { Roles } from '../../../auth/infrastructure/decorators/roles.decorator.js';
import { Role, ProformaStatus } from '@prisma/client';
import type { ProformaWithDetails } from '../../domain/repositories/proforma.repository.interface.js';
import type { Response } from 'express';

interface AuthenticatedUser {
    id?: string;
    sub?: string;
    email: string;
    role: Role;
}

interface RequestWithUser {
    user: AuthenticatedUser;
}

@Controller('proformas')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ProformaController {
    constructor(private readonly proformaService: ProformaService) { }

    private extractUserId(user: AuthenticatedUser): string {
        return (user.id ?? user.sub) as string;
    }

    @Post()
    @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER)
    async create(
        @Req() req: RequestWithUser,
        @Body() dto: CreateProformaDto,
    ): Promise<ProformaWithDetails> {
        return this.proformaService.create(this.extractUserId(req.user), dto);
    }

    /** El vendedor solo accede a sus proformas */
    private ownerScope(user: AuthenticatedUser): string | undefined {
        return user.role === Role.SELLER ? this.extractUserId(user) : undefined;
    }

    private async assertCanAccess(id: string, user: AuthenticatedUser) {
        const owner = this.ownerScope(user);
        if (!owner) return;
        const proforma = await this.proformaService.findById(id);
        if (proforma.sellerId !== owner) throw new NotFoundException('Proforma no encontrada');
    }

    @Get()
    @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER, Role.WAREHOUSE)
    async findAll(
        @Req() req: RequestWithUser,
        @Query('customerId', new ParseUUIDPipe({ optional: true })) customerId?: string,
        @Query('sellerId', new ParseUUIDPipe({ optional: true })) sellerId?: string,
        @Query('status', new ParseEnumPipe(ProformaStatus, { optional: true })) status?: ProformaStatus,
    ): Promise<ProformaWithDetails[]> {
        return this.proformaService.findAll({
            customerId,
            sellerId: this.ownerScope(req.user) ?? sellerId,
            status,
        });
    }

    /** Página de proformas con búsqueda y filtros en el servidor. Va antes de ':id' */
    @Get('page')
    @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER, Role.WAREHOUSE)
    findPage(
        @Req() req: RequestWithUser,
        @Query() query: ProformaPageQueryDto,
    ) {
        return this.proformaService.findPage({ ...query, tier3: query.tier3 === 'true' }, this.ownerScope(req.user));
    }

    @Get('summary')
    @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER, Role.WAREHOUSE)
    summary(@Req() req: RequestWithUser) {
        return this.proformaService.summary(this.ownerScope(req.user));
    }

    @Get(':id')
    @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER, Role.WAREHOUSE)
    async findById(
        @Req() req: RequestWithUser,
        @Param('id', new ParseUUIDPipe()) id: string,
    ): Promise<ProformaWithDetails> {
        await this.assertCanAccess(id, req.user);
        return this.proformaService.findById(id);
    }

    @Patch(':id/approve')
    @Roles(Role.ADMIN, Role.MANAGER)
    async approve(
        @Req() req: RequestWithUser,
        @Param('id', new ParseUUIDPipe()) id: string,
    ): Promise<ProformaWithDetails> {
        return this.proformaService.approve(id, this.extractUserId(req.user));
    }

    @Patch(':id/reject')
    @Roles(Role.ADMIN, Role.MANAGER)
    async reject(
        @Req() req: RequestWithUser,
        @Param('id', new ParseUUIDPipe()) id: string,
        @Body() dto: RejectProformaDto,
    ): Promise<ProformaWithDetails> {
        return this.proformaService.reject(id, this.extractUserId(req.user), dto.reason);
    }

    @Get(':id/pdf')
    @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER, Role.WAREHOUSE)
    async downloadPdf(
        @Req() req: RequestWithUser,
        @Param('id', new ParseUUIDPipe()) id: string,
        @Res() res: Response,
    ): Promise<void> {
        await this.assertCanAccess(id, req.user);
        const { buffer, fileName } = await this.proformaService.generatePdf(id);

        res.set({
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename="${fileName}"`,
            'Content-Length': buffer.length,
        });

        res.end(buffer);
    }

    @Patch(':id/cancel')
    @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER)
    async cancel(
        @Req() req: RequestWithUser,
        @Param('id', new ParseUUIDPipe()) id: string,
        @Body('reason') reason?: string,
    ): Promise<ProformaWithDetails> {
        await this.assertCanAccess(id, req.user);
        return this.proformaService.cancelProforma(id, this.extractUserId(req.user), reason);
    }
}