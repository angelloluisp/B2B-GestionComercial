import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  NubefactService,
  documentType,
  limaDate,
  type NubefactEmitPayload,
} from './nubefact.service.js';

const payload: NubefactEmitPayload = {
  invoiceType: 'BOLETA',
  series: 'B001',
  correlative: 7,
  customer: { documentNumber: '71234567', name: 'Cliente' },
  subtotal: 84.75,
  igvAmount: 15.25,
  totalAmount: 100,
  items: [
    {
      code: 'A',
      description: 'Pieza',
      quantity: 1,
      unitPriceWithIgv: 100,
      subtotalWithIgv: 100,
    },
  ],
};

const answer = (body: object, ok = true) =>
  ({ ok, json: async () => body }) as Response;

describe('NubefactService', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const withCredentials = (...answers: object[]) => {
    vi.stubEnv('NUBEFACT_API_URL', 'http://nubefact.test');
    vi.stubEnv('NUBEFACT_API_TOKEN', 'token');
    const fetchMock = vi.fn();
    for (const a of answers) {
      fetchMock.mockResolvedValueOnce(answer(a, !('errors' in a)));
    }
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  };

  it('no arranca en producción sin credenciales', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NUBEFACT_API_URL', '');
    vi.stubEnv('NUBEFACT_API_TOKEN', '');
    vi.stubEnv('IS_DEMO_MODE', '');
    vi.stubEnv('DEMO_MODE', '');
    expect(() => new NubefactService().onModuleInit()).toThrow(/obligatorios/);
  });

  it('marca pendiente, no rechazado, lo que SUNAT aún no responde', async () => {
    withCredentials({ aceptada_por_sunat: false });
    const r = await new NubefactService().emitComprobante(payload);
    expect(r.status).toBe('PENDING_TRANSMISSION');
  });

  it('queda pendiente si no hay respuesta de NubeFact', async () => {
    withCredentials();
    vi.mocked(fetch).mockRejectedValue(new Error('timeout'));
    const r = await new NubefactService().emitComprobante(payload);
    expect(r.status).toBe('PENDING_TRANSMISSION');
  });

  it('rechaza un número ocupado en el primer envío y lo consulta al reintentar', async () => {
    const taken = { errors: 'Este documento ya existe', codigo: 23 };
    withCredentials(taken);
    const first = await new NubefactService().emitComprobante(payload);
    expect(first.status).toBe('REJECTED');
    expect(first.errorMessage).toContain('NUMERO_OCUPADO');

    const fetchMock = withCredentials(taken, {
      aceptada_por_sunat: true,
      enlace: 'https://x/cpe/1',
    });
    const retry = await new NubefactService().emitComprobante(payload, {
      consultIfExists: true,
    });
    expect(retry.status).toBe('ACCEPTED');
    expect(retry.pdfUrl).toBe('https://x/cpe/1.pdf');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('al consultar: null si no existe; un fallo no cuenta como rechazo', async () => {
    withCredentials({ errors: 'Documento no existe', codigo: 24 });
    const service = new NubefactService();
    expect(await service.consultComprobante('BOLETA', 'B001', 7)).toBeNull();

    withCredentials({ errors: 'Token incorrecto', codigo: 10 });
    const r = await service.consultComprobante('BOLETA', 'B001', 7);
    expect(r?.status).toBe('PENDING_TRANSMISSION');
  });

  it('identifica el tipo de documento y usa la fecha de Perú', () => {
    expect(documentType('20600695771')).toBe('6');
    expect(documentType('71234567')).toBe('1');
    expect(documentType('001234567')).toBe('4');
    expect(documentType('00000000')).toBe('-');
    // 02:00 UTC del 11 todavía es 10 en Lima
    expect(limaDate(new Date('2026-12-11T02:00:00Z'))).toBe('10-12-2026');
  });

  it('da de baja el comprobante con la operación generar_anulacion', async () => {
    const fetchMock = withCredentials({ aceptada_por_sunat: true });
    const r = await new NubefactService().anularComprobante('FACTURA', 'F001', 12, 'Error de digitación');
    expect(r.ok).toBe(true);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toMatchObject({ operacion: 'generar_anulacion', tipo_de_comprobante: 1, serie: 'F001', numero: 12, motivo: 'Error de digitación' });
  });

  it('si NubeFact rechaza o no responde la baja, informa ok=false', async () => {
    withCredentials({ errors: 'documento no existe', codigo: 24 });
    expect((await new NubefactService().anularComprobante('BOLETA', 'B001', 1, 'x')).ok).toBe(false);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('timeout')));
    expect((await new NubefactService().anularComprobante('BOLETA', 'B001', 1, 'x')).ok).toBe(false);
  });

  it('sin credenciales (simulación) no hay nada que dar de baja', async () => {
    vi.stubEnv('NUBEFACT_API_URL', '');
    vi.stubEnv('NUBEFACT_API_TOKEN', '');
    expect((await new NubefactService().anularComprobante('BOLETA', 'B001', 1, 'x')).ok).toBe(true);
  });
});
