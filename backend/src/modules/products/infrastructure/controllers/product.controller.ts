// backend/src/modules/products/infrastructure/controllers/product.controller.ts
import {
    Controller,
    Get,
    Post,
    Patch,
    Put,
    Param,
    Query,
    Body,
    Req,
    UseGuards,
    ParseUUIDPipe,
    HttpCode,
    HttpStatus,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../../auth/infrastructure/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../../auth/infrastructure/guards/roles.guard.js';
import { Roles } from '../../../auth/infrastructure/decorators/roles.decorator.js';
import { Role } from '@prisma/client';
import { ProductService } from '../../application/services/products.service.js';
import { CreateProductDto } from '../../application/dtos/create-product.dto.js';
import { UpdateProductDto } from '../../application/dtos/update-product.dto.js';
import { SetSupplierStockDto } from '../../application/dtos/set-supplier-stock.dto.js';
import { SearchProductDto } from '../../application/dtos/search-product.dto.js';
import { CatalogQueryDto } from '../../application/dtos/catalog-query.dto.js';

/** Id del usuario autenticado, para el historial de cambios */
const uid = (req: { user?: { userId?: string; id?: string; sub?: string } }) =>
    req.user?.userId ?? req.user?.id ?? req.user?.sub;

@Controller('products')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ProductController {
    constructor(private readonly productService: ProductService) { }

    @Get('search')
    @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER, Role.WAREHOUSE)
    async search(
        @Query() filters: SearchProductDto,
        @Query('limit') limit?: string,
    ) {
        const parsedLimit = limit ? parseInt(limit, 10) : 20;
        return this.productService.search(filters, parsedLimit);
    }

    @Get('catalog')
    @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER, Role.WAREHOUSE)
    async catalog(@Query() filters: CatalogQueryDto) {
        return this.productService.findCatalogPage(filters);
    }

    @Get('by-code/:code')
    @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER, Role.WAREHOUSE)
    async findByInternalCode(@Param('code') code: string) {
        return this.productService.findByInternalCode(code);
    }

    @Get(':id')
    @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER, Role.WAREHOUSE)
    async findById(@Param('id', new ParseUUIDPipe()) id: string) {
        return this.productService.findById(id);
    }

    @Post()
    @HttpCode(HttpStatus.CREATED)
    @Roles(Role.ADMIN, Role.MANAGER)
    async create(@Body() dto: CreateProductDto, @Req() req: { user?: { userId?: string; id?: string; sub?: string } }) {
        return this.productService.create(dto, uid(req));
    }

    @Patch(':id')
    @Roles(Role.ADMIN, Role.MANAGER)
    async update(
        @Param('id', new ParseUUIDPipe()) id: string,
        @Body() dto: UpdateProductDto,
        @Req() req: { user?: { userId?: string; id?: string; sub?: string } },
    ) {
        return this.productService.update(id, dto, uid(req));
    }

    @Put(':id/stock')
    @Roles(Role.ADMIN, Role.MANAGER, Role.WAREHOUSE)
    async setSupplierStock(
        @Param('id', new ParseUUIDPipe()) id: string,
        @Body() dto: SetSupplierStockDto,
        @Req() req: { user?: { userId?: string; id?: string; sub?: string } },
    ) {
        return this.productService.setSupplierStock(id, dto, uid(req));
    }

    @Get('by-barcode/:barcode')
    @Roles(Role.ADMIN, Role.MANAGER, Role.SELLER, Role.WAREHOUSE)
    async findByBarcode(@Param('barcode') barcode: string) {
        return this.productService.findByBarcode(barcode);
    }
}