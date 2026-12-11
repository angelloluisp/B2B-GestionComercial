// src/app/features/checkout/checkout.component.ts
import {
  Component,
  OnInit,
  DestroyRef,
  inject,
  signal,
  computed,
  HostListener,
  ChangeDetectionStrategy,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SalesApiService } from '../../core/api/sales-api.service';
import { ProformasService, type ProformaDto } from '../../core/services/proformas.service';
import { ToastService } from '../../core/services/toast.service';
import { CheckoutHeaderComponent } from './components/checkout-header.component';
import { CheckoutProformaPickerComponent } from './components/checkout-proforma-picker.component';
import { CheckoutCustomerCardComponent } from './components/checkout-customer-card.component';
import {
  CheckoutItemsTableComponent,
  type CheckoutTableItem,
} from './components/checkout-items-table.component';
import { CheckoutTotalsComponent } from './components/checkout-totals.component';
import { CheckoutPaymentFormComponent } from './components/checkout-payment-form.component';
import { CheckoutCustomerPickerModalComponent } from './components/checkout-customer-picker-modal.component';
import type { CreateSalePayload, InvoiceType, PaymentMethod } from '../../core/models/sale.model';
import type { Customer } from '../../core/models/customer.model';

interface SaleDocumentSummary {
  code: string;
  totalAmount: number;
  invoice?: {
    errorMessage?: string;
    type: string;
    fullCode: string;
    status: string;
  };
  wasSplit?: boolean;
  splitInternalSale?: SaleDocumentSummary;
}

@Component({
  selector: 'app-checkout',
  standalone: true,
  imports: [
    CommonModule,
    CheckoutHeaderComponent,
    CheckoutProformaPickerComponent,
    CheckoutCustomerCardComponent,
    CheckoutItemsTableComponent,
    CheckoutTotalsComponent,
    CheckoutPaymentFormComponent,
    CheckoutCustomerPickerModalComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-6 max-w-7xl mx-auto pb-12">
      <app-checkout-header
        [hasActiveProforma]="!!proformaId()"
        (discard)="showDiscardModal.set(true)"
        (openPicker)="openPicker()"
        (returnToProformas)="returnToProformas()"
      />

      @if (proformaId()) {
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div class="lg:col-span-8 space-y-6">
            <app-checkout-customer-card
              [proformaCode]="proformaCode()"
              [isApproved]="isApproved()"
              [issuedAt]="issuedAt()"
              [customerName]="customerName()"
              [documentNumber]="documentNumber()"
              [customerAddress]="customerAddress()"
              (openCustomerSearch)="showCustomerPicker.set(true)"
            />

            @if (showCustomerPicker()) {
              <app-checkout-customer-picker-modal
                (close)="showCustomerPicker.set(false)"
                (customerSelected)="onCustomerReassigned($event)"
              />
            }

            <app-checkout-items-table
              [items]="items()"
              (supplierChanged)="onSupplierChange($event)"
            />
            <app-checkout-totals [total]="totalAmount()" />
          </div>

          <div class="lg:col-span-4">
            @for (key of [paymentFormKey()]; track key) {
            <app-checkout-payment-form
              [totalAmount]="totalAmount()"
              [taxableTotal]="taxableTotal()"
              [nonTaxableTotal]="nonTaxableTotal()"
              [customerDocument]="documentNumber()"
              [customerId]="customerId()"
              [customerAddress]="customerAddress()"
              [sunatEnabled]="sunatEnabled()"
              [hasStockError]="hasStockDeficit()"
              [isSubmitting]="isSubmitting()"
              (toggleSunat)="toggleSunatState()"
              (submitPayment)="processSale($event)"
            />
            }
          </div>
        </div>
      } @else {
        <app-checkout-proforma-picker
          [proformas]="availableProformas()"
          (selectProforma)="onSelectProforma($event)"
        />
      }

      @if (showModal()) {
        <app-checkout-proforma-picker
          [proformas]="availableProformas()"
          [isModal]="true"
          (selectProforma)="onSelectProforma($event)"
          (closeModal)="showModal.set(false)"
        />
      }

      <!-- Modal de Confirmación de Descarte -->
      @if (showDiscardModal()) {
        <div
          class="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
        >
          <div
            class="bg-white rounded-2xl max-w-sm w-full p-5 sm:p-6 shadow-2xl border border-slate-100 text-center space-y-3.5 animate-in fade-in zoom-in-95 my-auto"
          >
            <div
              class="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto text-xl font-bold"
            >
              ⚠
            </div>
            <div>
              <h3 class="text-sm font-bold text-slate-900">¿Descartar Operación?</h3>
              <p class="text-xs text-slate-500 mt-1">
                La cotización se marcará como cancelada y no afectará el inventario del almacén.
              </p>
            </div>
            <div class="flex gap-2 pt-1">
              <button
                type="button"
                (click)="showDiscardModal.set(false)"
                class="flex-1 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                Continuar Venta
              </button>
              <button
                type="button"
                (click)="confirmDiscard()"
                class="flex-1 py-2 text-xs font-bold text-white bg-rose-700 hover:bg-rose-800 rounded-lg shadow-2xs transition-colors cursor-pointer"
              >
                Sí, Descartar
              </button>
            </div>
          </div>
        </div>
      }

      <!-- Modal Resumen de Comprobantes Divididos (Orden Mixta 🟢 + 🔴) -->
      @if (splitResultModal(); as splitData) {
        <div
          class="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
        >
          <div
            class="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-slate-100 space-y-4 animate-in fade-in zoom-in-95 my-auto"
          >
            <div class="text-center space-y-1">
              <div
                class="w-12 h-12 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto text-xl font-bold"
              >
                ✓
              </div>
              <h3 class="text-sm font-extrabold text-slate-900">
                ¡Orden Mixta Procesada con Éxito!
              </h3>
              <p class="text-xs text-slate-500">
                Se separaron automáticamente los productos facturables de los sin factura en 2
                comprobantes:
              </p>
            </div>

            <div class="space-y-2.5 text-xs">
              <!-- Comprobante 1: Fiscal -->
              <div class="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1">
                <div class="flex items-center justify-between">
                  <span class="font-mono font-bold text-emerald-900"
                    >🟢 {{ splitData.primary.invoice?.type }} ({{
                      splitData.primary.invoice?.fullCode
                    }})</span
                  >
                  <span class="font-mono font-black text-emerald-950"
                    >S/ {{ splitData.primary.totalAmount | number: '1.2-2' }}</span
                  >
                </div>
                <p class="text-[11px] text-emerald-800 font-mono">
                  Venta: {{ splitData.primary.code }} &bull; SUNAT:
                  {{ splitData.primary.invoice?.status }}
                </p>
              </div>

              <!-- Comprobante 2: Interno -->
              <div class="p-3 rounded-xl bg-rose-50/60 border border-rose-200 space-y-1">
                <div class="flex items-center justify-between">
                  <span class="font-mono font-bold text-rose-900"
                    >🔴 NOTA_VENTA ({{ splitData.internal.invoice?.fullCode }})</span
                  >
                  <span class="font-mono font-black text-rose-950"
                    >S/ {{ splitData.internal.totalAmount | number: '1.2-2' }}</span
                  >
                </div>
                <p class="text-[11px] text-rose-800 font-mono">
                  Venta: {{ splitData.internal.code }} &bull; Control Interno (Sin envío SUNAT)
                </p>
              </div>
            </div>

            <button
              type="button"
              (click)="closeSplitModalAndGoToSales()"
              class="w-full py-2.5 bg-emerald-800 hover:bg-emerald-900 text-white font-bold text-xs rounded-xl shadow-2xs transition-colors cursor-pointer"
            >
              Ir al Historial de Ventas &rarr;
            </button>
          </div>
        </div>
      }
    </div>
  `,
})
export class CheckoutComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly salesApi = inject(SalesApiService);
  private readonly proformasService = inject(ProformasService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  paymentForm = viewChild(CheckoutPaymentFormComponent);
  proformaId = signal<string | undefined>(undefined);
  customerId = signal<string>('');
  proformaCode = signal<string>('');
  isApproved = signal<boolean>(true);
  issuedAt = signal<Date | string>(new Date());
  customerName = signal<string>('');
  documentNumber = signal<string>('');
  customerAddress = signal<string | undefined>(undefined);
  sunatEnabled = signal<boolean>(true);
  isSubmitting = signal<boolean>(false);
  items = signal<CheckoutTableItem[]>([]);
  availableProformas = signal<ProformaDto[]>([]);
  showModal = signal<boolean>(false);
  showDiscardModal = signal<boolean>(false);
  showCustomerPicker = signal<boolean>(false);
  splitResultModal = signal<{
    primary: SaleDocumentSummary;
    internal: SaleDocumentSummary;
  } | null>(null);

  taxableTotal = computed(() => {
    const sum = this.items()
      .filter((i) => i.isTaxable)
      .reduce((acc, i) => acc + i.subtotal, 0);
    return Number(sum.toFixed(2));
  });

  nonTaxableTotal = computed(() => {
    const sum = this.items()
      .filter((i) => !i.isTaxable)
      .reduce((acc, i) => acc + i.subtotal, 0);
    return Number(sum.toFixed(2));
  });

  paymentFormKey = computed(() => `${this.proformaId()}|${this.customerId()}`);

  totalAmount = computed(() => Number((this.taxableTotal() + this.nonTaxableTotal()).toFixed(2)));

  ngOnInit(): void {
    this.loadReadyProformas();
    const id = this.route.snapshot.paramMap.get('proformaId');
    if (id) this.onSelectProforma(id);
  }

  loadReadyProformas(): void {
    this.proformasService
      .getProformas()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => {
          const ready = list
            .filter((p) => p.status === 'APPROVED' || p.status === 'PENDING')
            .map((p: any) => {
              if (p.details && p.details.length > 0) {
                const realTotal = p.details.reduce(
                  (acc: number, d: any) => acc + Number(d.quantity) * Number(d.unitPrice),
                  0,
                );
                return { ...p, totalAmount: Number(realTotal.toFixed(2)) };
              }
              return p;
            });

          this.availableProformas.set(ready);
        },
        error: () => this.toast.show('No se pudieron cargar las proformas disponibles.', 'error'),
      });
  }

  hasStockDeficit = computed(() => {
    return this.items().some((item) => {
      const selectedSup = item.availableSuppliers.find((s) => s.id === item.supplierId);
      return !selectedSup || selectedSup.stock < item.quantity;
    });
  });

  onSelectProforma(id: string): void {
    this.proformaId.set(id);
    this.showModal.set(false);
    this.proformasService
      .getById(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (prof: any) => {
          if (prof.status === 'CONVERTED') {
            this.toast.show(`La proforma ${prof.code} ya fue cobrada.`, 'error');
            this.router.navigate(['/sales'], { replaceUrl: true });
            return;
          }
          this.proformaCode.set(prof.code);
          this.customerId.set(prof.customer?.id || '');
          this.isApproved.set(prof.status === 'APPROVED' || prof.status === 'PENDING');
          this.issuedAt.set(prof.createdAt);
          this.customerName.set(prof.customer?.name || 'Cliente Mostrador');
          this.documentNumber.set(prof.customer?.documentNumber || '-');
          this.customerAddress.set(prof.customer?.address ?? undefined);

          const mappedItems: CheckoutTableItem[] = (prof.details || []).map((d: any) => {
            const qty = Number(d.quantity);
            const price = Number(d.unitPrice);
            const lineSubtotal = Number((qty * price).toFixed(2));

            const realSuppliers: { id: string; name: string; stock: number }[] = (
              d.product?.stocks || []
            ).map((st: any) => ({
              id: st.supplierId,
              name: st.supplier?.name || 'Proveedor General',
              stock: Number(st.stock || 0),
            }));

            const savedSupplier = realSuppliers.find((s) => s.id === d.supplierId);
            const selectedSupplier =
              savedSupplier || realSuppliers.find((s) => s.stock >= qty) || realSuppliers[0];

            return {
              productId: d.productId,
              code: d.product?.internalCode || 'SKU',
              name: d.product?.name || 'Repuesto',
              brand: d.product?.brand || 'Genérico',
              isTaxable: d.product?.isTaxable ?? true,
              quantity: qty,
              unitPrice: price,
              priceTier: d.priceTier,
              subtotal: lineSubtotal,
              supplierId: selectedSupplier ? selectedSupplier.id : '',
              availableSuppliers: realSuppliers,
            };
          });

          this.items.set(mappedItems);
        },
        error: () => this.toast.show('Error al cargar la proforma.', 'error'),
      });
  }

  onCustomerReassigned(customer: Customer): void {
    this.customerId.set(customer.id);
    this.customerName.set(customer.name);
    this.documentNumber.set(customer.documentNumber);
    this.customerAddress.set(customer.address ?? undefined);
    this.showCustomerPicker.set(false);
    this.toast.show(`Cliente reasignado a: ${customer.name}`, 'success');
  }

  confirmDiscard(): void {
    const currentId = this.proformaId();
    this.showDiscardModal.set(false);
    if (!currentId) return;

    this.proformasService
      .cancelProforma(currentId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.toast.show('Operación cancelada y cotización descartada.', 'info');
          this.clearCheckoutView();
        },
        error: (err) => {
          this.toast.show(
            err.error?.message || 'No se pudo descartar la proforma en el servidor.',
            'error',
          );
        },
      });
  }

  private clearCheckoutView(): void {
    this.proformaId.set(undefined);
    this.items.set([]);
    this.loadReadyProformas();
  }

  openPicker(): void {
    this.loadReadyProformas();
    this.showModal.set(true);
  }

  onSupplierChange(ev: { productId: string; supplierId: string }): void {
    this.items.update((list) =>
      list.map((i) => (i.productId === ev.productId ? { ...i, supplierId: ev.supplierId } : i)),
    );
  }

  toggleSunatState(): void {
    this.sunatEnabled.update((v) => !v);
    this.toast.show(
      `Modo SUNAT / NubeFact ${this.sunatEnabled() ? 'Activado' : 'Desactivado (Ticket Interno)'}`,
      'info',
    );
  }

  @HostListener('window:keydown', ['$event'])
  handleKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      if (this.splitResultModal()) {
        this.closeSplitModalAndGoToSales();
        return;
      }
      if (this.showCustomerPicker()) {
        this.showCustomerPicker.set(false);
        return;
      }
      if (this.showDiscardModal()) {
        this.showDiscardModal.set(false);
        return;
      }
      if (this.showModal()) {
        this.showModal.set(false);
        return;
      }
      this.returnToProformas();
    } else if (e.key === 'F8') {
      e.preventDefault();
      if (
        this.showCustomerPicker() ||
        this.showDiscardModal() ||
        this.showModal() ||
        this.splitResultModal()
      ) {
        return;
      }
      this.paymentForm()?.onProcessSale();
    }
  }

  returnToProformas(): void {
    this.router.navigate(['/proformas']);
  }

  closeSplitModalAndGoToSales(): void {
    this.splitResultModal.set(null);
    this.router.navigate(['/sales'], { replaceUrl: true });
  }

  processSale(payment: {
    type: InvoiceType;
    method: PaymentMethod;
    netAmount: number;
    voucherCode?: string;
    receivedAmount?: number;
    changeAmount?: number;
    operationCode?: string;
  }): void {
    // Guardia síncrona: un segundo clic o F8 no genera otra venta
    if (this.isSubmitting()) return;
    this.isSubmitting.set(true);
    const payload: CreateSalePayload = {
      proformaId: this.proformaId(),
      customerId: this.customerId(),
      invoiceType: payment.type,
      voucherCode: payment.voucherCode,
      items: this.items().map((i) => ({
        productId: i.productId,
        supplierId: i.supplierId,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        priceTier: i.priceTier,
      })),
      payments: [
        {
          method: payment.method,
          amount: payment.netAmount,
          receivedAmount: payment.receivedAmount,
          changeAmount: payment.changeAmount,
          operationCode: payment.operationCode,
        },
      ],
    };

    // Sin takeUntilDestroyed: cambiar de pantalla no debe cancelar un cobro
    this.salesApi
      .createSale(payload, this.idempotencyKeyFor(payload))
      .subscribe({
        next: (sale: unknown) => {
          this.isSubmitting.set(false);
          const typedSale = sale as SaleDocumentSummary;
          if (typedSale.wasSplit && typedSale.splitInternalSale) {
            this.splitResultModal.set({
              primary: typedSale,
              internal: typedSale.splitInternalSale,
            });
            return;
          }
          this.showSaleResult(typedSale);
          // "Atrás" no debe reabrir un cobro ya realizado
          this.router.navigate(['/sales'], { replaceUrl: true });
        },
        error: (err) => {
          this.isSubmitting.set(false);
          this.toast.show(err.error?.message || 'Error al procesar la venta', 'error');
        },
      });
  }

  private lastAttempt?: { body: string; key: string };

  /**
   * Reintentar el mismo cobro reutiliza la clave y el servidor no lo duplica;
   * si cambia cualquier dato, es una operación nueva.
   */
  private idempotencyKeyFor(payload: CreateSalePayload): string {
    const body = JSON.stringify(payload);
    if (this.lastAttempt?.body !== body) {
      this.lastAttempt = { body, key: crypto.randomUUID() };
    }
    return this.lastAttempt.key;
  }

  /** Informa el estado real del comprobante, no solo que la venta se guardó */
  private showSaleResult(sale: SaleDocumentSummary): void {
    const status = sale.invoice?.status;
    if (status === 'REJECTED') {
      this.toast.show(
        `Venta ${sale.code} guardada, pero SUNAT rechazó el comprobante: ${sale.invoice?.errorMessage ?? 'sin detalle'}. Reintente desde el Historial.`,
        'error',
        10000,
      );
    } else if (status === 'PENDING_TRANSMISSION') {
      this.toast.show(
        `Venta ${sale.code} guardada. El comprobante quedó pendiente de SUNAT.`,
        'info',
        8000,
      );
    } else {
      this.toast.show(`Venta ${sale.code} emitida exitosamente.`, 'success');
    }
  }
}
