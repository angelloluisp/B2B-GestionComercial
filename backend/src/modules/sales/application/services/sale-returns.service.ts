import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service.js';
import { Prisma, ReturnCondition } from '@prisma/client';
import { historyEnabled, recordStockChange } from '../../../../core/history/change-recorder.js';
import type { CreateSaleReturnDto } from '../dtos/create-sale-return.dto.js';
import {
  nextSequence,
  formatCode,
} from '../../../../core/sequence/next-sequence.js';

@Injectable()
export class SaleReturnsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(sellerId?: string) {
    return this.prisma.saleReturn.findMany({
      ...(sellerId ? { where: { sale: { sellerId } } } : {}),
      orderBy: { createdAt: 'desc' },
      include: {
        sale: {
          select: {
            id: true,
            code: true,
            invoice: { select: { fullCode: true, type: true } },
          },
        },
        customer: { select: { id: true, name: true, documentNumber: true } },
        processedBy: { select: { id: true, email: true } },
        items: {
          include: {
            product: { select: { id: true, internalCode: true, name: true } },
            supplier: { select: { id: true, name: true } },
          },
        },
        voucher: true,
      },
    });
  }

  async findActiveVouchers(customerId?: string) {
    return this.prisma.creditVoucher.findMany({
      where: {
        status: 'ACTIVE',
        expiresAt: { gt: new Date() },
        ...(customerId ? { customerId } : {}),
      },
      include: {
        customer: { select: { id: true, name: true, documentNumber: true } },
        saleReturn: { select: { id: true, code: true, reason: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async redeemVoucher(code: string, saleId?: string) {
    const voucher = await this.prisma.creditVoucher.findUnique({
      where: { code: code.trim().toUpperCase() },
    });

    if (!voucher) {
      throw new NotFoundException(`El vale ${code} no existe.`);
    }
    if (voucher.status !== 'ACTIVE') {
      throw new BadRequestException(
        `El vale ${code} ya fue utilizado o expiró.`,
      );
    }
    if (voucher.expiresAt < new Date()) {
      await this.prisma.creditVoucher.update({
        where: { id: voucher.id },
        data: { status: 'EXPIRED' },
      });
      throw new BadRequestException(`El vale ${code} se encuentra vencido.`);
    }

    const claimed = await this.prisma.creditVoucher.updateMany({
      where: { id: voucher.id, status: 'ACTIVE' },
      data: {
        status: 'REDEEMED',
        redeemedAt: new Date(),
        ...(saleId ? { redeemedSaleId: saleId } : {}),
      },
    });
    if (claimed.count !== 1) {
      throw new ConflictException(`El vale ${code} ya fue utilizado.`);
    }
    return this.prisma.creditVoucher.findUnique({ where: { id: voucher.id } });
  }

  async createReturn(saleId: string, dto: CreateSaleReturnDto, userId: string) {
    return this.executeCreateReturnTx(saleId, dto, userId);
  }

  private async executeCreateReturnTx(
    saleId: string,
    dto: CreateSaleReturnDto,
    userId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      // Bloquea la venta: devoluciones y anulaciones simultáneas hacen cola
      await tx.$queryRaw`SELECT id FROM "Sale" WHERE id = ${saleId}::uuid FOR UPDATE`;

      const sale = await tx.sale.findUnique({
        where: { id: saleId },
        include: {
          details: { include: { product: true } },
          returns: { include: { items: true } },
        },
      });

      if (!sale) {
        throw new NotFoundException('La venta original no existe.');
      }

      if (sale.notes?.includes('[ANULADA]')) {
        throw new BadRequestException(
          'No se pueden registrar devoluciones sobre una venta anulada.',
        );
      }

      // Calcular cantidades ya devueltas previamente por producto+proveedor
      const alreadyReturnedMap = new Map<string, number>();
      for (const prevReturn of sale.returns) {
        for (const retItem of prevReturn.items) {
          const key = `${retItem.productId}_${retItem.supplierId}`;
          alreadyReturnedMap.set(
            key,
            (alreadyReturnedMap.get(key) ?? 0) + retItem.quantity,
          );
        }
      }

      let totalRefund = 0;
      const preparedItems: Array<{
        productId: string;
        supplierId: string;
        quantity: number;
        unitPrice: number;
        subtotal: number;
        condition: ReturnCondition;
      }> = [];

      // Sumar las líneas repetidas ANTES de validar las cantidades
      const requested = new Map<string, (typeof dto.items)[number]>();
      for (const item of dto.items) {
        const key = `${item.productId}_${item.supplierId}`;
        const quantity = (requested.get(key)?.quantity ?? 0) + item.quantity;
        requested.set(key, { ...item, quantity });
      }

      for (const [key, reqItem] of requested) {
        const soldDetails = sale.details.filter(
          (d) =>
            d.productId === reqItem.productId &&
            d.supplierId === reqItem.supplierId,
        );

        if (soldDetails.length === 0) {
          throw new BadRequestException(
            'Uno de los productos seleccionados no pertenece a esta venta o proveedor.',
          );
        }

        const soldQuantity = soldDetails.reduce((a, d) => a + d.quantity, 0);
        const soldAmount = soldDetails.reduce(
          (a, d) => a + Number(d.unitPrice) * d.quantity,
          0,
        );
        const previouslyReturned = alreadyReturnedMap.get(key) ?? 0;
        const maxReturnable = soldQuantity - previouslyReturned;

        if (reqItem.quantity > maxReturnable) {
          throw new BadRequestException(
            `Cantidad excedida para "${soldDetails[0].product.name}". Máximo devolvible: ${maxReturnable} u.`,
          );
        }

        const unitPrice = Number((soldAmount / soldQuantity).toFixed(2));
        const subtotal = Number((unitPrice * reqItem.quantity).toFixed(2));
        totalRefund = Number((totalRefund + subtotal).toFixed(2));

        preparedItems.push({
          productId: reqItem.productId,
          supplierId: reqItem.supplierId,
          quantity: reqItem.quantity,
          unitPrice,
          subtotal,
          condition: dto.condition,
        });

        // Actualizar inventario según condición:
        // GOOD_CONDITION -> stock vendible | DEFECTIVE -> guaranteeStock
        if (dto.condition === ReturnCondition.GOOD_CONDITION) {
          await tx.supplierProductStock.updateMany({
            where: {
              productId: reqItem.productId,
              supplierId: reqItem.supplierId,
            },
            data: { stock: { increment: reqItem.quantity } },
          });
          if (historyEnabled()) {
            const after = await tx.supplierProductStock.findFirst({
              where: { productId: reqItem.productId, supplierId: reqItem.supplierId },
              select: { stock: true },
            });
            if (after) {
              await recordStockChange(tx, reqItem.productId, reqItem.supplierId, after.stock - reqItem.quantity, after.stock, {
                userId,
                source: 'RETURN',
              });
            }
          }
        } else {
          await tx.supplierProductStock.updateMany({
            where: {
              productId: reqItem.productId,
              supplierId: reqItem.supplierId,
            },
            data: { guaranteeStock: { increment: reqItem.quantity } },
          });
        }
      }

      const year = new Date().getFullYear();
      const returnCode = formatCode(
        `DEV-${year}`,
        await nextSequence(tx, `DEV-${year}`),
        4,
      );

      const shouldGenerateVoucher = dto.generateVoucher ?? true;

      const createdReturn = await tx.saleReturn.create({
        data: {
          code: returnCode,
          saleId: sale.id,
          customerId: sale.customerId,
          processedById: userId,
          condition: dto.condition,
          reason: dto.reason.trim(),
          totalRefund: new Prisma.Decimal(totalRefund),
          items: {
            create: preparedItems.map((i) => ({
              productId: i.productId,
              supplierId: i.supplierId,
              quantity: i.quantity,
              unitPrice: new Prisma.Decimal(i.unitPrice),
              subtotal: new Prisma.Decimal(i.subtotal),
              condition: i.condition,
            })),
          },
        },
        include: {
          items: {
            include: {
              product: { select: { internalCode: true, name: true } },
              supplier: { select: { name: true } },
            },
          },
          customer: { select: { id: true, name: true, documentNumber: true } },
        },
      });

      let createdVoucher = null;
      if (shouldGenerateVoucher && totalRefund > 0) {
        const voucherCode = formatCode(
          `VALE-${year}`,
          await nextSequence(tx, `VALE-${year}`),
          4,
        );
        const expiresAt = new Date();
        expiresAt.setDate(expiresAt.getDate() + 90); // Vigencia 90 días

        createdVoucher = await tx.creditVoucher.create({
          data: {
            code: voucherCode,
            saleReturnId: createdReturn.id,
            customerId: sale.customerId,
            amount: new Prisma.Decimal(totalRefund),
            expiresAt,
          },
        });
      }

      return {
        ...createdReturn,
        voucher: createdVoucher,
      };
    });
  }
}
