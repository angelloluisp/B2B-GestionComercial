import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service.js';
import { businessMetrics, type ReturnRow, type SaleRow } from './dashboard-metrics.js';
import { periodRange, type DashboardPeriod } from './dashboard-period.js';

const LIST_LIMIT = 20;
const ROTATION_DAYS = 30;

interface ReplenishRow {
  id: string;
  code: string;
  name: string;
  minStock: number;
  stock: number;
  suppliers: string;
}

/** El usuario no tiene nombre propio: se muestra la parte local del correo */
const sellerName = (email: string) => email.split('@')[0] ?? email;

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getBusinessSummary(period: DashboardPeriod, now = new Date()) {
    const range = periodRange(period, now);
    const since = new Date(
      Math.min(range.previousFrom.getTime(), range.chartFrom.getTime()),
    );

    const [sales, returns, vouchers, pendingApprovals, pendingInvoices, rejectedInvoices, stock] =
      await Promise.all([
        this.findSales(since),
        this.findReturns(since),
        this.prisma.creditVoucher.aggregate({
          where: { status: 'REDEEMED', redeemedAt: { gte: range.from } },
          _sum: { amount: true },
        }),
        this.prisma.proforma.count({ where: { status: 'PENDING_APPROVAL' } }),
        this.countInvoices('PENDING_TRANSMISSION'),
        this.countInvoices('REJECTED'),
        this.countStock(),
      ]);

    return {
      period,
      attention: {
        pendingApprovals,
        pendingInvoices,
        rejectedInvoices,
        toReplenish: stock.toReplenish,
      },
      redeemedVouchers: Number(vouchers._sum.amount ?? 0),
      ...businessMetrics(sales, returns, range),
    };
  }

  /** Vista de almacén: existencias y movimientos físicos, sin importes */
  async getInventorySummary(now = new Date()) {
    const rotationFrom = new Date(now.getTime() - ROTATION_DAYS * 24 * 60 * 60 * 1000);

    const [counts, replenish, guarantee, returns, sold] = await Promise.all([
      this.countStock(),
      this.prisma.$queryRaw<ReplenishRow[]>`
        SELECT p.id, p."internalCode" AS code, p.name, p."minStock" AS "minStock",
               COALESCE(SUM(s.stock), 0)::int AS stock,
               COALESCE(string_agg(DISTINCT v.name, ', '), '') AS suppliers
        FROM "Product" p
        LEFT JOIN "SupplierProductStock" s ON s."productId" = p.id
        LEFT JOIN "Supplier" v ON v.id = s."supplierId"
        WHERE p."isActive"
        GROUP BY p.id
        HAVING COALESCE(SUM(s.stock), 0) <= p."minStock"
        ORDER BY COALESCE(SUM(s.stock), 0) - p."minStock", p.name
        LIMIT ${LIST_LIMIT}`,
      this.prisma.supplierProductStock.findMany({
        where: { guaranteeStock: { gt: 0 } },
        orderBy: { updatedAt: 'desc' },
        take: LIST_LIMIT,
        select: {
          id: true,
          guaranteeStock: true,
          product: { select: { internalCode: true, name: true } },
          supplier: { select: { name: true } },
        },
      }),
      this.prisma.saleReturn.findMany({
        orderBy: { createdAt: 'desc' },
        take: 8,
        select: {
          code: true,
          createdAt: true,
          condition: true,
          reason: true,
          items: { select: { quantity: true, product: { select: { name: true } } } },
        },
      }),
      this.prisma.saleDetail.groupBy({
        by: ['productId'],
        where: {
          sale: {
            createdAt: { gte: rotationFrom },
            NOT: { invoice: { is: { status: 'ANULLED' } } },
          },
        },
        _sum: { quantity: true },
        orderBy: { _sum: { quantity: 'desc' } },
        take: 5,
      }),
    ]);

    const soldProducts = await this.prisma.product.findMany({
      where: { id: { in: sold.map((s) => s.productId) } },
      select: { id: true, internalCode: true, name: true, stocks: { select: { stock: true } } },
    });
    const productById = new Map(soldProducts.map((p) => [p.id, p]));

    return {
      counts,
      replenish: replenish.map((r) => ({
        ...r,
        // Reponer hasta el doble del mínimo
        suggested: Math.max(r.minStock * 2 - r.stock, 1),
      })),
      guarantee: guarantee.map((g) => ({
        id: g.id,
        code: g.product.internalCode,
        name: g.product.name,
        supplier: g.supplier.name,
        quantity: g.guaranteeStock,
      })),
      recentReturns: returns.map((r) => ({
        code: r.code,
        createdAt: r.createdAt,
        condition: r.condition,
        reason: r.reason,
        items: r.items.map((i) => ({ name: i.product.name, quantity: i.quantity })),
      })),
      topRotation: sold.flatMap((s) => {
        const product = productById.get(s.productId);
        if (!product) return [];
        return [
          {
            code: product.internalCode,
            name: product.name,
            units: s._sum.quantity ?? 0,
            stock: product.stocks.reduce((acc, st) => acc + st.stock, 0),
          },
        ];
      }),
    };
  }

  private countInvoices(status: 'PENDING_TRANSMISSION' | 'REJECTED') {
    return this.prisma.invoice.count({
      where: { status, type: { not: 'NOTA_VENTA' } },
    });
  }

  private async countStock() {
    const [row] = await this.prisma.$queryRaw<
      { toReplenish: number; outOfStock: number; guaranteeUnits: number }[]
    >`
      SELECT
        COUNT(*) FILTER (WHERE t.stock <= t."minStock")::int AS "toReplenish",
        COUNT(*) FILTER (WHERE t.stock = 0)::int AS "outOfStock",
        COALESCE(SUM(t.guarantee), 0)::int AS "guaranteeUnits"
      FROM (
        SELECT p."minStock",
               COALESCE(SUM(s.stock), 0) AS stock,
               COALESCE(SUM(s."guaranteeStock"), 0) AS guarantee
        FROM "Product" p
        LEFT JOIN "SupplierProductStock" s ON s."productId" = p.id
        WHERE p."isActive"
        GROUP BY p.id
      ) AS t`;
    return row ?? { toReplenish: 0, outOfStock: 0, guaranteeUnits: 0 };
  }

  private async findSales(since: Date): Promise<SaleRow[]> {
    const sales = await this.prisma.sale.findMany({
      where: {
        createdAt: { gte: since },
        NOT: { invoice: { is: { status: 'ANULLED' } } },
      },
      select: {
        createdAt: true,
        subtotal: true,
        totalAmount: true,
        seller: { select: { email: true } },
        details: {
          select: {
            productId: true,
            supplierId: true,
            quantity: true,
            subtotal: true,
            costPrice: true,
            product: { select: { name: true } },
          },
        },
        payments: { select: { method: true, amount: true } },
      },
    });

    return sales.map((s) => ({
      createdAt: s.createdAt,
      subtotal: Number(s.subtotal),
      totalAmount: Number(s.totalAmount),
      seller: sellerName(s.seller.email),
      details: s.details.map((d) => ({
        productId: d.productId,
        supplierId: d.supplierId,
        name: d.product.name,
        quantity: d.quantity,
        subtotal: Number(d.subtotal),
        costPrice: Number(d.costPrice),
      })),
      payments: s.payments.map((p) => ({ method: p.method, amount: Number(p.amount) })),
    }));
  }

  private async findReturns(since: Date): Promise<ReturnRow[]> {
    const returns = await this.prisma.saleReturn.findMany({
      where: { createdAt: { gte: since } },
      select: {
        createdAt: true,
        totalRefund: true,
        items: {
          select: {
            productId: true,
            supplierId: true,
            quantity: true,
            subtotal: true,
            product: { select: { name: true } },
          },
        },
        sale: {
          select: {
            seller: { select: { email: true } },
            details: { select: { productId: true, supplierId: true, costPrice: true } },
          },
        },
      },
    });

    return returns.map((r) => ({
      createdAt: r.createdAt,
      totalRefund: Number(r.totalRefund),
      seller: sellerName(r.sale.seller.email),
      items: r.items.map((i) => ({
        productId: i.productId,
        name: i.product.name,
        quantity: i.quantity,
        subtotal: Number(i.subtotal),
        unitCost: Number(
          r.sale.details.find(
            (d) => d.productId === i.productId && d.supplierId === i.supplierId,
          )?.costPrice ?? 0,
        ),
      })),
    }));
  }
}
