// frontend/src/app/features/proformas/components/cotizador/cotizador.component.ts
import { Subject, of, timer, catchError, debounce, debounceTime, switchMap } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Component, OnInit, HostListener, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { CustomersApiService } from '../../../../core/api/customers-api.service';
import { ProductsApiService } from '../../../../core/api/products-api.service';
import { ProformasApiService } from '../../../../core/api/proformas-api.service';
import { ProformasService } from '../../../../core/services/proformas.service';
import { ToastService } from '../../../../core/services/toast.service';
import type { Customer } from '../../../../core/models/customer.model';
import type {
  Product,
  ProductQuantityTier,
  SupplierStock,
} from '../../../../core/models/product.model';
import type { CreateProformaPayload } from '../../../../core/models/proforma.model';

export interface CotizadorCartItem {
  product: Product;
  quantity: number;
  selectedTier: number;
  unitPrice: number;
  subtotal: number;
  requiresApproval: boolean;
  appliedVolumeLabel: string | null;
  selectedSupplierId?: string;
  selectedSupplierName?: string;
  supplierId?: string;
}

interface SupplierStockLegacyCompatible extends SupplierStock {
  supplier?: { id?: string; name?: string };
  quantity?: number;
}

@Component({
  selector: 'app-cotizador',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './cotizador.component.html',
  styleUrls: ['./cotizador.component.css'],
})
export class CotizadorComponent implements OnInit {
  private readonly customersApi = inject(CustomersApiService);
  private readonly productsApi = inject(ProductsApiService);
  private readonly proformasApi = inject(ProformasApiService);
  private readonly proformasService = inject(ProformasService);
  private readonly toastService = inject(ToastService);
  private readonly router = inject(Router);

  // Cliente
  customerQuery = signal<string>('');
  customerSearchResults = signal<Customer[]>([]);
  isSearchingCustomer = signal<boolean>(false);
  selectedCustomer = signal<Customer | null>(null);

  // Catálogo de Repuestos
  productQuery = signal<string>('');
  productCategory = signal<string>('Todas');
  productSearchResults = signal<Product[]>([]);
  isSearchingProduct = signal<boolean>(false);
  categories = [
    'Todas',
    'Frenos',
    'Suspensión & Dirección',
    'Motor & Culata',
    'Filtros & Lubricantes',
    'Transmisión 4x4',
  ];

  // Selección interactiva de Proveedor por Producto
  selectedSupplierByProduct = signal<Record<string, string>>({});

  // Carrito / Matriz Transaccional
  cart = signal<CotizadorCartItem[]>([]);

  // Modal de Éxito y Feedback
  showSuccessModal = signal<boolean>(false);
  lastCreatedProforma = signal<{ id: string; code: string; status: string } | null>(null);
  formErrorMessage = signal<string | null>(null);

  // Computed Totales & Métricas (Precios de Lista con IGV Incluido)
  total = computed(() => {
    const sum = this.cart().reduce((acc, item) => acc + item.subtotal, 0);
    return Number(sum.toFixed(2));
  });

  subtotalNeto = computed(() => {
    return Number((this.total() / 1.18).toFixed(2));
  });

  igv = computed(() => {
    return Number((this.total() - this.subtotalNeto()).toFixed(2));
  });

  totalItemsCount = computed(() => {
    return this.cart().reduce((acc, item) => acc + item.quantity, 0);
  });

  requiresManagerApproval = computed(() => {
    return this.cart().some((item) => item.requiresApproval);
  });

  isSubmitting = this.proformasApi.isSubmitting;

  ngOnInit(): void {
    this.searchProducts();
  }

  categoryOptions = computed(() => {
    const results = this.productSearchResults();
    const base = [
      'Frenos',
      'Suspensión & Dirección',
      'Motor & Culata',
      'Filtros & Lubricantes',
      'Transmisión & Embrague',
      'Sistema Eléctrico',
    ];
    const fromResults = results
      .map((p) => p.category?.trim())
      .filter((c): c is string => Boolean(c));
    const allCats = Array.from(new Set([...base, ...fromResults]));

    return [
      { name: 'Todas', count: results.length },
      ...allCats.map((c) => ({
        name: c,
        count: results.filter((p) => p.category === c).length,
      })),
    ];
  });

  @HostListener('window:keydown', ['$event'])
  handleProformaShortcuts(event: KeyboardEvent): void {
    if (event.key === 'F2') {
      event.preventDefault();
      event.stopPropagation();
      this.submitProforma();
    }
  }

  // Búsqueda Clientes: espera a que se deje de teclear y descarta respuestas viejas
  private readonly customerTerm$ = new Subject<string>();
  private readonly productSearch$ = new Subject<number>();

  constructor() {
    this.customerTerm$
      .pipe(
        debounceTime(300),
        switchMap((term) =>
          term.length < 2
            ? of<Customer[]>([])
            : this.customersApi.search(term, 5).pipe(catchError(() => of<Customer[]>([]))),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((res) => {
        this.customerSearchResults.set(res);
        this.isSearchingCustomer.set(false);
      });

    this.productSearch$
      .pipe(
        debounce((delay) => timer(delay)),
        switchMap(() => {
          const category = this.productCategory() === 'Todas' ? undefined : this.productCategory();
          return this.productsApi
            .search({ query: this.productQuery(), category, limit: 8 })
            .pipe(catchError(() => of(null)));
        }),
        takeUntilDestroyed(),
      )
      .subscribe((items) => {
        if (items) this.productSearchResults.set(items);
        this.isSearchingProduct.set(false);
      });
  }

  onCustomerQueryChange(val: string): void {
    this.customerQuery.set(val);
    const term = val?.trim() ?? '';
    if (term.length < 2) this.customerSearchResults.set([]);
    this.isSearchingCustomer.set(term.length >= 2);
    this.customerTerm$.next(term);
  }

  selectCustomer(customer: Customer): void {
    this.selectedCustomer.set(customer);
    this.customerSearchResults.set([]);
    this.customerQuery.set('');
    this.formErrorMessage.set(null);
  }

  clearCustomer(): void {
    this.selectedCustomer.set(null);
  }

  // Búsqueda Repuestos (activa desde el 3er carácter)
  onProductQueryChange(val: string): void {
    this.productQuery.set(val);
    const cleaned = val ? val.trim() : '';

    if (cleaned.length > 0 && cleaned.length < 3) {
      return;
    }

    this.searchProducts(300);
  }

  setCategory(cat: string): void {
    this.productCategory.set(cat);
    this.searchProducts();
  }

  searchProducts(delayMs = 0): void {
    this.isSearchingProduct.set(true);
    this.productSearch$.next(delayMs);
  }

  // Gestión interactiva del Proveedor activo en la tarjeta
  selectProductSupplier(productId: string, supplierStockId: string): void {
    this.selectedSupplierByProduct.update((prev) => ({
      ...prev,
      [productId]: supplierStockId,
    }));
  }

  getActiveStock(prod: Product): SupplierStock | undefined {
    if (!prod || !prod.stocks || prod.stocks.length === 0) return undefined;
    const selectedId = this.selectedSupplierByProduct()[prod.id];
    if (selectedId) {
      const found = (prod.stocks as SupplierStockLegacyCompatible[]).find(
        (s) => s.id === selectedId || s.supplierId === selectedId || s.supplier?.id === selectedId,
      );
      if (found) return found;
    }
    return prod.stocks[0];
  }

  getItemStockLimit(item: CotizadorCartItem): number {
    if (!item?.product?.stocks?.length) {
      return 0;
    }

    const stocks = item.product.stocks as SupplierStockLegacyCompatible[];

    if (item.selectedSupplierId) {
      const match = stocks.find(
        (s) =>
          s.id === item.selectedSupplierId ||
          s.supplierId === item.selectedSupplierId ||
          s.supplier?.id === item.selectedSupplierId,
      );
      if (match && match.stock !== undefined && match.stock !== null) {
        return Number(match.stock);
      }
    }

    if (item.selectedSupplierName) {
      const targetName = item.selectedSupplierName.trim().toLowerCase();
      const matchByName = stocks.find((s) => {
        const sName = (s.supplierName || s.supplier?.name || '').trim().toLowerCase();
        return sName === targetName;
      });
      if (matchByName && matchByName.stock !== undefined && matchByName.stock !== null) {
        return Number(matchByName.stock);
      }
    }

    return Number(stocks[0]?.stock) || 0;
  }

  /**
   * Obtiene la primera escala activa de volumen para mostrarla como referencia en el catálogo
   */
  getFirstActiveVolumeTier(product: Product): ProductQuantityTier | null {
    const active = (product.quantityTiers ?? [])
      .filter((qt) => qt.isActive)
      .sort((a, b) => a.minQuantity - b.minQuantity);
    return active[0] ?? null;
  }

  /**
   * Calcula el precio efectivo evaluando la tarifa elegida (T1/T2/T3) frente a las escalas por volumen activas
   */
  private resolveEffectivePricing(
    product: Product,
    quantity: number,
    selectedTier: number,
  ): { unitPrice: number; subtotal: number; appliedVolumeLabel: string | null } {
    const baseTierPrice = this.getTierPrice(product, selectedTier);
    const activeVolumeTiers = (product.quantityTiers ?? [])
      .filter(
        (qt) =>
          qt.isActive &&
          quantity >= qt.minQuantity &&
          (qt.maxQuantity === null || quantity <= qt.maxQuantity),
      )
      .sort((a, b) => b.minQuantity - a.minQuantity);

    const matchedVolume = activeVolumeTiers[0];
    const volumePrice = matchedVolume ? Number(matchedVolume.tierPrice) : null;

    if (volumePrice !== null && volumePrice < baseTierPrice) {
      const rangeLabel = `${matchedVolume.minQuantity}${
        matchedVolume.maxQuantity ? '–' + matchedVolume.maxQuantity : '+'
      }u`;
      return {
        unitPrice: volumePrice,
        subtotal: Number((quantity * volumePrice).toFixed(2)),
        appliedVolumeLabel: rangeLabel,
      };
    }

    return {
      unitPrice: baseTierPrice,
      subtotal: Number((quantity * baseTierPrice).toFixed(2)),
      appliedVolumeLabel: null,
    };
  }

  addToCart(product: Product, stockItem?: SupplierStock): void {
    this.formErrorMessage.set(null);

    const chosenStock = (stockItem ?? this.getActiveStock(product)) as
      SupplierStockLegacyCompatible | undefined;
    if (!chosenStock) {
      this.toastService.show('No se pudo identificar el inventario del repuesto.', 'error');
      return;
    }

    const supplierId = chosenStock.supplierId || chosenStock.supplier?.id;
    const supplierName =
      chosenStock.supplierName || chosenStock.supplier?.name || 'Proveedor Seleccionado';
    const availableStock = Number(chosenStock.stock ?? chosenStock.quantity ?? 0);

    if (availableStock <= 0) {
      this.toastService.show(`Sin existencias con ${supplierName}.`, 'error');
      return;
    }

    const existingIndex = this.cart().findIndex(
      (i) =>
        i.product.id === product.id &&
        (i.selectedSupplierId === supplierId || i.selectedSupplierName === supplierName),
    );

    if (existingIndex > -1) {
      const currentQty = this.cart()[existingIndex].quantity;
      if (currentQty + 1 > availableStock) {
        this.toastService.show(
          `Tope alcanzado: solo hay ${availableStock} unidades en ${supplierName}.`,
          'error',
        );
        return;
      }
      this.updateQuantity(existingIndex, currentQty + 1);
      return;
    }

    const pricing = this.resolveEffectivePricing(product, 1, 1);

    const newItem: CotizadorCartItem = {
      product,
      quantity: 1,
      selectedTier: 1,
      supplierId,
      unitPrice: pricing.unitPrice,
      subtotal: pricing.subtotal,
      requiresApproval: false,
      appliedVolumeLabel: pricing.appliedVolumeLabel,
      selectedSupplierId: supplierId,
      selectedSupplierName: supplierName,
    };

    this.cart.update((prev) => [...prev, newItem]);
    this.toastService.show(`"${product.name}" agregado (${supplierName}).`, 'info', 1500);
  }

  updateQuantity(index: number, newQty: number): void {
    if (newQty < 1) return;

    const item = this.cart()[index];
    const maxStock = this.getItemStockLimit(item);

    if (newQty > maxStock) {
      this.toastService.show(
        `Stock insuficiente: solo dispones de ${maxStock} unidades en ${item.selectedSupplierName || 'este proveedor'}.`,
        'error',
      );
      return;
    }

    this.cart.update((prev) => {
      const updated = [...prev];
      const currentItem = { ...updated[index] };
      const pricing = this.resolveEffectivePricing(
        currentItem.product,
        newQty,
        currentItem.selectedTier,
      );

      currentItem.quantity = newQty;
      currentItem.unitPrice = pricing.unitPrice;
      currentItem.subtotal = pricing.subtotal;
      currentItem.appliedVolumeLabel = pricing.appliedVolumeLabel;
      updated[index] = currentItem;
      return updated;
    });
  }

  onQuantityInput(index: number, event: Event): void {
    const input = event.target as HTMLInputElement;
    let val = parseInt(input.value, 10);
    const item = this.cart()[index];
    const maxStock = this.getItemStockLimit(item);

    if (isNaN(val) || val < 1) {
      val = 1;
    } else if (val > maxStock) {
      this.toastService.show(`Stock máximo disponible: ${maxStock} unidades.`, 'error');
      val = maxStock;
    }

    input.value = val.toString();
    this.updateQuantity(index, val);
  }

  removeFromCart(index: number): void {
    this.cart.update((prev) => prev.filter((_, i) => i !== index));
  }

  setPriceTier(itemIndex: number, tierNumber: number): void {
    this.cart.update((prev) => {
      const updated = [...prev];
      const item = { ...updated[itemIndex] };
      const tierObj = item.product.priceTiers.find((t) => t.tier === tierNumber);
      if (tierObj) {
        const pricing = this.resolveEffectivePricing(item.product, item.quantity, tierNumber);
        item.selectedTier = tierNumber;
        item.unitPrice = pricing.unitPrice;
        item.subtotal = pricing.subtotal;
        item.appliedVolumeLabel = pricing.appliedVolumeLabel;
        item.requiresApproval = tierNumber === 3;
      }
      updated[itemIndex] = item;
      return updated;
    });
  }

  getTierPrice(product: Product, tierNumber: number): number {
    const tier = product.priceTiers.find((t) => t.tier === tierNumber);
    return tier ? Number(tier.price) : 0;
  }

  // Emisión de Proforma
  submitProforma(): void {
    const customer = this.selectedCustomer();
    if (!customer) {
      this.formErrorMessage.set(
        'Debe seleccionar o registrar un cliente antes de emitir la cotización.',
      );
      return;
    }

    if (this.cart().length === 0) {
      this.formErrorMessage.set('Debe agregar al menos un repuesto a la cotización.');
      return;
    }

    for (const item of this.cart()) {
      const maxStock = this.getItemStockLimit(item);
      if (item.quantity > maxStock) {
        this.toastService.show(
          `El repuesto "${item.product.name}" supera el stock disponible (${item.quantity} de ${maxStock}). Ajuste la cantidad.`,
          'error',
        );
        return;
      }
    }

    this.formErrorMessage.set(null);

    const payload: CreateProformaPayload = {
      customerId: customer.id,
      items: this.cart().map((item) => ({
        productId: item.product.id,
        supplierId: item.supplierId,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        priceTier: item.selectedTier,
      })),
    };

    this.proformasApi.create(payload).subscribe({
      next: (created) => {
        this.lastCreatedProforma.set({
          id: created.id,
          code: created.code,
          status: created.status,
        });
        this.showSuccessModal.set(true);

        this.cart.set([]);
        this.selectedCustomer.set(null);
        this.customerQuery.set('');
        this.productQuery.set('');

        if (created.status === 'PENDING_APPROVAL') {
          this.proformasService.refreshPendingCount();
          this.toastService.show(`Proforma ${created.code} enviada a revisión gerencial.`, 'info');
        } else {
          this.toastService.show(`Proforma ${created.code} generada exitosamente.`, 'success');
        }
      },
      error: (err: { error?: { message?: string } }) => {
        this.formErrorMessage.set(
          err?.error?.message || 'Error al emitir la proforma. Intente nuevamente.',
        );
      },
    });
  }

  downloadAndClose(): void {
    const p = this.lastCreatedProforma();
    if (p) {
      this.proformasService.downloadPdf(p.id, p.code);
    }
    this.closeSuccessModal();
  }

  closeSuccessModal(): void {
    const status = this.lastCreatedProforma()?.status;
    this.showSuccessModal.set(false);
    this.lastCreatedProforma.set(null);

    if (status === 'PENDING_APPROVAL') {
      this.router.navigate(['/approvals']);
    } else {
      this.router.navigate(['/proformas']);
    }
  }

  selectCasualCustomer(): void {
    this.isSearchingCustomer.set(true);

    this.customersApi.search('00000000', 5).subscribe({
      next: (res) => {
        this.isSearchingCustomer.set(false);
        const found = res.find((c) => c.documentNumber === '00000000') || res[0];

        if (found && found.id) {
          this.selectCustomer(found);
        } else {
          this.customersApi.search('CLIENTES VARIOS', 1).subscribe({
            next: (byName) => {
              if (byName && byName.length > 0) {
                this.selectCustomer(byName[0]);
              } else {
                this.toastService.show(
                  'No se encontró el cliente comodín en la BD. Ejecuta "npx prisma db seed".',
                  'error',
                );
              }
            },
          });
        }
      },
      error: () => {
        this.isSearchingCustomer.set(false);
        this.toastService.show('Error al consultar el cliente comodín.', 'error');
      },
    });
  }
}
