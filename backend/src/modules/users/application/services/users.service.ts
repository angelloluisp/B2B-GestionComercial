import { Injectable, NotFoundException, ConflictException, Logger } from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service.js';
import { CreateUserDto } from '../dtos/create-user.dto.js';
import { UpdateUserDto } from '../dtos/update-user.dto.js';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { hashToken } from '../../../../core/security/hash-token.js';
import { MailService } from '../../../../core/mail/mail.service.js';

@Injectable()
export class UsersService {
    private readonly logger = new Logger(UsersService.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly mailService: MailService,
    ) { }

    /** Envía el enlace por correo. Solo en desarrollo lo muestra en consola. */
    private async deliverLink(email: string, token: string) {
        try {
            await this.mailService.sendPasswordResetEmail(email, token);
        } catch {
            this.logger.error(`No se pudo enviar el correo de acceso a ${email}`);
        }
        if (process.env['NODE_ENV'] !== 'production') {
            const base = (process.env['FRONTEND_URL'] || 'http://localhost:4200').replace(/\/$/, '');
            this.logger.log(`[SOLO DESARROLLO] ${base}/reset-password?token=${token}`);
        }
    }

    async findAll() {
        return this.prisma.user.findMany({
            select: {
                id: true,
                email: true,
                role: true,
                isActive: true,
                profile: true,
                createdAt: true,
                updatedAt: true,
            },
            orderBy: { createdAt: 'desc' },
        });
    }

    async findById(id: string) {
        const user = await this.prisma.user.findUnique({
            where: { id },
            select: {
                id: true,
                email: true,
                role: true,
                isActive: true,
                profile: true,
                createdAt: true,
                updatedAt: true,
            },
        });

        if (!user) {
            throw new NotFoundException(`Usuario con ID ${id} no encontrado`);
        }
        return user;
    }

    async create(dto: CreateUserDto) {
        const emailClean = dto.email.toLowerCase().trim();

        const existing = await this.prisma.user.findUnique({
            where: { email: emailClean },
        });

        if (existing) {
            throw new ConflictException(`El correo ${dto.email} ya está registrado`);
        }

        // Contraseña inicial aleatoria (no conocida por nadie)
        const temporarySecret = crypto.randomBytes(24).toString('hex');
        const passwordHash = await bcrypt.hash(temporarySecret, 10);

        const user = await this.prisma.user.create({
            data: {
                email: emailClean,
                passwordHash,
                role: dto.role,
                isActive: true,
            },
            select: {
                id: true,
                email: true,
                role: true,
                isActive: true,
                profile: true,
                createdAt: true,
            },
        });

        // Crear token de activación e invitación (válido por 24 horas)
        const token = crypto.randomBytes(32).toString('hex');
        const expiresAt = new Date();
        expiresAt.setHours(expiresAt.getHours() + 24);

        await this.prisma.passwordResetToken.create({
            data: {
                token: hashToken(token),
                userId: user.id,
                expiresAt,
            },
        });

        await this.deliverLink(user.email, token);

        return user;
    }

    async update(id: string, dto: UpdateUserDto, currentUserId?: string) {
        await this.findById(id);

        // Evita que el administrador se quede fuera del sistema
        if (id === currentUserId && (dto.isActive === false || (dto.role && dto.role !== 'ADMIN'))) {
            throw new ConflictException('No puedes desactivar ni quitar el rol de administrador a tu propia cuenta.');
        }

        if (dto.email) {
            const emailClean = dto.email.toLowerCase().trim();
            const existing = await this.prisma.user.findUnique({
                where: { email: emailClean },
            });
            if (existing && existing.id !== id) {
                throw new ConflictException(`El correo ${dto.email} ya está en uso`);
            }
        }

        return this.prisma.user.update({
            where: { id },
            data: {
                ...(dto.email && { email: dto.email.toLowerCase().trim() }),
                ...(dto.role && { role: dto.role }),
                ...(dto.isActive !== undefined && { isActive: dto.isActive }),
                ...(dto.password && {
                    passwordHash: await bcrypt.hash(dto.password, 10),
                    tokenVersion: { increment: 1 },
                }),
            },
            select: {
                id: true,
                email: true,
                role: true,
                isActive: true,
                profile: true,
                updatedAt: true,
            },
        });
    }

    async toggleStatus(id: string, currentUserId?: string) {
        if (currentUserId && id === currentUserId) {
            throw new ConflictException('No puedes desactivar tu propia cuenta de administrador.');
        }

        const user = await this.findById(id);
        return this.prisma.user.update({
            where: { id },
            data: { isActive: !user.isActive },
            select: { id: true, email: true, role: true, isActive: true },
        });
    }

    async sendPasswordReset(id: string) {
        const user = await this.findById(id);

        const token = crypto.randomBytes(32).toString('hex');
        const expiresAt = new Date();
        expiresAt.setHours(expiresAt.getHours() + 24);

        await this.prisma.passwordResetToken.create({
            data: {
                token: hashToken(token),
                userId: user.id,
                expiresAt,
            },
        });

        await this.deliverLink(user.email, token);

        return { message: `Enlace de restablecimiento generado para ${user.email}` };
    }
}