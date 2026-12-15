// backend/src/modules/products/infrastructure/repositories/prisma-product.repository.ts
import {
  recordCostChange,
  recordStockChange,
  recordTierChange,
  type AuditContext,
} from '../../../../core/history/change-recorder.js';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service.js';
import type {
  IProductRepository,
  CreateProductData,
  UpdateProductData,
  ProductSearchParams,
  CatalogPageParams,
  CatalogPage,
  SupplierStockInput,
} from '../../domain/repositories/product.repository.interface.js';
import {
  ProductEntity,
  type ProductQuantityTierView,
} from '../../domain/entities/product.entity.js';
import { PriceTierEntity } from '../../domain/entities/price-tier.entity.js';
import { SupplierStockEntity } from '../../domain/entities/supplier-stock.entity.js';
import { Prisma } from '@prisma/client';

const PRODUCT_INCLUDE = {
  priceTiers: { orderBy: { tier: 'asc' } },
  quantityTiers: {
    where: { isActive: true },
    orderBy: { minQuantity: 'asc' },
  },
  stocks: {
    include: { supplier: { select: { name: true } } },
  },
} satisfies Prisma.ProductInclude;

type ProductWithRelations = Prisma.ProductGetPayload<{
  include: typeof PRODUCT_INCLUDE;
}>;

@Injectable()
export class PrismaProductRepository implements IProductRepository {
  constructor(private readonly prisma: PrismaService) {}

  private mapToEntity(raw: ProductWithRelations): ProductEntity {
    const priceTiers = (raw.priceTiers || []).map(
      (tier) =>
        new PriceTierEntity({
          id: tier.id,
          productId: tier.productId,
          tier: tier.tier,
          price: tier.price,
          createdAt: tier.createdAt,
        }),
    );

    const quantityTiers: ProductQuantityTierView[] = (
      raw.quantityTiers || []
    ).map((qt) => ({
      id: qt.id,
      minQuantity: qt.minQuantity,
      maxQuantity: qt.maxQuantity,
      tierPrice: Number(qt.tierPrice),
      isActive: qt.isActive,
    }));

    const stocks = (raw.stocks || []).map(
      (stock) =>
        new SupplierStockEntity({
          id: stock.id,
          productId: stock.productId,
          supplierId: stock.supplierId,
          supplierName: stock.supplier?.name,
          supplierSku: stock.supplierSku,
          stock: stock.stock,
          costPrice: stock.costPrice,
          updatedAt: stock.updatedAt,
        }),
    );

    const totalStock = stocks.reduce(
      (acc: number, curr: SupplierStockEntity) => acc + curr.stock,
      0,
    );

    return new ProductEntity({
      id: raw.id,
      internalCode: raw.internalCode,
      barcode: raw.barcode ?? null, // <--- Mapear barcode
      name: raw.name,
      category: raw.category,
      brand: raw.brand,
      imageUrl: raw.imageUrl,
      minStock: raw.minStock,
      isActive: raw.isActive,
      isTaxable: raw.isTaxable ?? true, // <--- Mapear isTaxable
      totalStock,
      priceTiers,
      quantityTiers,
      stocks,
      createdAt: raw.createdAt,
      updatedAt: raw.updatedAt,
    });
  }

  async findById(id: string): Promise<ProductEntity | null> {
    const record = await this.prisma.product.findUnique({
      where: { id },
      include: PRODUCT_INCLUDE,
    });
    return record ? this.mapToEntity(record) : null;
  }

  async findByInternalCode(
    internalCode: string,
  ): Promise<ProductEntity | null> {
    const record = await this.prisma.product.findUnique({
      where: { internalCode },
      include: PRODUCT_INCLUDE,
    });
    return record ? this.mapToEntity(record) : null;
  }

  async search(params: ProductSearchParams): Promise<ProductEntity[]> {
    const where: Prisma.ProductWhereInput = {
      isActive: true,
    };

    if (params.category) {
      where.category = { equals: params.category, mode: 'insensitive' };
    }

    if (params.brand) {
      where.brand = { equals: params.brand, mode: 'insensitive' };
    }

    if (params.query) {
      where.OR = [
        { internalCode: { contains: params.query, mode: 'insensitive' } },
        { barcode: { contains: params.query, mode: 'insensitive' } }, // <--- Búsqueda por escáner de barras
        { name: { contains: params.query, mode: 'insensitive' } },
        { brand: { contains: params.query, mode: 'insensitive' } },
      ];
    }

    if (params.inStock === true) {
      where.stocks = {
        some: {
          stock: { gt: 0 },
        },
      };
    }

    const records = await this.prisma.product.findMany({
      where,
      take: params.limit ?? 20,
      include: PRODUCT_INCLUDE,
      orderBy: { name: 'asc' },
    });

    return records.map((r) => this.mapToEntity(r));
  }

  async findCatalogPage(params: CatalogPageParams): Promise<CatalogPage> {
    const where: Prisma.ProductWhereInput = { isActive: true };
    if (params.category) where.category = params.category;
    if (params.query) {
      const match = { contains: params.query, mode: 'insensitive' as const };
      where.OR = [
        { internalCode: match },
        { barcode: match },
        { name: match },
        { brand: match },
      ];
    }

    const [records, total, categories, units, lowStock] = await Promise.all([
      this.prisma.product.findMany({
        where,
        include: PRODUCT_INCLUDE,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
      }),
      this.prisma.product.count({ where }),
      this.prisma.product.groupBy({
        by: ['category'],
        where: { isActive: true },
        _count: { _all: true },
        orderBy: { category: 'asc' },
      }),
      this.prisma.supplierProductStock.aggregate({
        where: { product: { isActive: true } },
        _sum: { stock: true },
      }),
      // Compara la suma de stock por proveedor con el mínimo de cada producto
      this.prisma.$queryRaw<{ count: number }[]>`
        SELECT COUNT(*)::int AS count FROM (
          SELECT p.id FROM "Product" p
          LEFT JOIN "SupplierProductStock" s ON s."productId" = p.id
          WHERE p."isActive"
          GROUP BY p.id
          HAVING COALESCE(SUM(s.stock), 0) <= p."minStock"
        ) AS low`,
    ]);

    return {
      items: records.map((record) => this.mapToEntity(record)),
      total,
      page: params.page,
      pageSize: params.pageSize,
      summary: {
        totalProducts: categories.reduce((acc, c) => acc + c._count._all, 0),
        totalUnits: units._sum.stock ?? 0,
        lowStockCount: lowStock[0]?.count ?? 0,
        categories: categories.map((c) => ({
          name: c.category,
          count: c._count._all,
        })),
      },
    };
  }

  async create(data: CreateProductData): Promise<ProductEntity> {
    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const created = await tx.product.create({
        data: {
          internalCode: data.internalCode,
          barcode: data.barcode ?? null,
          isTaxable: data.isTaxable ?? true,
          name: data.name,
          category: data.category,
          brand: data.brand,
          imageUrl: data.imageUrl ?? null,
          minStock: data.minStock ?? 5,
          isActive: data.isActive ?? true,
          priceTiers: {
            create: data.priceTiers.map((pt) => ({
              tier: pt.tier,
              price: new Prisma.Decimal(pt.price),
            })),
          },
          ...(data.stocks &&
            data.stocks.length > 0 && {
              stocks: {
                create: data.stocks.map((st) => ({
                  supplierId: st.supplierId,
                  supplierSku: st.supplierSku ?? null,
                  stock: st.stock,
                  costPrice: new Prisma.Decimal(st.costPrice),
                })),
              },
            }),
        },
        include: PRODUCT_INCLUDE,
      });

      for (const pt of data.priceTiers) {
        await recordTierChange(tx, created.id, pt.tier, null, pt.price, data.audit);
      }
      for (const st of data.stocks ?? []) {
        await recordCostChange(tx, created.id, st.supplierId, null, st.costPrice, data.audit);
        await recordStockChange(tx, created.id, st.supplierId, null, st.stock, data.audit);
      }

      return this.mapToEntity(created);
    });
  }

  async update(id: string, data: UpdateProductData): Promise<ProductEntity> {
    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      if (data.priceTiers && data.priceTiers.length > 0) {
        const current = await tx.priceTier.findMany({ where: { productId: id } });
        for (const tierData of data.priceTiers) {
          const before = current.find((t) => t.tier === tierData.tier);
          await recordTierChange(
            tx, id, tierData.tier, before ? Number(before.price) : null, tierData.price, data.audit,
          );
          await tx.priceTier.upsert({
            where: {
              productId_tier: {
                productId: id,
                tier: tierData.tier,
              },
            },
            create: {
              productId: id,
              tier: tierData.tier,
              price: new Prisma.Decimal(tierData.price),
            },
            update: {
              price: new Prisma.Decimal(tierData.price),
            },
          });
        }
      }

      const updated = await tx.product.update({
        where: { id },
        data: {
          ...(data.internalCode !== undefined && {
            internalCode: data.internalCode,
          }),
          ...(data.barcode !== undefined && {
            barcode: data.barcode,
          }),
          ...(data.isTaxable !== undefined && {
            isTaxable: data.isTaxable,
          }),
          ...(data.name !== undefined && { name: data.name }),
          ...(data.category !== undefined && { category: data.category }),
          ...(data.brand !== undefined && { brand: data.brand }),
          ...(data.minStock !== undefined && { minStock: data.minStock }),
          ...(data.isActive !== undefined && { isActive: data.isActive }),
          ...(data.imageUrl !== undefined && { imageUrl: data.imageUrl }),
        },
        include: PRODUCT_INCLUDE,
      });

      return this.mapToEntity(updated);
    });
  }

  async upsertSupplierStock(
    productId: string,
    stockData: SupplierStockInput,
    audit?: AuditContext,
  ): Promise<ProductEntity> {
    await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const before = await tx.supplierProductStock.findUnique({
        where: { productId_supplierId: { productId, supplierId: stockData.supplierId } },
      });
      await recordCostChange(
        tx, productId, stockData.supplierId, before ? Number(before.costPrice) : null, stockData.costPrice, audit,
      );
      await recordStockChange(
        tx, productId, stockData.supplierId, before ? before.stock : null, stockData.stock, audit,
      );
      await tx.supplierProductStock.upsert({
        where: {
          productId_supplierId: {
            productId,
            supplierId: stockData.supplierId,
          },
        },
        create: {
          productId,
          supplierId: stockData.supplierId,
          supplierSku: stockData.supplierSku,
          stock: stockData.stock,
          costPrice: new Prisma.Decimal(stockData.costPrice),
        },
        update: {
          supplierSku: stockData.supplierSku,
          stock: stockData.stock,
          costPrice: new Prisma.Decimal(stockData.costPrice),
        },
      });
    });

    const refreshed = await this.findById(productId);
    return refreshed!;
  }

  async findByBarcode(barcode: string): Promise<ProductEntity | null> {
    const record = await this.prisma.product.findUnique({
      where: { barcode },
      include: PRODUCT_INCLUDE,
    });
    return record ? this.mapToEntity(record) : null;
  }
}
