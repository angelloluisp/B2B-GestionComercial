// backend/src/modules/proformas/application/services/proformas.service.ts
import { toPage } from '../../../../core/pagination/page.js';
import {
  Injectable,
  Inject,
  Optional,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import type {
  IProformaRepository,
  ProformaWithDetails,
  SearchProformaFilters,
} from '../../domain/repositories/proforma.repository.interface.js';
import { PROFORMA_REPOSITORY } from '../../domain/repositories/proforma.repository.interface.js';
import { CreateProformaDto } from '../dtos/create-proforma.dto.js';
import { ProformaStatus } from '@prisma/client';
import { ProformaPdfService } from './proforma-pdf.service.js';
import { PrismaService } from '../../../../core/prisma/prisma.service.js';
import { PricingCalculatorService } from '../../../../core/pricing/pricing-calculator.service.js';

@Injectable()
export class ProformaService {
  private readonly TTL_HOURS = 48;

  constructor(
    @Inject(PROFORMA_REPOSITORY)
    private readonly proformaRepository: IProformaRepository,
    private readonly proformaPdfService: ProformaPdfService,
    private readonly prisma: PrismaService,
    @Optional() private readonly pricingCalculator?: PricingCalculatorService,
  ) {}

  async create(
    sellerId: string,
    dto: CreateProformaDto,
  ): Promise<ProformaWithDetails> {
    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException(
        'La proforma debe incluir al menos un producto.',
      );
    }

    const calculator =
      this.pricingCalculator ?? new PricingCalculatorService(this.prisma);

    const {
      items: pricedItems,
      grandTotal: totalAmount,
      hasTier3: requiresApproval,
    } = await calculator.calculateItemsPricing(dto.items, {
      missingProductAsNotFound: true,
    });

    const details = pricedItems.map((item) => ({
      productId: item.productId,
      supplierId: item.supplierId,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      priceTier: item.priceTier,
      subtotal: item.subtotal,
    }));

    const status = requiresApproval
      ? ProformaStatus.PENDING_APPROVAL
      : ProformaStatus.PENDING;
    const code = await this.proformaRepository.getNextSequenceCode();

    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + this.TTL_HOURS);

    return this.proformaRepository.create({
      code,
      customerId: dto.customerId,
      sellerId,
      totalAmount,
      status,
      expiresAt,
      details,
    });
  }

  async approve(id: string, managerId: string): Promise<ProformaWithDetails> {
    const proforma = await this.proformaRepository.findById(id);
    if (!proforma) {
      throw new NotFoundException('Proforma no encontrada');
    }

    if (proforma.status !== ProformaStatus.PENDING_APPROVAL) {
      throw new BadRequestException(
        'La proforma no está pendiente de aprobación',
      );
    }

    if (new Date(proforma.expiresAt) < new Date()) {
      throw new BadRequestException(
        'La proforma está vencida (vigencia de 48 horas); no puede aprobarse.',
      );
    }

    return this.proformaRepository.changeStatus(id, {
      status: ProformaStatus.APPROVED,
      changedById: managerId,
      expectedFrom: [ProformaStatus.PENDING_APPROVAL],
      reason: 'Aprobación gerencial de Precio 3',
    });
  }

  async reject(
    id: string,
    managerId: string,
    reason: string,
  ): Promise<ProformaWithDetails> {
    const proforma = await this.proformaRepository.findById(id);
    if (!proforma) {
      throw new NotFoundException('Proforma no encontrada');
    }

    if (proforma.status !== ProformaStatus.PENDING_APPROVAL) {
      throw new BadRequestException(
        'La proforma no se encuentra en PENDING_APPROVAL',
      );
    }

    return this.proformaRepository.changeStatus(id, {
      status: ProformaStatus.REJECTED,
      changedById: managerId,
      expectedFrom: [ProformaStatus.PENDING_APPROVAL],
      reason: reason || 'Operación descartada por desistimiento en mostrador.',
    });
  }

  async findById(id: string): Promise<ProformaWithDetails> {
    const proforma = await this.proformaRepository.findById(id);
    if (!proforma) {
      throw new NotFoundException('Proforma no encontrada');
    }
    return proforma;
  }

  async findPage(
    q: { page: number; pageSize: number; search?: string; status?: ProformaStatus; tier3?: boolean },
    sellerId?: string,
  ) {
    const { items, total } = await this.proformaRepository.findPage(q, sellerId);
    return toPage(items, total, q);
  }

  summary(sellerId?: string) {
    return this.proformaRepository.summary(sellerId);
  }

  async findAll(
    filters: SearchProformaFilters,
  ): Promise<ProformaWithDetails[]> {
    return this.proformaRepository.findAll(filters);
  }

  async generatePdf(id: string): Promise<{ buffer: Buffer; fileName: string }> {
    const proforma = await this.findById(id);

    const pdfData = {
      code: proforma.code,
      createdAt: proforma.createdAt,
      expiresAt: proforma.expiresAt,
      customer: {
        name: proforma.customer?.name ?? 'Cliente Desconocido',
        documentNumber: proforma.customer?.documentNumber ?? '-',
        phone: proforma.customer?.phone ?? undefined,
        email: proforma.customer?.email ?? undefined,
        address: proforma.customer?.address ?? undefined,
      },
      seller: {
        email: proforma.seller?.email ?? '-',
      },
      details: (proforma.details ?? []).map((d) => ({
        productName: d.product?.name ?? 'Repuesto',
        internalCode: d.product?.internalCode ?? '-',
        quantity: d.quantity,
        unitPrice: Number(d.unitPrice),
        priceTier: d.priceTier,
        subtotal: Number(d.subtotal),
      })),
      totalAmount: Number(proforma.totalAmount),
    };

    const buffer = await this.proformaPdfService.generate(pdfData);
    return {
      buffer,
      fileName: `${proforma.code}.pdf`,
    };
  }

  async cancelProforma(
    id: string,
    userId: string,
    reason?: string,
  ): Promise<ProformaWithDetails> {
    const proforma = await this.proformaRepository.findById(id);

    if (!proforma) {
      throw new NotFoundException('Proforma no encontrada.');
    }

    if (proforma.status === ProformaStatus.CONVERTED) {
      throw new BadRequestException(
        'No se puede cancelar una proforma que ya fue cobrada y convertida a venta.',
      );
    }

    if (
      proforma.status !== ProformaStatus.PENDING_APPROVAL &&
      proforma.status !== ProformaStatus.APPROVED &&
      proforma.status !== ProformaStatus.PENDING
    ) {
      throw new BadRequestException(
        'La proforma no se puede cancelar en su estado actual.',
      );
    }

    return this.proformaRepository.changeStatus(id, {
      status: ProformaStatus.REJECTED,
      changedById: userId,
      expectedFrom: [ProformaStatus.PENDING, ProformaStatus.PENDING_APPROVAL, ProformaStatus.APPROVED],
      reason:
        reason || 'Operación descartada por desistimiento del cliente en caja.',
    });
  }
}
