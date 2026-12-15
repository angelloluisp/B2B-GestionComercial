// backend/src/modules/sales/infrastructure/services/nubefact.service.ts
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';

export interface NubefactEmitPayload {
  invoiceType: 'BOLETA' | 'FACTURA';
  series: string;
  correlative: number;
  /** Fecha de la venta; al reintentar se conserva la original */
  issuedAt?: Date;
  customer: {
    documentNumber: string;
    name: string;
    address?: string | null;
    email?: string | null;
  };
  subtotal: number;
  igvAmount: number;
  totalAmount: number;
  items: {
    code: string;
    description: string;
    quantity: number;
    unitPriceWithIgv: number;
    subtotalWithIgv: number;
  }[];
}

export interface NubefactEmitResponse {
  status: 'ACCEPTED' | 'PENDING_TRANSMISSION' | 'REJECTED';
  externalId: string;
  cdrHash: string;
  qrCodeUrl: string;
  pdfUrl?: string;
  errorMessage?: string;
}

const TIMEOUT_MS = 10_000;
/** Código de NubeFact: "Este documento ya existe" */
const ALREADY_EXISTS = 23;
/** Código de NubeFact: "El documento indicado no existe" */
const NOT_FOUND = 24;

const round2 = (n: number) => Number(n.toFixed(2));

/** dd-mm-aaaa en hora de Perú, sin depender de la zona del servidor */
export function limaDate(date: Date): string {
  const parts = new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${get('day')}-${get('month')}-${get('year')}`;
}

/** Catálogo SUNAT: 6 RUC, 1 DNI, 4 carné de extranjería, '-' varios */
export function documentType(documentNumber: string): string {
  if (!documentNumber || /^0+$/.test(documentNumber)) return '-';
  if (/^\d{11}$/.test(documentNumber)) return '6';
  if (/^\d{8}$/.test(documentNumber)) return '1';
  if (/^[A-Za-z0-9]{9,12}$/.test(documentNumber)) return '4';
  return '-';
}

@Injectable()
export class NubefactService implements OnModuleInit {
  private readonly logger = new Logger(NubefactService.name);

  onModuleInit() {
    const isDemo =
      process.env['IS_DEMO_MODE'] === 'true' ||
      process.env['DEMO_MODE'] === 'true';
    if (process.env['NODE_ENV'] === 'production' && !isDemo) {
      const { apiUrl, apiToken } = this.credentials();
      if (!apiUrl || !apiToken) {
        throw new Error(
          'NUBEFACT_API_URL y NUBEFACT_API_TOKEN son obligatorios en producción.',
        );
      }
    }
  }

  isConfigured(): boolean {
    const { apiUrl, apiToken } = this.credentials();
    return Boolean(apiUrl && apiToken);
  }

  /**
   * Consulta el estado sin enviar nada.
   * Devuelve null si NubeFact no tiene el comprobante.
   */
  async consultComprobante(
    invoiceType: 'BOLETA' | 'FACTURA',
    series: string,
    correlative: number,
  ): Promise<NubefactEmitResponse | null> {
    const { apiUrl, apiToken } = this.credentials();
    const fullCode = `${series}-${String(correlative).padStart(7, '0')}`;
    if (!apiUrl || !apiToken) return null;

    try {
      const { ok, result } = await this.post(apiUrl, apiToken, {
        operacion: 'consultar_comprobante',
        tipo_de_comprobante: invoiceType === 'FACTURA' ? 1 : 2,
        serie: series,
        numero: correlative,
      });
      if (result?.codigo === NOT_FOUND) return null;
      // Un fallo de la consulta (token, servicio) no es un rechazo del comprobante
      if (!ok || result?.errors) {
        return this.pending(
          fullCode,
          `No se pudo consultar en NubeFact: ${result?.errors ?? 'sin detalle'}`,
        );
      }
      return this.fromDocument(fullCode, result);
    } catch (error: unknown) {
      return this.noAnswer(fullCode, error);
    }
  }

  /**
   * Comunicación de baja: anula en NubeFact/SUNAT un comprobante ya emitido.
   * ok=false significa que NO se pudo dar de baja (el llamador no debe anular la venta).
   */
  async anularComprobante(
    invoiceType: 'BOLETA' | 'FACTURA',
    series: string,
    correlative: number,
    reason: string,
  ): Promise<{ ok: boolean; message?: string }> {
    const { apiUrl, apiToken } = this.credentials();
    if (!apiUrl || !apiToken) return { ok: true }; // simulación: no hay nada que anular
    try {
      const { ok, result } = await this.post(apiUrl, apiToken, {
        operacion: 'generar_anulacion',
        tipo_de_comprobante: invoiceType === 'FACTURA' ? 1 : 2,
        serie: series,
        numero: correlative,
        motivo: reason.slice(0, 250),
        codigo_unico: '',
      });
      if (!ok || result?.errors) {
        const message = String(result?.errors ?? 'NubeFact rechazó la anulación');
        this.logger.error(`[NUBEFACT ANULACION] ${series}-${correlative}: ${message}`);
        return { ok: false, message };
      }
      return { ok: true };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`[NUBEFACT ANULACION SIN RESPUESTA] ${series}-${correlative}: ${message}`);
      return { ok: false, message: `Sin respuesta de NubeFact: ${message}` };
    }
  }

  private credentials() {
    return {
      apiUrl: process.env['NUBEFACT_API_URL']?.trim(),
      apiToken: process.env['NUBEFACT_API_TOKEN']?.trim(),
    };
  }

  async emitComprobante(
    payload: NubefactEmitPayload,
    options: { consultIfExists?: boolean } = {},
  ): Promise<NubefactEmitResponse> {
    const { apiUrl, apiToken } = this.credentials();
    const fullCode = `${payload.series}-${String(payload.correlative).padStart(7, '0')}`;

    // Sin credenciales (desarrollo o demo): simulación
    if (!apiUrl || !apiToken) {
      this.logger.warn(
        `[NUBEFACT MOCK] Credenciales no configuradas. Emisión simulada de ${fullCode}.`,
      );
      return {
        status: 'ACCEPTED',
        externalId: `DEMO-${fullCode}`,
        cdrHash: `NBF-DEMO-${fullCode}`,
        qrCodeUrl: '',
      };
    }

    const tipo = payload.invoiceType === 'FACTURA' ? 1 : 2;
    const documentNumber = payload.customer.documentNumber?.trim() || '';
    const docType = documentType(documentNumber);

    const items = payload.items.map((item) => {
      const subtotal = round2(item.subtotalWithIgv / 1.18);
      return {
        unidad_de_medida: 'NIU',
        codigo: item.code,
        descripcion: item.description,
        cantidad: item.quantity,
        valor_unitario: Number((item.unitPriceWithIgv / 1.18).toFixed(10)),
        precio_unitario: item.unitPriceWithIgv,
        subtotal,
        tipo_de_igv: 1, // Gravado - Operación Onerosa
        igv: round2(item.subtotalWithIgv - subtotal),
        total: item.subtotalWithIgv,
      };
    });

    const body = {
      operacion: 'generar_comprobante',
      tipo_de_comprobante: tipo,
      serie: payload.series,
      numero: payload.correlative,
      sunat_transaction: 1,
      cliente_tipo_de_documento: docType,
      cliente_numero_de_documento: docType === '-' ? '-' : documentNumber,
      cliente_denominacion: payload.customer.name,
      cliente_direccion: payload.customer.address || '',
      cliente_email: payload.customer.email || '',
      fecha_de_emision: limaDate(payload.issuedAt ?? new Date()),
      moneda: 1, // Soles
      porcentaje_de_igv: 18.0,
      total_gravada: payload.subtotal,
      total_igv: payload.igvAmount,
      total: payload.totalAmount,
      enviar_automaticamente_a_la_sunat: true,
      enviar_automaticamente_al_cliente: Boolean(payload.customer.email),
      items,
    };

    try {
      let { ok, result } = await this.post(apiUrl, apiToken, body);

      if (result?.codigo === ALREADY_EXISTS) {
        if (!options.consultIfExists) {
          return this.rejected(
            fullCode,
            `NUMERO_OCUPADO: ${fullCode} ya existe en NubeFact. Revise el correlativo de la serie.`,
          );
        }
        // Reintento: el envío anterior sí llegó. Recuperar su estado
        ({ ok, result } = await this.post(apiUrl, apiToken, {
          operacion: 'consultar_comprobante',
          tipo_de_comprobante: tipo,
          serie: payload.series,
          numero: payload.correlative,
        }));
      }

      if (!ok || result?.errors) {
        return this.rejected(
          fullCode,
          String(result?.errors ?? 'NubeFact rechazó la solicitud'),
        );
      }

      return this.fromDocument(fullCode, result);
    } catch (error: unknown) {
      // Sin respuesta: no se sabe si llegó. Queda pendiente para reintentar
      return this.noAnswer(fullCode, error);
    }
  }

  private fromDocument(fullCode: string, result: any): NubefactEmitResponse {
    const accepted = result.aceptada_por_sunat === true;
    const sunatCode = result.sunat_responsecode;
    const sunatError = Boolean(sunatCode) && String(sunatCode) !== '0';

    return {
      // Sin aceptación ni error de SUNAT: aún está en trámite
      status: accepted
        ? 'ACCEPTED'
        : sunatError
          ? 'REJECTED'
          : 'PENDING_TRANSMISSION',
      externalId: fullCode,
      cdrHash: result.codigo_hash || '',
      qrCodeUrl: result.cadena_para_codigo_qr || '',
      pdfUrl:
        result.enlace_del_pdf ||
        (result.enlace ? `${result.enlace}.pdf` : ''),
      errorMessage: sunatError
        ? String(result.sunat_description ?? `Error SUNAT ${sunatCode}`)
        : undefined,
    };
  }

  private pending(
    fullCode: string,
    errorMessage: string,
  ): NubefactEmitResponse {
    return {
      status: 'PENDING_TRANSMISSION',
      externalId: fullCode,
      cdrHash: '',
      qrCodeUrl: '',
      errorMessage,
    };
  }

  private noAnswer(fullCode: string, error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    this.logger.error(`[NUBEFACT SIN RESPUESTA] ${fullCode}: ${message}`);
    return this.pending(fullCode, `Sin respuesta de NubeFact: ${message}`);
  }

  private async post(apiUrl: string, apiToken: string, body: object) {
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Token token="${apiToken}"`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const result: any = await response.json();
    return { ok: response.ok, result };
  }

  private rejected(fullCode: string, errorMessage: string) {
    this.logger.error(`[NUBEFACT ERROR] ${fullCode}: ${errorMessage}`);
    return {
      status: 'REJECTED' as const,
      externalId: fullCode,
      cdrHash: '',
      qrCodeUrl: '',
      errorMessage,
    };
  }
}
