import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma, WebQuoteStatus } from '@prisma/client';
import { PrismaService } from '../../../../core/prisma/prisma.service.js';
import { MailService } from '../../../../core/mail/mail.service.js';
import type {
  CreateWebQuoteDto,
  QueryWebQuotesDto,
} from '../dtos/web-quote.dto.js';

const DETAIL_INCLUDE = { items: { orderBy: { productName: 'asc' } } } satisfies Prisma.WebQuoteRequestInclude;

@Injectable()
export class WebQuotesService {
  private readonly logger = new Logger(WebQuotesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  /** Productos más vendidos; si faltan, se completa con los últimos productos activos con stock */
  async featuredProducts(limit = 12) {
    const top = await this.prisma.saleDetail.groupBy({
      by: ['productId'],
      _sum: { quantity: true },
      orderBy: { _sum: { quantity: 'desc' } },
      take: limit * 2,
    });

    const select = {
      id: true,
      name: true,
      category: true,
      brand: true,
      imageUrl: true,
    } satisfies Prisma.ProductSelect;
    const available = {
      isActive: true,
      stocks: { some: { stock: { gt: 0 } } },
    } satisfies Prisma.ProductWhereInput;

    const bestSellers = top.length
      ? await this.prisma.product.findMany({
          where: { ...available, id: { in: top.map((t) => t.productId) } },
          select,
        })
      : [];
    const rank = new Map(top.map((t, i) => [t.productId, i]));
    const result = bestSellers
      .sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0))
      .slice(0, limit);

    if (result.length < limit) {
      const fill = await this.prisma.product.findMany({
        where: { ...available, id: { notIn: result.map((p) => p.id) } },
        select,
        orderBy: { createdAt: 'desc' },
        take: limit - result.length,
      });
      result.push(...fill);
    }
    return result;
  }

  async create(dto: CreateWebQuoteDto) {
    // Bot detectado: se responde éxito sin guardar nada
    if (dto.website?.trim()) return { ok: true };

    const ids = [...new Set(dto.items.map((i) => i.productId).filter((v): v is string => !!v))];
    const products = ids.length
      ? await this.prisma.product.findMany({
          where: { id: { in: ids }, isActive: true },
          select: { id: true, name: true },
        })
      : [];
    const names = new Map(products.map((p) => [p.id, p.name]));

    const items = dto.items.map((i) => {
      if (i.productId) {
        const name = names.get(i.productId);
        if (!name) throw new BadRequestException('Uno de los productos ya no está disponible.');
        return { productId: i.productId, productName: name, quantity: i.quantity };
      }
      const free = i.productName?.trim();
      if (!free) throw new BadRequestException('Cada producto necesita un nombre.');
      return { productId: null, productName: free, quantity: i.quantity };
    });

    const created = await this.prisma.webQuoteRequest.create({
      data: {
        fullName: dto.fullName.trim(),
        phone: dto.phone.trim(),
        email: dto.email?.trim().toLowerCase() || null,
        company: dto.company?.trim() || null,
        city: dto.city?.trim() || null,
        message: dto.message?.trim() || null,
        consentAt: new Date(),
        items: { create: items },
      },
      include: DETAIL_INCLUDE,
    });

    // Los correos no deben bloquear ni romper el registro de la solicitud
    void this.mail.sendWebQuoteEmails(created).catch((err: unknown) => {
      this.logger.error(`Fallo al enviar correos de cotización web: ${String(err)}`);
    });

    return { ok: true };
  }

  async findAll(q: QueryWebQuotesDto) {
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 20;
    const term = q.query?.trim();

    const where: Prisma.WebQuoteRequestWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(term
        ? {
            OR: [
              { fullName: { contains: term, mode: 'insensitive' } },
              { email: { contains: term, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.webQuoteRequest.findMany({
        where,
        include: { _count: { select: { items: true } } },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.webQuoteRequest.count({ where }),
    ]);

    return { items, total, page, pageSize };
  }

  async unreadCount() {
    const count = await this.prisma.webQuoteRequest.count({
      where: { status: WebQuoteStatus.NEW },
    });
    return { count };
  }

  /** Al abrir una solicitud nueva pasa a "Vista" y baja el contador */
  async findOne(id: string) {
    const found = await this.prisma.webQuoteRequest.findUnique({
      where: { id },
      include: DETAIL_INCLUDE,
    });
    if (!found) throw new NotFoundException('Solicitud no encontrada.');
    if (found.status !== WebQuoteStatus.NEW) return found;

    return this.prisma.webQuoteRequest.update({
      where: { id },
      data: { status: WebQuoteStatus.SEEN, seenAt: new Date() },
      include: DETAIL_INCLUDE,
    });
  }

  async updateStatus(id: string, status: WebQuoteStatus) {
    const exists = await this.prisma.webQuoteRequest.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!exists) throw new NotFoundException('Solicitud no encontrada.');
    return this.prisma.webQuoteRequest.update({
      where: { id },
      data: {
        status,
        ...(status === WebQuoteStatus.NEW ? { seenAt: null } : { seenAt: new Date() }),
      },
      include: DETAIL_INCLUDE,
    });
  }
}
