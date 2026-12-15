// backend/src/modules/products/application/services/product.service.ts
import {
  Injectable,
  Inject,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import {
  PRODUCT_REPOSITORY_TOKEN,
  type IProductRepository,
} from '../../domain/repositories/product.repository.interface.js';
import type { ProductEntity } from '../../domain/entities/product.entity.js';
import type { CreateProductDto } from '../dtos/create-product.dto.js';
import type { UpdateProductDto } from '../dtos/update-product.dto.js';
import type { SetSupplierStockDto } from '../dtos/set-supplier-stock.dto.js';
import type { SearchProductDto } from '../dtos/search-product.dto.js';
import type { CatalogQueryDto } from '../dtos/catalog-query.dto.js';

@Injectable()
export class ProductService {
  constructor(
    @Inject(PRODUCT_REPOSITORY_TOKEN)
    private readonly productRepository: IProductRepository,
  ) {}

  async findById(id: string): Promise<ProductEntity> {
    const product = await this.productRepository.findById(id);
    if (!product) {
      throw new NotFoundException(`Producto con ID ${id} no encontrado`);
    }
    return product;
  }

  async findByInternalCode(internalCode: string): Promise<ProductEntity> {
    const product =
      await this.productRepository.findByInternalCode(internalCode);
    if (!product) {
      throw new NotFoundException(
        `Producto con código interno ${internalCode} no encontrado`,
      );
    }
    return product;
  }

  async search(
    filters: SearchProductDto,
    limit = 20,
  ): Promise<ProductEntity[]> {
    const queryClean = filters.query?.trim() || undefined;

    return this.productRepository.search({
      query: queryClean,
      category: filters.category?.trim() || undefined,
      brand: filters.brand?.trim() || undefined,
      inStock: filters.inStock,
      limit,
    });
  }

  findCatalogPage(filters: CatalogQueryDto) {
    return this.productRepository.findCatalogPage({
      query: filters.query?.trim() || undefined,
      category: filters.category || undefined,
      page: filters.page ?? 1,
      pageSize: filters.pageSize ?? 50,
    });
  }

  async create(dto: CreateProductDto, userId?: string): Promise<ProductEntity> {
    this.assertValidTiers(dto.priceTiers);
    const existing = await this.productRepository.findByInternalCode(
      dto.internalCode,
    );
    if (existing) {
      throw new ConflictException(
        `Ya existe un repuesto con el código interno ${dto.internalCode}`,
      );
    }

    if (dto.barcode) {
      const existingBarcode = await this.productRepository.findByBarcode(
        dto.barcode,
      );
      if (existingBarcode) {
        throw new ConflictException(
          `Ya existe un repuesto con el código de barras ${dto.barcode}`,
        );
      }
    }

    return this.productRepository.create({
      internalCode: dto.internalCode,
      barcode: dto.barcode ?? null,
      isTaxable: dto.isTaxable ?? true,
      name: dto.name,
      category: dto.category,
      brand: dto.brand,
      imageUrl: dto.imageUrl ?? null,
      minStock: dto.minStock ?? 5,
      isActive: dto.isActive ?? true,
      priceTiers: dto.priceTiers,
      stocks: dto.stocks ?? [],
      audit: { userId, source: 'INITIAL' },
    });
  }

  /** Los precios van de mayor a menor (Precio 1 ≥ Precio 2 ≥ Precio 3) y no se repite un nivel */
  private assertValidTiers(tiers: { tier: number; price: number }[], current: { tier: number; price: unknown }[] = []) {
    if (new Set(tiers.map((t) => t.tier)).size !== tiers.length) {
      throw new BadRequestException('Un nivel de precio está repetido.');
    }
    const merged = new Map<number, number>(current.map((t) => [t.tier, Number(t.price)]));
    for (const t of tiers) merged.set(t.tier, t.price);
    const p1 = merged.get(1), p2 = merged.get(2), p3 = merged.get(3);
    const pairs: [number | undefined, number | undefined][] = [[p1, p2], [p2, p3], [p1, p3]];
    if (pairs.some(([hi, lo]) => hi !== undefined && lo !== undefined && lo > hi + 0.005)) {
      throw new BadRequestException('Los precios deben ir de mayor a menor: Precio 1 ≥ Precio 2 ≥ Precio 3.');
    }
  }

  async update(id: string, dto: UpdateProductDto, userId?: string): Promise<ProductEntity> {
    const existing = await this.findById(id);
    if (dto.priceTiers) this.assertValidTiers(dto.priceTiers, existing.priceTiers ?? []);

    if (dto.internalCode) {
      const duplicate = await this.productRepository.findByInternalCode(
        dto.internalCode,
      );
      if (duplicate && duplicate.id !== id) {
        throw new ConflictException(
          `El código ${dto.internalCode} ya está asignado a otro repuesto`,
        );
      }
    }

    if (dto.barcode) {
      const duplicateBarcode = await this.productRepository.findByBarcode(
        dto.barcode,
      );
      if (duplicateBarcode && duplicateBarcode.id !== id) {
        throw new ConflictException(
          `El código de barras ${dto.barcode} ya está asignado a otro repuesto`,
        );
      }
    }

    return this.productRepository.update(id, {
      ...(dto.internalCode !== undefined && { internalCode: dto.internalCode }),
      ...(dto.barcode !== undefined && { barcode: dto.barcode || null }),
      ...(dto.isTaxable !== undefined && { isTaxable: dto.isTaxable }),
      ...(dto.name !== undefined && { name: dto.name }),
      ...(dto.category !== undefined && { category: dto.category }),
      ...(dto.brand !== undefined && { brand: dto.brand }),
      ...(dto.imageUrl !== undefined && { imageUrl: dto.imageUrl }),
      ...(dto.minStock !== undefined && { minStock: dto.minStock }),
      ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      ...(dto.priceTiers !== undefined && { priceTiers: dto.priceTiers }),
      audit: { userId, source: 'MANUAL' },
    });
  }

  async setSupplierStock(
    id: string,
    dto: SetSupplierStockDto,
    userId?: string,
  ): Promise<ProductEntity> {
    await this.findById(id);
    return this.productRepository.upsertSupplierStock(
      id,
      {
        supplierId: dto.supplierId,
        supplierSku: dto.supplierSku ?? null,
        stock: dto.stock,
        costPrice: dto.costPrice,
      },
      { userId, source: 'MANUAL' },
    );
  }

  async findByBarcode(barcode: string): Promise<ProductEntity> {
    const product = await this.productRepository.findByBarcode(barcode);
    if (!product) {
      throw new NotFoundException(
        `Producto con código de barras ${barcode} no encontrado`,
      );
    }
    return product;
  }
}
