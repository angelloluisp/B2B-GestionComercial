// backend/src/modules/products/domain/repositories/product.repository.interface.ts
import type { ProductEntity } from '../entities/product.entity.js';

export interface PriceTierInput {
  tier: number;
  price: number;
}

import type { AuditContext } from '../../../../core/history/change-recorder.js';

export interface SupplierStockInput {
  supplierId: string;
  supplierSku?: string | null;
  stock: number;
  costPrice: number;
}

export interface CreateProductData {
  audit?: AuditContext;
  internalCode: string;
  barcode?: string | null;
  isTaxable?: boolean;
  name: string;
  category: string;
  brand: string;
  imageUrl?: string | null;
  minStock?: number;
  isActive?: boolean;
  priceTiers: PriceTierInput[];
  stocks?: SupplierStockInput[];
}

export interface UpdateProductData {
  audit?: AuditContext;
  internalCode?: string;
  barcode?: string | null;
  isTaxable?: boolean;
  name?: string;
  category?: string;
  brand?: string;
  imageUrl?: string | null;
  minStock?: number;
  isActive?: boolean;
  priceTiers?: PriceTierInput[];
}
export interface ProductSearchParams {
  query?: string;
  category?: string;
  brand?: string;
  inStock?: boolean;
  limit?: number;
}

export interface CatalogPageParams {
  query?: string;
  category?: string;
  page: number;
  pageSize: number;
}

export interface CatalogPage {
  items: ProductEntity[];
  total: number; // coincidencias con el filtro actual
  page: number;
  pageSize: number;
  // Totales de todo el catálogo activo, no solo de la página
  summary: {
    totalProducts: number;
    totalUnits: number;
    lowStockCount: number;
    categories: { name: string; count: number }[];
  };
}

export interface IProductRepository {
  findCatalogPage(params: CatalogPageParams): Promise<CatalogPage>;
  findById(id: string): Promise<ProductEntity | null>;
  findByInternalCode(internalCode: string): Promise<ProductEntity | null>;
  findByBarcode(barcode: string): Promise<ProductEntity | null>; // <--- AGREGAR ESTA LÍNEA
  search(params: ProductSearchParams): Promise<ProductEntity[]>;
  create(data: CreateProductData): Promise<ProductEntity>;
  update(id: string, data: UpdateProductData): Promise<ProductEntity>;
  upsertSupplierStock(
    productId: string,
    stockData: SupplierStockInput,
    audit?: AuditContext,
  ): Promise<ProductEntity>;
}

export const PRODUCT_REPOSITORY_TOKEN = Symbol('IProductRepository');
