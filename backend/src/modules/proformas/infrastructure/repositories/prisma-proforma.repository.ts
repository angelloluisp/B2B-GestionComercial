// backend/src/modules/proformas/infrastructure/repositories/prisma-proforma.repository.ts
import { ConflictException, Injectable } from '@nestjs/common';
import type { ProformaStatus } from '@prisma/client';
import { PrismaService } from '../../../../core/prisma/prisma.service.js';
import type {
    IProformaRepository,
    ProformaWithDetails,
    CreateProformaData,
    ChangeStatusData,
    SearchProformaFilters,
} from '../../domain/repositories/proforma.repository.interface.js';
import type { Prisma } from '@prisma/client';
import { nextSequence } from '../../../../core/sequence/next-sequence.js';

@Injectable()
export class PrismaProformaRepository implements IProformaRepository {
    constructor(private readonly prisma: PrismaService) { }

    private readonly defaultIncludes = {
        customer: true,
        seller: {
            select: { id: true, email: true, role: true },
        },
        details: {
            include: {
                product: {
                    include: {
                        stocks: {
                            include: { supplier: true }
                        }
                    }
                }
            }
        },
        statusLogs: {
            include: {
                changedBy: {
                    select: { email: true },
                },
            },
            orderBy: { createdAt: 'desc' as const },
        },
    };

    async findById(id: string): Promise<ProformaWithDetails | null> {
        const result = await this.prisma.proforma.findUnique({
            where: { id },
            include: this.defaultIncludes,
        });
        return result as unknown as ProformaWithDetails | null;
    }

    async findPage(
        q: { page: number; pageSize: number; search?: string; status?: ProformaStatus; tier3?: boolean },
        sellerId?: string,
    ): Promise<{ items: ProformaWithDetails[]; total: number }> {
        const search = q.search?.trim();
        const where: Prisma.ProformaWhereInput = {
            ...(sellerId && { sellerId }),
            ...(q.status && { status: q.status }),
            ...(q.tier3 && { details: { some: { priceTier: 3 } } }),
            ...(search && {
                OR: [
                    { code: { contains: search, mode: 'insensitive' } },
                    { customer: { name: { contains: search, mode: 'insensitive' } } },
                    { customer: { documentNumber: { contains: search } } },
                ],
            }),
        };
        const [items, total] = await this.prisma.$transaction([
            this.prisma.proforma.findMany({
                where,
                include: { customer: true, seller: { select: { id: true, email: true, role: true } }, details: { include: { product: true } } },
                orderBy: { createdAt: 'desc' },
                skip: (q.page - 1) * q.pageSize,
                take: q.pageSize,
            }),
            this.prisma.proforma.count({ where }),
        ]);
        return { items: items as unknown as ProformaWithDetails[], total };
    }

    /** Conteos y monto sobre TODAS las proformas del alcance del usuario */
    async summary(sellerId?: string) {
        const where: Prisma.ProformaWhereInput = sellerId ? { sellerId } : {};
        const [groups, sum] = await Promise.all([
            this.prisma.proforma.groupBy({ by: ['status'], where, _count: { _all: true } }),
            this.prisma.proforma.aggregate({ where, _sum: { totalAmount: true } }),
        ]);
        const by = Object.fromEntries(groups.map((g) => [g.status, g._count._all])) as Record<string, number>;
        return {
            total: groups.reduce((a, g) => a + g._count._all, 0),
            approved: by['APPROVED'] ?? 0,
            pendingApproval: by['PENDING_APPROVAL'] ?? 0,
            rejected: by['REJECTED'] ?? 0,
            totalAmount: Number(sum._sum.totalAmount ?? 0),
        };
    }

    async findAll(filters: SearchProformaFilters): Promise<ProformaWithDetails[]> {
        const where: Prisma.ProformaWhereInput = {
            ...(filters.customerId && { customerId: filters.customerId }),
            ...(filters.sellerId && { sellerId: filters.sellerId }),
            ...(filters.status && { status: filters.status }),
        };

        const results = await this.prisma.proforma.findMany({
            where,
            include: this.defaultIncludes,
            orderBy: { createdAt: 'desc' },
        });

        return results as unknown as ProformaWithDetails[];
    }

    async create(data: CreateProformaData): Promise<ProformaWithDetails> {
        return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            const proforma = await tx.proforma.create({
                data: {
                    code: data.code,
                    customerId: data.customerId,
                    sellerId: data.sellerId,
                    totalAmount: data.totalAmount,
                    status: data.status,
                    expiresAt: data.expiresAt,
                    details: {
                        create: data.details.map((d) => ({
                            productId: d.productId,
                            supplierId: d.supplierId,
                            quantity: d.quantity,
                            unitPrice: d.unitPrice,
                            priceTier: d.priceTier,
                            subtotal: d.subtotal,
                        })),
                    },
                    statusLogs: {
                        create: {
                            status: data.status,
                            changedById: data.sellerId,
                            reason: 'Creación inicial de proforma',
                        },
                    },
                },
                include: this.defaultIncludes,
            });
            return proforma as unknown as ProformaWithDetails;
        });
    }

    async changeStatus(id: string, data: ChangeStatusData): Promise<ProformaWithDetails> {
        return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            if (data.expectedFrom) {
                const claimed = await tx.proforma.updateMany({
                    where: { id, status: { in: data.expectedFrom } },
                    data: { status: data.status },
                });
                if (claimed.count !== 1) {
                    throw new ConflictException('La proforma cambió de estado mientras se procesaba. Actualice e intente de nuevo.');
                }
            }
            const proforma = await tx.proforma.update({
                where: { id },
                data: {
                    status: data.status,
                    statusLogs: {
                        create: {
                            status: data.status,
                            changedById: data.changedById,
                            reason: data.reason,
                        },
                    },
                },
                include: this.defaultIncludes,
            });
            return proforma as unknown as ProformaWithDetails;
        });
    }

    async getNextSequenceCode(): Promise<string> {
        const currentYear = new Date().getFullYear();
        const prefix = `PROF-${currentYear}-`;

        // Busca la proforma con el código más alto del año en curso
        const lastProforma = await this.prisma.proforma.findFirst({
            where: { code: { startsWith: prefix } },
            orderBy: { code: 'desc' },
            select: { code: true },
        });

        const lastNumber = Number(lastProforma?.code.split('-').pop()) || 0;
        const nextNumber = await nextSequence(this.prisma, `PROF-${currentYear}`, lastNumber);

        return `${prefix}${nextNumber.toString().padStart(4, '0')}`;
    }
}