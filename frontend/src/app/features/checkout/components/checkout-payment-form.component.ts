import {
  Component,
  input,
  output,
  signal,
  computed,
  inject,
  ChangeDetectionStrategy,
  effect,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SalesApiService } from '../../../core/api/sales-api.service';
import type { InvoiceType, PaymentMethod, CreditVoucher } from '../../../core/models/sale.model';

@Component({
  selector: 'app-checkout-payment-form',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="bg-white rounded-2xl border border-slate-200 shadow-2xs p-4 sm:p-5 space-y-4 lg:sticky lg:top-4"
    >
      <!-- Switch Sincronización Fiscal -->
      <div class="flex items-center justify-between pb-3 border-b border-slate-100">
        <div>
          <span class="text-xs font-bold text-slate-900 block"
            >Sincronización NubeFact / SUNAT</span
          >
          <span class="text-[10px] text-slate-500 font-mono">
            {{ sunatEnabled() ? 'Emisión electrónica activa' : 'Modo Interno (Nota de Venta)' }}
          </span>
        </div>
        <button
          type="button"
          (click)="toggleSunat.emit()"
          [class]="sunatEnabled() ? 'bg-emerald-700' : 'bg-slate-300'"
          class="relative inline-flex h-5 w-10 shrink-0 cursor-pointer rounded-full transition-colors duration-200 ease-in-out focus:outline-none"
        >
          <span
            [class.translate-x-5]="sunatEnabled()"
            class="translate-x-0 inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition duration-200 ease-in-out"
          ></span>
        </button>
      </div>

      <!-- Tipo de Comprobante -->
      <div class="space-y-1.5">
        <label class="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider block"
          >Tipo de Comprobante</label
        >
        <div class="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            (click)="selectedType.set('BOLETA')"
            [disabled]="!sunatEnabled() || isRucCustomer() || taxableTotal() === 0"
            [ngClass]="{
              'bg-emerald-900 text-white font-bold shadow-2xs': selectedType() === 'BOLETA',
              'bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100 cursor-pointer':
                selectedType() !== 'BOLETA' &&
                sunatEnabled() &&
                !isRucCustomer() &&
                taxableTotal() > 0,
              'bg-slate-50 text-slate-300 border border-slate-100 opacity-40 cursor-not-allowed':
                !sunatEnabled() || isRucCustomer() || taxableTotal() === 0,
            }"
            class="py-2 px-1 rounded-lg text-xs font-mono transition-all text-center"
          >
            Boleta (B001)
          </button>

          <button
            type="button"
            (click)="selectedType.set('FACTURA')"
            [disabled]="!sunatEnabled() || taxableTotal() === 0"
            [ngClass]="{
              'bg-emerald-900 text-white font-bold shadow-2xs': selectedType() === 'FACTURA',
              'bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100 cursor-pointer':
                selectedType() !== 'FACTURA' && sunatEnabled() && taxableTotal() > 0,
              'bg-slate-50 text-slate-300 border border-slate-100 opacity-40 cursor-not-allowed':
                !sunatEnabled() || taxableTotal() === 0,
            }"
            class="py-2 px-1 rounded-lg text-xs font-mono transition-all text-center"
          >
            Factura (F001)
          </button>

          <button
            type="button"
            (click)="selectedType.set('NOTA_VENTA')"
            [ngClass]="
              selectedType() === 'NOTA_VENTA'
                ? 'bg-emerald-900 text-white font-bold shadow-2xs'
                : 'bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100 cursor-pointer'
            "
            class="py-2 px-1 rounded-lg text-xs font-mono transition-all text-center"
          >
            Ticket (NV01)
          </button>
        </div>
      </div>

      <!-- CANJE DE VALE / SALDO A FAVOR -->
      <div class="p-3 bg-emerald-50/50 border border-emerald-200/80 rounded-xl space-y-2">
        <label
          class="text-[10px] font-mono font-bold text-emerald-900 uppercase tracking-wider block"
        >
          🎟️ Vale de Saldo a Favor (Opcional)
        </label>

        @if (!appliedVoucher()) {
          <div class="flex gap-1.5">
            <input
              type="text"
              [(ngModel)]="voucherInput"
              (keyup.enter)="applyVoucherCode()"
              placeholder="Ej: VALE-2026-0002"
              class="flex-1 py-1.5 px-2.5 text-xs bg-white border border-slate-300 rounded-lg font-mono uppercase outline-none focus:border-emerald-700"
            />
            <button
              type="button"
              (click)="applyVoucherCode()"
              [disabled]="isValidatingVoucher() || !voucherInput.trim()"
              class="px-3 py-1.5 bg-emerald-800 hover:bg-emerald-900 disabled:bg-slate-300 text-white text-xs font-bold rounded-lg cursor-pointer shrink-0"
            >
              {{ isValidatingVoucher() ? '...' : 'Aplicar' }}
            </button>
          </div>
          @if (voucherError()) {
            <p class="text-[11px] text-rose-700 font-medium">{{ voucherError() }}</p>
          }
        } @else if (appliedVoucher(); as v) {
          <div
            class="bg-white p-2.5 rounded-lg border border-emerald-300 flex items-center justify-between gap-2"
          >
            <div class="min-w-0">
              <span class="font-mono font-black text-xs text-emerald-900 block">{{ v.code }}</span>
              <span class="text-[10px] text-slate-500 block truncate">
                Titular: {{ v.customer?.name || 'Mostrador' }}
              </span>
            </div>
            <div class="text-right shrink-0">
              <span class="font-mono font-black text-xs text-emerald-800 block">
                - S/ {{ voucherAmount() | number: '1.2-2' }}
              </span>
              <button
                type="button"
                (click)="removeVoucher()"
                class="text-[10px] text-rose-600 hover:underline font-semibold cursor-pointer"
              >
                Quitar
              </button>
            </div>
          </div>
        }
      </div>

      <!-- Aviso de División Automática -->
      @if (willSplitSale()) {
        <div
          class="p-3 bg-amber-50 border border-amber-300 rounded-xl space-y-1.5 text-xs text-amber-950"
        >
          <div class="flex items-center gap-1.5 font-bold">
            <span>🔀</span>
            <span>Orden Mixta: División Automática</span>
          </div>
          <p class="text-[11px] text-amber-900 leading-snug">
            Se emitirán <strong>2 comprobantes separados</strong> (🟢 SUNAT + 🔴 Ticket NV01).
          </p>
        </div>
      }

      <!-- Alertas de Stock o Normativas -->
      @if (blockingErrorMessage()) {
        <div
          class="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2 text-xs text-rose-800"
        >
          <span class="font-bold text-sm leading-none">⚠️</span>
          <p class="leading-snug">{{ blockingErrorMessage() }}</p>
        </div>
      }

      <!-- Resumen Neto si hay Vale Aplicado -->
      @if (appliedVoucher()) {
        <div
          class="p-2.5 bg-slate-900 text-white rounded-xl flex items-center justify-between text-xs font-mono"
        >
          <span class="text-slate-300">Saldo Neto a Cobrar:</span>
          <span class="text-base font-black text-emerald-400">
            S/ {{ netPayableAmount() | number: '1.2-2' }}
          </span>
        </div>
      }

      <!-- Métodos de Pago -->
      <div class="space-y-1.5">
        <label class="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider block"
          >Medio de Pago (Diferencia)</label
        >
        <div class="grid grid-cols-2 gap-2">
          @for (m of paymentMethods; track m.id) {
            <button
              type="button"
              (click)="selectedMethod.set(m.id)"
              [ngClass]="
                selectedMethod() === m.id
                  ? 'border-emerald-700 bg-emerald-50/60 text-emerald-950 font-bold ring-1 ring-emerald-700'
                  : 'border-slate-200 hover:bg-slate-50 text-slate-700'
              "
              class="p-2.5 border rounded-xl text-left text-xs transition-all cursor-pointer"
            >
              <span class="block text-xs font-bold leading-tight">{{ m.label }}</span>
              <span class="text-[10px] text-slate-400 font-mono block mt-0.5">{{ m.sub }}</span>
            </button>
          }
        </div>
      </div>

      <!-- Efectivo / Vuelto -->
      @if (selectedMethod() === 'CASH') {
        <div class="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
          <div class="flex items-center justify-between text-xs">
            <label class="font-bold text-slate-700">Efectivo Recibido</label>
            <input
              type="number"
              [ngModel]="receivedCash()"
              (ngModelChange)="receivedCash.set($event)"
              class="w-28 py-1 px-2 text-right font-mono font-bold bg-white border border-slate-300 rounded-lg text-xs outline-none focus:border-emerald-700"
            />
          </div>
          <div class="flex items-center justify-between pt-2 border-t border-slate-200 text-xs">
            <span class="font-semibold text-slate-600">Vuelto a entregar</span>
            <span
              class="font-mono font-black text-sm"
              [ngClass]="changeAmount() >= 0 ? 'text-emerald-800' : 'text-rose-600'"
            >
              S/ {{ changeAmount() | number: '1.2-2' }}
            </span>
          </div>
        </div>
      } @else {
        <div>
          <label class="text-[10px] font-mono font-bold text-slate-400 uppercase block mb-1"
            >N° Operación / Constancia</label
          >
          <input
            type="text"
            [ngModel]="opCode()"
            (ngModelChange)="opCode.set($event)"
            placeholder="Ej: 9812480"
            class="w-full py-2 px-3 text-xs bg-slate-50 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-emerald-700 font-mono"
          />
        </div>
      }

      <!-- Botón Procesar Venta -->
      <button
        type="button"
        (click)="onProcessSale()"
        [disabled]="
          isSubmitting() ||
          !!blockingErrorMessage() ||
          (selectedMethod() === 'CASH' && changeAmount() < 0)
        "
        class="w-full py-3 px-4 bg-emerald-800 hover:bg-emerald-900 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white font-bold text-xs rounded-xl shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
      >
        <span>{{ willSplitSale() ? 'Emitir 2 Comprobantes' : 'Procesar Venta & Emitir' }}</span>
        <kbd
          class="hidden md:inline-block px-1.5 py-0.5 text-[9px] bg-emerald-950 text-emerald-200 rounded font-mono"
          >F8</kbd
        >
      </button>
    </div>
  `,
})
export class CheckoutPaymentFormComponent {
  private readonly salesApi = inject(SalesApiService);

  totalAmount = input.required<number>();
  taxableTotal = input<number>(0);
  nonTaxableTotal = input<number>(0);
  customerDocument = input<string>('');
  customerId = input<string>('');
  customerAddress = input<string | undefined>(undefined);
  sunatEnabled = input<boolean>(false);
  hasStockError = input<boolean>(false);
  isSubmitting = input<boolean>(false);

  toggleSunat = output<void>();
  submitPayment = output<{
    type: InvoiceType;
    method: PaymentMethod;
    netAmount: number;
    voucherCode?: string;
    receivedAmount?: number;
    changeAmount?: number;
    operationCode?: string;
  }>();

  selectedType = signal<InvoiceType>('NOTA_VENTA');
  selectedMethod = signal<PaymentMethod>('CASH');
  receivedCash = signal<number>(0);
  opCode = signal<string>('');

  voucherInput = '';
  isValidatingVoucher = signal<boolean>(false);
  appliedVoucher = signal<CreditVoucher | null>(null);
  voucherError = signal<string | null>(null);

  paymentMethods: { id: PaymentMethod; label: string; sub: string }[] = [
    { id: 'CASH', label: 'Efectivo', sub: 'Calcula vuelto' },
    { id: 'CARD_POS', label: 'Tarjeta POS', sub: 'Izipay / Niubiz' },
    { id: 'BANK_TRANSFER', label: 'Transferencia', sub: 'BCP / BBVA / Interbank' },
    { id: 'YAPE_PLIN', label: 'Yape / Plin', sub: 'Billetera digital' },
  ];

  voucherAmount = computed(() => {
    const v = this.appliedVoucher();
    return v ? Number(v.amount) : 0;
  });

  netPayableAmount = computed(() => {
    return Number(Math.max(0, this.totalAmount() - this.voucherAmount()).toFixed(2));
  });

  isRucCustomer = computed(() => {
    const doc = (this.customerDocument() || '').trim();
    return doc.length === 11;
  });

  willSplitSale = computed(() => {
    const type = this.selectedType();
    const isFiscal = type === 'BOLETA' || type === 'FACTURA';
    return isFiscal && this.taxableTotal() > 0 && this.nonTaxableTotal() > 0;
  });

  constructor() {
    effect(() => {
      const isSunat = this.sunatEnabled();
      const isRuc = this.isRucCustomer();
      const hasTaxable = this.taxableTotal() > 0;

      if (!isSunat || !hasTaxable) {
        this.selectedType.set('NOTA_VENTA');
      } else if (isRuc) {
        this.selectedType.set('FACTURA');
      } else {
        this.selectedType.set('BOLETA');
      }
    });
  }

  changeAmount = computed(() => {
    return Number((this.receivedCash() - this.netPayableAmount()).toFixed(2));
  });

  blockingErrorMessage = computed(() => {
    if (this.hasStockError()) {
      return 'Existen repuestos con stock insuficiente en el proveedor seleccionado. Ajusta el lote antes de cobrar.';
    }

    if (this.voucherAmount() > this.totalAmount() + 0.01) {
      return `El vale (S/ ${this.voucherAmount().toFixed(2)}) supera el total de la compra (S/ ${this.totalAmount().toFixed(2)}).`;
    }

    const type = this.selectedType();
    const doc = (this.customerDocument() || '').trim();
    const isComodin = !doc || doc === '00000000' || doc === '-';
    const fiscalAmt = this.taxableTotal();

    if (type === 'NOTA_VENTA') {
      return null;
    }

    if (fiscalAmt <= 0) {
      return 'Ninguno de los repuestos seleccionados tiene sustento de factura (🔴). Cambia a Ticket (NV01).';
    }

    if (type === 'FACTURA' && (isComodin || doc.length !== 11)) {
      return 'Para emitir Factura es obligatorio asignar un cliente con RUC (11 dígitos).';
    }

    if (type === 'FACTURA' && !this.customerAddress()?.trim()) {
      return 'Para emitir Factura el cliente debe tener dirección registrada.';
    }

    if (
      type === 'BOLETA' &&
      this.sunatEnabled() &&
      fiscalAmt >= 700 &&
      (isComodin || doc.length < 8)
    ) {
      return `SUNAT exige DNI/identificación para Boletas de S/ 700.00 o más (Monto facturable: S/ ${fiscalAmt.toFixed(2)}).`;
    }

    return null;
  });

  applyVoucherCode(): void {
    const code = this.voucherInput.trim().toUpperCase();
    if (!code) return;

    this.isValidatingVoucher.set(true);
    this.voucherError.set(null);

    // Consultamos todos los vales activos (sin filtrar por cliente para permitir canjear vales emitidos a CLIENTES VARIOS)
    this.salesApi.getActiveVouchers().subscribe({
      next: (list) => {
        this.isValidatingVoucher.set(false);
        const found = list.find((v) => v.code.toUpperCase() === code);
        if (!found) {
          this.voucherError.set(`El vale "${code}" no existe, ya fue canjeado o está vencido.`);
          return;
        }
        if (
          found.customerId !== this.customerId() &&
          found.customer?.documentNumber !== '00000000'
        ) {
          this.voucherError.set(`El vale "${code}" pertenece a otro cliente.`);
          return;
        }
        if (Number(found.amount) > this.totalAmount() + 0.01) {
          this.voucherError.set(
            `El saldo del vale (S/ ${Number(found.amount).toFixed(2)}) excede el total actual (S/ ${this.totalAmount().toFixed(2)}).`,
          );
          return;
        }
        this.appliedVoucher.set(found);
        this.voucherInput = '';
      },
      error: () => {
        this.isValidatingVoucher.set(false);
        this.voucherError.set('Error al consultar el vale en el servidor.');
      },
    });
  }

  removeVoucher(): void {
    this.appliedVoucher.set(null);
    this.voucherError.set(null);
  }

  onProcessSale(): void {
    // F8 respeta las mismas condiciones que el botón
    if (this.isSubmitting() || this.blockingErrorMessage()) return;
    if (this.selectedMethod() === 'CASH' && this.changeAmount() < 0) return;

    this.submitPayment.emit({
      type: this.selectedType(),
      method: this.selectedMethod(),
      netAmount: this.netPayableAmount(),
      voucherCode: this.appliedVoucher()?.code,
      receivedAmount: this.selectedMethod() === 'CASH' ? this.receivedCash() : undefined,
      changeAmount: this.selectedMethod() === 'CASH' ? this.changeAmount() : undefined,
      operationCode: this.selectedMethod() !== 'CASH' ? this.opCode() : undefined,
    });
  }
}
