import { describe, it, expect, vi } from 'vitest';
import { InvoiceSyncService } from './invoice-sync.service.js';

const build = (configured = true) => {
  const prisma = {
    invoice: {
      findMany: vi.fn().mockResolvedValue([
        { saleId: 'a', fullCode: 'B001-0000001' },
        { saleId: 'b', fullCode: 'B001-0000002' },
      ]),
    },
  };
  const sales = { syncInvoice: vi.fn().mockResolvedValue({}) };
  const nubefact = { isConfigured: () => configured };
  const service = new InvoiceSyncService(
    prisma as any,
    sales as any,
    nubefact as any,
  );
  return { service, prisma, sales };
};

describe('InvoiceSyncService', () => {
  it('revisa los pendientes aunque uno falle', async () => {
    const { service, sales } = build();
    sales.syncInvoice.mockRejectedValueOnce(new Error('caído'));
    expect(await service.syncPending()).toBe(1);
    expect(sales.syncInvoice).toHaveBeenCalledTimes(2);
  });

  it('no consulta nada sin credenciales', async () => {
    const { service, prisma } = build(false);
    expect(await service.syncPending()).toBe(0);
    expect(prisma.invoice.findMany).not.toHaveBeenCalled();
  });

  it('no arranca una pasada mientras otra sigue en curso', async () => {
    const { service, prisma } = build();
    await Promise.all([service.syncPending(), service.syncPending()]);
    expect(prisma.invoice.findMany).toHaveBeenCalledTimes(1);
  });
});
