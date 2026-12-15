import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { readSheet } from 'read-excel-file/browser';
import writeExcelFile from 'write-excel-file/browser';
import {
  BulkImportApiService,
  type BulkRow,
  type BulkRowResult,
} from '../../core/api/bulk-import-api.service';
import { ToastService } from '../../core/services/toast.service';

type Step = 'select' | 'validating' | 'review' | 'importing' | 'done';

const BATCH = 100;
const MAX_ROWS = 5000;

/** Encabezado del archivo (sin tildes, minúsculas, con guion bajo) → campo */
const HEADERS: Record<string, keyof BulkRow> = {
  codigo: 'internalCode', codigo_interno: 'internalCode', sku: 'internalCode',
  codigo_barras: 'barcode', barras: 'barcode', ean: 'barcode',
  nombre: 'name', descripcion: 'name', producto: 'name',
  marca: 'brand',
  categoria: 'category',
  stock_minimo: 'minStock', minimo: 'minStock',
  facturable: 'isTaxable',
  precio_1: 'price1', precio1: 'price1', precio: 'price1',
  precio_2: 'price2', precio2: 'price2',
  precio_3: 'price3', precio3: 'price3',
  ruc_proveedor: 'supplierRuc', proveedor_ruc: 'supplierRuc',
  sku_proveedor: 'supplierSku',
  stock: 'stock', cantidad: 'stock',
  costo: 'costPrice', precio_costo: 'costPrice',
};
const NUMERIC = new Set<keyof BulkRow>(['minStock', 'price1', 'price2', 'price3', 'stock', 'costPrice']);

const TEMPLATE_HEADER = 'codigo,codigo_barras,nombre,marca,categoria,stock_minimo,facturable,precio_1,precio_2,precio_3,ruc_proveedor,sku_proveedor,stock,costo';
const TEMPLATE_EXAMPLE = 'FRE-0001,7750000000012,Pastillas de freno delanteras TVS King,Bosch,Frenos,5,SI,28.00,26.00,24.00,20500000011,BSH-001,40,15.50';

/** Filas de ejemplo para el Excel descargable (códigos EJEMPLO-* para reconocerlos fácilmente) */
const SAMPLE_ROWS: (string | number)[][] = [
  ['EJEMPLO-001', '7750000000011', 'Pastillas de freno delanteras TVS King', 'Bosch', 'Frenos', 5, 'SI', 28, 26, 24, '', '', '', ''],
  ['EJEMPLO-002', '', 'Zapatas de freno posteriores TVS King (juego)', 'Brembo', 'Frenos', 8, 'SI', 35, 32, 30, '', '', '', ''],
  ['EJEMPLO-003', '7750000000033', 'Bujía NGK para TVS King', 'NGK', 'Encendido & Motor', 20, 'SI', 9.5, 8.8, 8, '', '', '', ''],
  ['EJEMPLO-004', '', 'Filtro de aceite TVS King 200cc', 'Mann', 'Filtros & Lubricantes', 10, 'SI', 12, 11, 10, '', '', '', ''],
  ['EJEMPLO-005', '', 'Kit de transmisión TVS King (cadena y piñones)', 'DID', 'Transmisión', 5, 'SI', 95, 90, 85, '', '', '', ''],
  ['EJEMPLO-006', '', 'Amortiguador posterior TVS King (par)', 'Monroe', 'Suspensión', 4, 'SI', 150, 140, 130, '', '', '', ''],
  ['EJEMPLO-007', '', 'Batería 12V 9Ah sellada', 'Yuasa', 'Eléctrico', 5, 'SI', 120, 112, 105, '', '', '', ''],
  ['EJEMPLO-008', '', 'Llanta 4.00-12 con cámara TVS King', 'Michelin', 'Llantas', 6, 'NO', 135, 128, 120, '', '', '', ''],
];

const norm = (v: string) =>
  v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

function toNumber(v: unknown): number | undefined {
  if (v == null || v === '') return undefined;
  if (typeof v === 'number') return v;
  const n = Number(String(v).trim().replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
}

function toBool(v: unknown): boolean | undefined {
  if (v == null || v === '') return undefined;
  if (typeof v === 'boolean') return v;
  const s = norm(String(v));
  if (['si', 's', '1', 'true', 'verdadero', 'x'].includes(s)) return true;
  if (['no', 'n', '0', 'false', 'falso'].includes(s)) return false;
  return undefined;
}

/** CSV simple con comillas, separado por coma o punto y coma */
function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const sep = (clean.split('\n')[0].match(/;/g)?.length ?? 0) > (clean.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (quoted) {
      if (c === '"' && clean[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && clean[i + 1] === '\n') i++;
      row.push(cell); cell = ''; rows.push(row); row = [];
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

@Component({
  selector: 'app-bulk-import',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-4 sm:space-y-5 font-sans w-full pb-12">
      <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div class="text-[10px] font-mono font-bold tracking-wider text-slate-400 uppercase">ALMACÉN &bull; CATÁLOGO &bull; HERRAMIENTA TEMPORAL</div>
          <h1 class="text-base font-extrabold text-slate-900 tracking-tight mt-0.5">Carga masiva de productos</h1>
          <p class="text-xs text-slate-500 mt-0.5">Sube un Excel o CSV, revisa el resultado de la validación y recién entonces se guarda.</p>
        </div>
        <a routerLink="/catalog" class="text-xs font-semibold text-slate-600 hover:text-emerald-800 self-end sm:self-auto">&larr; Volver al catálogo</a>
      </div>

      <!-- PASO 1 -->
      <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-4">
        <div class="flex flex-wrap items-center gap-3">
          <button type="button" (click)="downloadSampleExcel()" class="text-xs font-bold text-emerald-800 border border-emerald-200 hover:bg-emerald-50 px-3.5 py-2 rounded-xl cursor-pointer">⬇ Descargar Excel de ejemplo (.xlsx)</button>
          <button type="button" (click)="downloadTemplate()" class="text-xs font-bold text-slate-600 border border-slate-200 hover:bg-slate-50 px-3.5 py-2 rounded-xl cursor-pointer">⬇ Plantilla vacía (CSV)</button>
          <label class="text-xs font-bold bg-emerald-800 hover:bg-emerald-900 text-white px-3.5 py-2 rounded-xl cursor-pointer" [class.opacity-50]="busy()">
            📂 Elegir archivo (.xlsx o .csv)
            <input type="file" accept=".xlsx,.csv" class="hidden" [disabled]="busy()" (change)="onFile($event)" />
          </label>
          @if (fileName()) { <span class="text-xs text-slate-500 font-mono">{{ fileName() }}</span> }
        </div>
        <details class="text-xs text-slate-500">
          <summary class="cursor-pointer font-semibold text-slate-600">Columnas del archivo</summary>
          <ul class="mt-2 space-y-1 list-disc pl-5">
            <li><b>Obligatorias:</b> codigo, nombre, marca, categoria, precio_1</li>
            <li><b>Opcionales:</b> codigo_barras, stock_minimo (por defecto 5), facturable (SI/NO, por defecto SI), precio_2, precio_3</li>
            <li><b>Stock inicial:</b> si indicas stock, también ruc_proveedor (de un proveedor ya registrado) y costo. sku_proveedor es opcional.</li>
            <li>El Excel de ejemplo trae 8 productos de muestra (códigos EJEMPLO-*) sin stock; reemplaza sus filas por las tuyas. Para cargar stock inicial agrega ruc_proveedor y costo.</li>
            <li>Los códigos que ya existan en el catálogo se omiten; no se modifican productos existentes.</li>
          </ul>
        </details>
        @if (error()) { <p class="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-4 py-3">{{ error() }}</p> }
      </div>

      <!-- PROGRESO -->
      @if (step() === 'validating' || step() === 'importing') {
        <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs">
          <p class="text-sm font-bold text-slate-700">{{ step() === 'validating' ? 'Validando archivo...' : 'Importando productos...' }}</p>
          <div class="mt-3 h-2 bg-slate-100 rounded-full overflow-hidden"><div class="h-full bg-emerald-600 transition-all" [style.width.%]="progress()"></div></div>
        </div>
      }

      <!-- RESULTADO -->
      @if (step() === 'review' || step() === 'done') {
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          <div class="p-4 flex flex-wrap items-center gap-3 border-b border-slate-100">
            <span class="text-xs font-mono px-2.5 py-1 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">{{ step() === 'done' ? 'Creados' : 'Se crearán' }}: {{ summary().ok }}</span>
            <span class="text-xs font-mono px-2.5 py-1 rounded bg-amber-50 text-amber-800 border border-amber-200 font-bold">Omitidos: {{ summary().skipped }}</span>
            <span class="text-xs font-mono px-2.5 py-1 rounded bg-rose-50 text-rose-700 border border-rose-200 font-bold">Con error: {{ summary().error }}</span>
            <span class="flex-1"></span>
            @if (step() === 'review') {
              <button type="button" [disabled]="summary().ok === 0 || busy()" (click)="runImport()"
                class="text-xs font-bold bg-emerald-800 hover:bg-emerald-900 disabled:opacity-40 text-white px-4 py-2 rounded-xl cursor-pointer">
                Importar {{ summary().ok }} productos
              </button>
            } @else {
              <a routerLink="/catalog" class="text-xs font-bold bg-emerald-800 text-white px-4 py-2 rounded-xl">Ver catálogo</a>
            }
          </div>
          @if (step() === 'review' && summary().error + summary().skipped > 0) {
            <p class="px-4 py-2 text-[11px] text-slate-500 bg-slate-50 border-b border-slate-100">Las filas con error u omitidas no se importarán. Corrige el archivo y vuelve a subirlo si las necesitas.</p>
          }
          <div class="overflow-x-auto max-h-[28rem]">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-50 text-[10px] font-mono uppercase tracking-wider text-slate-400 sticky top-0">
                <tr><th class="px-4 py-2.5">Fila</th><th class="px-4 py-2.5">Código</th><th class="px-4 py-2.5">Estado</th><th class="px-4 py-2.5">Detalle</th></tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                @for (r of visible(); track r.row) {
                  <tr>
                    <td class="px-4 py-2 font-mono text-slate-500">{{ r.row }}</td>
                    <td class="px-4 py-2 font-mono font-bold text-slate-800">{{ r.internalCode || '—' }}</td>
                    <td class="px-4 py-2">
                      <span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold border"
                        [class]="r.status === 'ok' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : r.status === 'skipped' ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-rose-50 text-rose-700 border-rose-200'">
                        {{ r.status === 'ok' ? (step() === 'done' ? 'Creado' : 'Válido') : r.status === 'skipped' ? 'Omitido' : 'Error' }}
                      </span>
                    </td>
                    <td class="px-4 py-2 text-slate-600">{{ r.message || '' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          @if (hiddenOk() > 0) { <p class="px-4 py-2 text-[11px] text-slate-400 border-t border-slate-100">Mostrando solo las filas con observaciones y las primeras válidas ({{ hiddenOk() }} válidas más no se listan).</p> }
        </div>
      }
    </div>
  `,
})
export class BulkImportComponent {
  private readonly api = inject(BulkImportApiService);
  private readonly toast = inject(ToastService);

  readonly step = signal<Step>('select');
  readonly fileName = signal('');
  readonly error = signal('');
  readonly progress = signal(0);
  readonly results = signal<BulkRowResult[]>([]);
  private rows: BulkRow[] = [];

  readonly busy = computed(() => this.step() === 'validating' || this.step() === 'importing');
  readonly summary = computed(() => {
    const r = this.results();
    return {
      ok: r.filter((x) => x.status === 'ok').length,
      skipped: r.filter((x) => x.status === 'skipped').length,
      error: r.filter((x) => x.status === 'error').length,
    };
  });
  /** Primero lo que necesita atención; de las válidas solo se listan 50 */
  readonly visible = computed(() => {
    const r = this.results();
    return [...r.filter((x) => x.status !== 'ok'), ...r.filter((x) => x.status === 'ok').slice(0, 50)];
  });
  readonly hiddenOk = computed(() => Math.max(0, this.summary().ok - 50));

  downloadTemplate(): void {
    const blob = new Blob(['\uFEFF' + TEMPLATE_HEADER + '\n' + TEMPLATE_EXAMPLE + '\n'], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'plantilla-productos.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async downloadSampleExcel(): Promise<void> {
    const head = TEMPLATE_HEADER.split(',').map((value) => ({ value, fontWeight: 'bold' as const }));
    const body = SAMPLE_ROWS.map((r) => r.map((value) => (value === '' ? null : { value })));
    await writeExcelFile([head, ...body]).toFile('ejemplo-carga-productos.xlsx');
  }

  async onFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    this.error.set('');
    this.results.set([]);
    this.fileName.set(file.name);
    try {
      const table = await this.readTable(file);
      this.rows = this.toRows(table);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'No se pudo leer el archivo.');
      this.step.set('select');
      return;
    }
    await this.validate();
  }

  private async readTable(file: File): Promise<unknown[][]> {
    if (file.size > 8 * 1024 * 1024) throw new Error('El archivo supera los 8 MB.');
    if (/\.csv$/i.test(file.name)) return parseCsv(await file.text());
    if (/\.xlsx$/i.test(file.name)) return (await readSheet(file)) as unknown[][];
    throw new Error('Formato no soportado. Usa .xlsx o .csv (si tienes .xls, guárdalo como .xlsx).');
  }

  private toRows(table: unknown[][]): BulkRow[] {
    const [head, ...body] = table;
    if (!head) throw new Error('El archivo está vacío.');
    const fields = head.map((h) => HEADERS[norm(String(h ?? ''))]);
    const required: (keyof BulkRow)[] = ['internalCode', 'name', 'brand', 'category', 'price1'];
    const missing = required.filter((f) => !fields.includes(f));
    if (missing.length) {
      const label: Record<string, string> = { internalCode: 'codigo', name: 'nombre', brand: 'marca', category: 'categoria', price1: 'precio_1' };
      throw new Error('Faltan columnas obligatorias: ' + missing.map((m) => label[m]).join(', ') + '. Descarga la plantilla para ver el formato.');
    }

    const rows: BulkRow[] = [];
    body.forEach((cells, i) => {
      if (!cells.some((c) => c != null && String(c).trim() !== '')) return; // fila vacía
      const row: BulkRow = { row: i + 2 };
      fields.forEach((f, col) => {
        if (!f || f === 'row') return;
        const raw = cells[col];
        if (f === 'isTaxable') (row as unknown as Record<string, unknown>)[f] = toBool(raw);
        else if (NUMERIC.has(f)) (row as unknown as Record<string, unknown>)[f] = toNumber(raw);
        else if (raw != null && String(raw).trim() !== '') (row as unknown as Record<string, unknown>)[f] = String(raw).trim();
      });
      rows.push(row);
    });
    if (!rows.length) throw new Error('El archivo no tiene filas de datos.');
    if (rows.length > MAX_ROWS) throw new Error(`El archivo tiene ${rows.length} filas; el máximo por carga es ${MAX_ROWS}.`);
    return rows;
  }

  /** Marca localmente lo que el servidor no puede ver entre lotes: números inválidos y códigos repetidos */
  private prepare(): { send: BulkRow[]; local: BulkRowResult[] } {
    const local: BulkRowResult[] = [];
    const send: BulkRow[] = [];
    const seen = new Set<string>();
    for (const r of this.rows) {
      const bad = (['minStock', 'price1', 'price2', 'price3', 'stock', 'costPrice'] as const).filter((k) => Number.isNaN(r[k]));
      if (bad.length) {
        local.push({ row: r.row, internalCode: r.internalCode ?? '', status: 'error', message: 'valor no numérico en: ' + bad.join(', ') });
        continue;
      }
      const key = r.internalCode?.toLowerCase();
      if (key && seen.has(key)) {
        local.push({ row: r.row, internalCode: r.internalCode ?? '', status: 'skipped', message: 'código repetido en el archivo' });
        continue;
      }
      if (key) seen.add(key);
      send.push(r);
    }
    return { send, local };
  }

  private async process(dryRun: boolean): Promise<BulkRowResult[]> {
    const { send, local } = this.prepare();
    const out = [...local];
    for (let i = 0; i < send.length; i += BATCH) {
      const res = await firstValueFrom(this.api.run(send.slice(i, i + BATCH), dryRun));
      out.push(...res.rows);
      this.progress.set(Math.round(((i + BATCH) / send.length) * 100));
    }
    return out.sort((a, b) => a.row - b.row);
  }

  private async validate(): Promise<void> {
    this.step.set('validating');
    this.progress.set(0);
    try {
      this.results.set(await this.process(true));
      this.step.set('review');
    } catch (e) {
      this.error.set(this.message(e));
      this.step.set('select');
    }
  }

  async runImport(): Promise<void> {
    this.step.set('importing');
    this.progress.set(0);
    try {
      this.results.set(await this.process(false));
      this.step.set('done');
      this.toast.show(`${this.summary().ok} productos importados.`);
    } catch (e) {
      this.error.set(this.message(e) + ' Revisa el catálogo: algunos lotes pueden haberse guardado.');
      this.step.set('select');
    }
  }

  private message(e: unknown): string {
    const err = e as { status?: number; error?: { message?: string | string[] } };
    if (err?.status === 404) return 'La carga masiva está desactivada en el servidor.';
    const m = err?.error?.message;
    return (Array.isArray(m) ? m.join(', ') : m) || 'No se pudo completar la operación.';
  }
}
