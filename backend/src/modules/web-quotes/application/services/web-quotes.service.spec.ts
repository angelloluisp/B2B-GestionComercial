import { describe, it, expect, beforeEach, vi } from 'vitest';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { WebQuotesService } from './web-quotes.service.js';
import type { PrismaService } from '../../../../core/prisma/prisma.service.js';
import type { MailService } from '../../../../core/mail/mail.service.js';
import type { CreateWebQuoteDto } from '../dtos/web-quote.dto.js';

const PRODUCT_ID = 'f3b25bb4-44aa-4927-99ea-1c233342bf22';

const baseDto = (): CreateWebQuoteDto => ({
  fullName: 'Juan Pérez',
  phone: '987654321',
  email: 'Juan@Taller.com',
  items: [{ productId: PRODUCT_ID, quantity: 2 }],
  acceptPrivacy: true,
});

describe('WebQuotesService', () => {
  let service: WebQuotesService;
  let prisma: {
    product: { findMany: ReturnType<typeof vi.fn> };
    webQuoteRequest: Record<string, ReturnType<typeof vi.fn>>;
  };
  let mail: { sendWebQuoteEmails: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    prisma = {
      product: {
        findMany: vi.fn().mockResolvedValue([{ id: PRODUCT_ID, name: 'Filtro de aceite' }]),
      },
      webQuoteRequest: {
        create: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'q1', ...data })),
        findUnique: vi.fn(),
        update: vi.fn(),
        count: vi.fn(),
        findMany: vi.fn(),
      },
    };
    mail = { sendWebQuoteEmails: vi.fn().mockResolvedValue(undefined) };
    service = new WebQuotesService(
      prisma as unknown as PrismaService,
      mail as unknown as MailService,
    );
  });

  it('guarda la solicitud con el nombre real del producto y el correo normalizado', async () => {
    await expect(service.create(baseDto())).resolves.toEqual({ ok: true });

    const data = prisma.webQuoteRequest.create.mock.calls[0][0].data;
    expect(data.email).toBe('juan@taller.com');
    expect(data.items.create).toEqual([
      { productId: PRODUCT_ID, productName: 'Filtro de aceite', quantity: 2 },
    ]);
    expect(mail.sendWebQuoteEmails).toHaveBeenCalledOnce();
  });

  it('ignora silenciosamente a los bots que llenan el campo trampa', async () => {
    await service.create({ ...baseDto(), website: 'http://spam.com' });
    expect(prisma.webQuoteRequest.create).not.toHaveBeenCalled();
    expect(mail.sendWebQuoteEmails).not.toHaveBeenCalled();
  });

  it('rechaza productos inexistentes o inactivos', async () => {
    prisma.product.findMany.mockResolvedValue([]);
    await expect(service.create(baseDto())).rejects.toBeInstanceOf(BadRequestException);
  });

  it('acepta un producto libre pero exige que tenga nombre', async () => {
    await service.create({ ...baseDto(), items: [{ productName: ' Bujía NGK ', quantity: 4 }] });
    expect(prisma.webQuoteRequest.create.mock.calls[0][0].data.items.create).toEqual([
      { productId: null, productName: 'Bujía NGK', quantity: 4 },
    ]);

    await expect(
      service.create({ ...baseDto(), items: [{ quantity: 1 }] }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('no falla si el envío de correos revienta', async () => {
    mail.sendWebQuoteEmails.mockRejectedValue(new Error('brevo caído'));
    await expect(service.create(baseDto())).resolves.toEqual({ ok: true });
  });

  it('al abrir una solicitud nueva la marca como vista', async () => {
    prisma.webQuoteRequest.findUnique.mockResolvedValue({ id: 'q1', status: 'NEW', items: [] });
    prisma.webQuoteRequest.update.mockResolvedValue({ id: 'q1', status: 'SEEN', items: [] });

    const result = await service.findOne('q1');
    expect(result.status).toBe('SEEN');
    expect(prisma.webQuoteRequest.update).toHaveBeenCalledOnce();
  });

  it('no vuelve a actualizar una solicitud ya vista', async () => {
    prisma.webQuoteRequest.findUnique.mockResolvedValue({ id: 'q1', status: 'ATTENDED', items: [] });
    await service.findOne('q1');
    expect(prisma.webQuoteRequest.update).not.toHaveBeenCalled();
  });

  it('lanza NotFound si la solicitud no existe', async () => {
    prisma.webQuoteRequest.findUnique.mockResolvedValue(null);
    await expect(service.findOne('x')).rejects.toBeInstanceOf(NotFoundException);
  });
});
