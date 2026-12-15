import { type PageParams, toPage } from '../../../../core/pagination/page.js';
import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service.js';
import type {
  CreateProspectDto,
  UpdateProspectDto,
  ConvertProspectDto,
} from '../dtos/prospect.dto.js';

@Injectable()
export class ProspectsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query?: string) {
    const q = query?.trim();
    return this.prisma.workshopProspect.findMany({
      where: q
        ? {
            OR: [
              { firstName: { contains: q, mode: 'insensitive' } },
              { lastName: { contains: q, mode: 'insensitive' } },
              { phone: { contains: q, mode: 'insensitive' } },
              { workshopName: { contains: q, mode: 'insensitive' } },
              { location: { contains: q, mode: 'insensitive' } },
            ],
          }
        : undefined,
      include: {
        createdBy: {
          select: { id: true, email: true },
        },
      },
      orderBy: [{ convertedAt: 'asc' }, { createdAt: 'desc' }],
    });
  }

  async findPage(q: PageParams) {
    const search = q.search?.trim();
    const where = search
      ? {
          OR: [
            { firstName: { contains: search, mode: 'insensitive' as const } },
            { lastName: { contains: search, mode: 'insensitive' as const } },
            { phone: { contains: search, mode: 'insensitive' as const } },
            { workshopName: { contains: search, mode: 'insensitive' as const } },
            { location: { contains: search, mode: 'insensitive' as const } },
          ],
        }
      : undefined;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.workshopProspect.findMany({
        where,
        include: { createdBy: { select: { id: true, email: true } } },
        orderBy: [{ convertedAt: 'asc' }, { createdAt: 'desc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.workshopProspect.count({ where }),
    ]);
    return toPage(items, total, q);
  }

  async create(dto: CreateProspectDto, userId: string) {
    return this.prisma.workshopProspect.create({
      data: {
        firstName: dto.firstName.trim(),
        lastName: dto.lastName.trim(),
        phone: dto.phone.trim(),
        workshopName: dto.workshopName?.trim() || null,
        location: dto.location.trim(),
        notes: dto.notes?.trim() || null,
        createdById: userId,
      },
      include: {
        createdBy: { select: { id: true, email: true } },
      },
    });
  }

  async update(id: string, dto: UpdateProspectDto) {
    const existing = await this.prisma.workshopProspect.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException('El prospecto no existe.');
    }

    return this.prisma.workshopProspect.update({
      where: { id },
      data: {
        ...(dto.firstName !== undefined && { firstName: dto.firstName.trim() }),
        ...(dto.lastName !== undefined && { lastName: dto.lastName.trim() }),
        ...(dto.phone !== undefined && { phone: dto.phone.trim() }),
        ...(dto.workshopName !== undefined && {
          workshopName: dto.workshopName.trim() || null,
        }),
        ...(dto.location !== undefined && { location: dto.location.trim() }),
        ...(dto.notes !== undefined && { notes: dto.notes.trim() || null }),
      },
      include: {
        createdBy: { select: { id: true, email: true } },
      },
    });
  }

  async convertToCustomer(id: string, dto: ConvertProspectDto) {
    const prospect = await this.prisma.workshopProspect.findUnique({
      where: { id },
    });
    if (!prospect) {
      throw new NotFoundException('El prospecto no existe.');
    }

    if (prospect.convertedCustomerId) {
      throw new BadRequestException(
        'Este prospecto ya fue convertido a cliente formal.',
      );
    }

    const doc = dto.documentNumber.trim();
    if (dto.type === 'NATURAL' && doc.length !== 8) {
      throw new BadRequestException('El DNI debe tener exactamente 8 dígitos.');
    }
    if (dto.type === 'BUSINESS' && doc.length !== 11) {
      throw new BadRequestException(
        'El RUC debe tener exactamente 11 dígitos.',
      );
    }

    const duplicateDoc = await this.prisma.customer.findUnique({
      where: { documentNumber: doc },
    });
    if (duplicateDoc) {
      throw new ConflictException(
        `Ya existe un cliente registrado con el documento ${doc}.`,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const customer = await tx.customer.create({
        data: {
          type: dto.type,
          documentNumber: doc,
          name: dto.name.trim(),
          phone: prospect.phone,
          email: dto.email?.trim() || null,
          address: dto.address?.trim() || prospect.location,
        },
      });

      const updatedProspect = await tx.workshopProspect.update({
        where: { id },
        data: {
          convertedCustomerId: customer.id,
          convertedAt: new Date(),
        },
      });

      return { prospect: updatedProspect, customer };
    });
  }

  async remove(id: string) {
    const existing = await this.prisma.workshopProspect.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException('El prospecto no existe.');
    }
    await this.prisma.workshopProspect.delete({ where: { id } });
    return { deleted: true };
  }
}
