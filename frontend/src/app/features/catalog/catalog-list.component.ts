// src/app/features/catalog/catalog-list.component.ts
import {
  Component,
  OnInit,
  HostListener,
  DestroyRef,
  inject,
  signal,
  computed,
  ChangeDetectionStrategy,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { Subscription } from 'rxjs';
import { ProductsApiService } from '../../core/api/products-api.service';
import { SuppliersApiService, type SupplierItem } from '../../core/api/suppliers-api.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { CatalogHeaderComponent } from './components/catalog-header.component';
import { CatalogKpisComponent } from './components/catalog-kpis.component';
import { CatalogFiltersComponent, type CategoryLine } from './components/catalog-filters.component';
import { CatalogTableComponent } from './components/catalog-table.component';
import { StockModalComponent, type UpdateStockEvent } from './components/stock-modal.component';
import {
  ProductFormModalComponent,
  type ProductFormData,
} from './components/product-form-modal.component';
import type { CatalogPage, Product } from '../../core/models/product.model';

const ALL_CATEGORIES = 'Todas las Líneas';

@Component({
  selector: 'app-catalog-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    CatalogHeaderComponent,
    CatalogKpisComponent,
    CatalogFiltersComponent,
    CatalogTableComponent,
    StockModalComponent,
    ProductFormModalComponent,
  ],
  template: `
    <div class="space-y-4 sm:space-y-5 font-sans">
      <app-catalog-header
        [canManage]="canManageStock()"
        (refresh)="loadProducts()"
        (create)="openCreateModal()"
      />

      <app-catalog-kpis
        [totalProducts]="summary().totalProducts"
        [totalUnits]="summary().totalUnits"
        [suppliersCount]="suppliers().length"
        [lowStockCount]="summary().lowStockCount"
      />

      <app-catalog-filters
        [categories]="categoryLines()"
        [selectedCategory]="selectedCategory()"
        [searchQuery]="searchQuery()"
        [totalFiltered]="total()"
        (categoryChange)="onCategoryChange($event)"
        (searchChange)="onSearchChange($event)"
      />

      <app-catalog-table
        [products]="products()"
        [startIndex]="(page() - 1) * pageSize"
        [isLoading]="isLoading()"
        [canManage]="canManageStock()"
        (openStock)="selectedProductForStock.set($event)"
        (openEdit)="openEditModal($event)"
      />

      @if (totalPages() > 1) {
        <nav
          class="flex items-center justify-between gap-2 text-xs font-mono text-slate-500"
          aria-label="Paginación del catálogo"
        >
          <button
            type="button"
            (click)="goToPage(page() - 1)"
            [disabled]="page() <= 1 || isLoading()"
            class="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            &larr; Anterior
          </button>
          <span>Página {{ page() }} de {{ totalPages() }}</span>
          <button
            type="button"
            (click)="goToPage(page() + 1)"
            [disabled]="page() >= totalPages() || isLoading()"
            class="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Siguiente &rarr;
          </button>
        </nav>
      }

      @if (selectedProductForStock()) {
        <app-stock-modal
          [product]="selectedProductForStock()"
          [suppliers]="suppliers()"
          [canManage]="canManageStock()"
          [isSaving]="isSavingStock()"
          (close)="selectedProductForStock.set(null)"
          (save)="handleStockUpdate($event)"
        />
      }

      @if (isProductModalOpen()) {
        <app-product-form-modal
          [product]="selectedProductForEdit()"
          [categories]="dynamicFormCategories()"
          [suppliers]="suppliers()"
          [isSaving]="isSavingProduct()"
          (close)="closeProductModal()"
          (save)="handleProductSave($event)"
        />
      }
    </div>
  `,
})
export class CatalogListComponent implements OnInit {
  private readonly productsApi = inject(ProductsApiService);
  private readonly suppliersApi = inject(SuppliersApiService);
  private readonly authService = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  products = signal<Product[]>([]);
  suppliers = signal<SupplierItem[]>([]);
  isLoading = signal(false);
  isSavingStock = signal(false);
  isSavingProduct = signal(false);

  readonly pageSize = 50;
  page = signal(1);
  total = signal(0);
  totalPages = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize)));
  summary = signal<CatalogPage['summary']>({
    totalProducts: 0,
    totalUnits: 0,
    lowStockCount: 0,
    categories: [],
  });

  searchQuery = signal('');
  selectedCategory = signal(ALL_CATEGORIES);

  private searchTimer?: ReturnType<typeof setTimeout>;
  private loadSubscription?: Subscription;

  readonly baseCategories = [
    'Frenos',
    'Suspensión & Dirección',
    'Motor & Culata',
    'Filtros & Lubricantes',
    'Transmisión & Embrague',
    'Sistema Eléctrico',
  ];

  selectedProductForStock = signal<Product | null>(null);
  selectedProductForEdit = signal<Product | null>(null);
  isProductModalOpen = signal(false);

  canManageStock = computed(() => {
    const role = this.authService.currentUser()?.role;
    return role === 'ADMIN' || role === 'MANAGER' || role === 'WAREHOUSE';
  });

  dynamicFormCategories = computed(() => {
    const fromDb = this.summary()
      .categories.map((c) => c.name.trim())
      .filter(Boolean);
    return Array.from(new Set([...this.baseCategories, ...fromDb]));
  });

  categoryLines = computed<CategoryLine[]>(() => {
    const counts = new Map(this.summary().categories.map((c) => [c.name, c.count]));
    return [
      { name: ALL_CATEGORIES, count: this.summary().totalProducts },
      ...this.dynamicFormCategories().map((name) => ({ name, count: counts.get(name) ?? 0 })),
    ];
  });

  onCategoryChange(category: string): void {
    this.selectedCategory.set(category);
    this.goToPage(1);
  }

  onSearchChange(query: string): void {
    this.searchQuery.set(query);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.goToPage(1), 300);
  }

  goToPage(page: number): void {
    this.page.set(page);
    this.loadProducts();
  }

  @HostListener('window:keydown', ['$event'])
  handleShortcuts(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      if (this.selectedProductForStock()) {
        this.selectedProductForStock.set(null);
        return;
      }
      if (this.isProductModalOpen()) {
        this.closeProductModal();
        return;
      }
    }

    if (this.isProductModalOpen() || this.selectedProductForStock()) return;

    if (event.key === 'F4' && this.canManageStock()) {
      event.preventDefault();
      this.openCreateModal();
    } else if (event.key === 'F5') {
      event.preventDefault();
      this.loadProducts();
    }
  }

  ngOnInit(): void {
    this.loadProducts();
    this.loadSuppliers();
  }

  loadProducts(): void {
    clearTimeout(this.searchTimer);
    // Una respuesta atrasada no debe pisar a la búsqueda más reciente
    this.loadSubscription?.unsubscribe();
    this.isLoading.set(true);
    const category = this.selectedCategory();
    this.loadSubscription = this.productsApi
      .catalog({
        page: this.page(),
        pageSize: this.pageSize,
        query: this.searchQuery().trim(),
        category: category === ALL_CATEGORIES ? undefined : category,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.summary.set(res.summary);
          this.total.set(res.total);
          // La página actual puede quedar vacía tras editar
          if (res.items.length === 0 && res.page > 1) {
            this.goToPage(Math.max(1, Math.ceil(res.total / this.pageSize)));
            return;
          }
          this.products.set(res.items);
          this.isLoading.set(false);
        },
        error: () => {
          this.isLoading.set(false);
          this.toast.show('No se pudo cargar el catálogo de productos.', 'error');
        },
      });
  }

  loadSuppliers(): void {
    if (!this.canManageStock()) return;
    this.suppliersApi
      .getAll()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => this.suppliers.set(res),
        error: () => this.toast.show('No se pudieron cargar los proveedores.', 'error'),
      });
  }

  openCreateModal(): void {
    this.selectedProductForEdit.set(null);
    this.isProductModalOpen.set(true);
  }

  openEditModal(product: Product): void {
    this.selectedProductForEdit.set(product);
    this.isProductModalOpen.set(true);
  }

  closeProductModal(): void {
    this.isProductModalOpen.set(false);
    this.selectedProductForEdit.set(null);
  }

  handleStockUpdate(event: UpdateStockEvent): void {
    const prod = this.selectedProductForStock();
    if (!prod || !event.supplierId) return;

    this.isSavingStock.set(true);
    this.productsApi
      .setSupplierStock(prod.id, event)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.isSavingStock.set(false);
          this.toast.show(`Existencias actualizadas para "${prod.name}".`, 'success');
          this.selectedProductForStock.set(null);
          this.loadProducts();
        },
        error: (err) => {
          this.isSavingStock.set(false);
          this.toast.show(err?.error?.message || 'Error al actualizar existencias.', 'error');
        },
      });
  }

  handleProductSave(data: ProductFormData): void {
    const editing = this.selectedProductForEdit();

    const payload: Record<string, unknown> = {
      internalCode: data.internalCode.trim().toUpperCase(),
      barcode: data.barcode?.trim() || undefined,
      isTaxable: data.isTaxable,
      name: data.name.trim(),
      brand: data.brand.trim(),
      category: data.category.trim(),
      imageUrl: data.imageUrl?.trim() ? data.imageUrl.trim() : undefined,
      minStock: Number(data.minStock),
      priceTiers: [
        { tier: 1, price: Number(data.tier1Price) },
        { tier: 2, price: Number(data.tier2Price) },
        { tier: 3, price: Number(data.tier3Price) },
      ],
    };

    if (!editing && data.initialSupplierId) {
      payload['stocks'] = [
        {
          supplierId: data.initialSupplierId,
          supplierSku: data.initialSku?.trim() || undefined,
          stock: Number(data.initialStock) || 0,
          costPrice: Number(data.initialCostPrice) || 0,
        },
      ];
    }

    this.isSavingProduct.set(true);
    const request$ = editing
      ? this.productsApi.update(editing.id, payload)
      : this.productsApi.create(payload);

    request$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.isSavingProduct.set(false);
        this.toast.show(
          editing
            ? `Repuesto "${data.name}" actualizado.`
            : `Repuesto "${data.name}" registrado con éxito.`,
          'success',
        );
        this.closeProductModal();
        this.loadProducts();
      },
      error: (err) => {
        this.isSavingProduct.set(false);
        const msg = err?.error?.message || 'Error al guardar repuesto.';
        this.toast.show(Array.isArray(msg) ? msg.join(', ') : msg, 'error');
      },
    });
  }
}
