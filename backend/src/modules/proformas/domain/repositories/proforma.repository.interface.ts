// backend/src/modules/proformas/domain/repositories/proforma.repository.interface.ts
import { Proforma, ProformaDetail, ProformaStatusLog, Customer, Product, ProformaStatus } from '@prisma/client';

export type ProformaDetailWithProduct = ProformaDetail & {
    product?: Product;
};

export type ProformaWithDetails = Proforma & {
    customer?: Customer;
    seller?: {
        id: string;
        email: string;
        role?: string;
    };
    details: ProformaDetailWithProduct[];
    statusLogs?: (ProformaStatusLog & {
        changedBy?: {
            email: string;
        };
    })[];
};

export interface CreateProformaItemData {
    productId: string;
    supplierId?: string;
    quantity: number;
    unitPrice: number;
    priceTier: number;
    subtotal: number;
}

export interface CreateProformaData {
    code: string;
    customerId: string;
    sellerId: string;
    totalAmount: number;
    status: ProformaStatus;
    expiresAt: Date;
    details: CreateProformaItemData[];
}

export interface ChangeStatusData {
    status: ProformaStatus;
    changedById: string;
    reason?: string;
    /** Estados desde los que se permite el cambio; evita pisar una conversión o aprobación simultánea */
    expectedFrom?: ProformaStatus[];
}

export interface SearchProformaFilters {
    customerId?: string;
    sellerId?: string;
    status?: ProformaStatus;
}

export const PROFORMA_REPOSITORY = Symbol('PROFORMA_REPOSITORY');

export interface IProformaRepository {
    findById(id: string): Promise<ProformaWithDetails | null>;
    findAll(filters: SearchProformaFilters): Promise<ProformaWithDetails[]>;
    findPage(
        q: { page: number; pageSize: number; search?: string; status?: ProformaStatus; tier3?: boolean },
        sellerId?: string,
    ): Promise<{ items: ProformaWithDetails[]; total: number }>;
    summary(sellerId?: string): Promise<{ total: number; approved: number; pendingApproval: number; rejected: number; totalAmount: number }>;
    create(data: CreateProformaData): Promise<ProformaWithDetails>;
    changeStatus(id: string, data: ChangeStatusData): Promise<ProformaWithDetails>;
    getNextSequenceCode(): Promise<string>;
}