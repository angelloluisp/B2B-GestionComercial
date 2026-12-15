// backend/src/modules/customers/infrastructure/repositories/prisma-customer.repository.ts
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../core/prisma/prisma.service.js';
import type {
  ICustomerRepository,
  CreateCustomerData,
  UpdateCustomerData,
} from '../../domain/repositories/customer.repository.interface.js';
import { CustomerEntity } from '../../domain/entities/customer.entity.js';

@Injectable()
export class PrismaCustomerRepository implements ICustomerRepository {
  constructor(private readonly prisma: PrismaService) { }

  async findById(id: string): Promise<CustomerEntity | null> {
    const record = await this.prisma.customer.findUnique({
      where: { id },
    });
    return record ? new CustomerEntity(record) : null;
  }

  async findByDocumentNumber(documentNumber: string): Promise<CustomerEntity | null> {
    const record = await this.prisma.customer.findUnique({
      where: { documentNumber },
    });
    return record ? new CustomerEntity(record) : null;
  }

  async search(query: string, limit = 10): Promise<CustomerEntity[]> {
    const trimmed = (query || '').trim();

    const where: Prisma.CustomerWhereInput = trimmed
      ? {
        OR: [
          { documentNumber: { contains: trimmed, mode: 'insensitive' } },
          { name: { contains: trimmed, mode: 'insensitive' } },
        ],
      }
      : {};

    const records = await this.prisma.customer.findMany({
      where,
      take: limit,
      orderBy: trimmed ? { name: 'asc' } : { createdAt: 'desc' },
    });

    return records.map((record) => new CustomerEntity(record));
  }

  async findPage(q: { page: number; pageSize: number; search?: string }): Promise<{ items: CustomerEntity[]; total: number }> {
    const search = q.search?.trim();
    const where: Prisma.CustomerWhereInput = search
      ? {
          OR: [
            { documentNumber: { contains: search, mode: 'insensitive' } },
            { name: { contains: search, mode: 'insensitive' } },
            { email: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {};
    const [records, total] = await this.prisma.$transaction([
      this.prisma.customer.findMany({
        where,
        orderBy: search ? { name: 'asc' } : { createdAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.customer.count({ where }),
    ]);
    return { items: records.map((r) => new CustomerEntity(r)), total };
  }

  async create(data: CreateCustomerData): Promise<CustomerEntity> {
    const created = await this.prisma.customer.create({
      data: {
        type: data.type,
        documentNumber: data.documentNumber,
        name: data.name,
        email: data.email,
        phone: data.phone,
        address: data.address,
      },
    });
    return new CustomerEntity(created);
  }

  async update(id: string, data: UpdateCustomerData): Promise<CustomerEntity> {
    const updated = await this.prisma.customer.update({
      where: { id },
      data,
    });
    return new CustomerEntity(updated);
  }

  async countProformas(customerId: string): Promise<number> {
    return this.prisma.proforma.count({
      where: { customerId },
    });
  }

  async delete(id: string): Promise<void> {
    await this.prisma.customer.delete({
      where: { id },
    });
  }
}