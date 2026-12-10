// src/modules/auth/infrastructure/strategies/jwt.strategy.ts
import { Injectable, UnauthorizedException, Optional } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ConfigService } from '@nestjs/config';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { JwtPayload } from '../../application/services/auth.service.js';
import { PrismaService } from '../../../../core/prisma/prisma.service.js';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() configService?: ConfigService,
  ) {
    const secret = (
      configService?.get<string>('JWT_SECRET') ?? process.env['JWT_SECRET']
    )?.trim();

    if (!secret || secret.length < 32) {
      throw new Error(
        'FATAL: La variable de entorno JWT_SECRET es obligatoria y debe tener al menos 32 caracteres.',
      );
    }

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  async validate(payload: JwtPayload): Promise<JwtPayload> {
    const userId = payload.sub || (payload as any).id;

    if (!userId) {
      throw new UnauthorizedException(
        'Token inválido: identificador de usuario ausente.',
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        isActive: true,
        tokenVersion: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException(
        'El usuario asociado al token no existe.',
      );
    }

    if (!user.isActive) {
      throw new UnauthorizedException(
        'La cuenta de usuario ha sido desactivada.',
      );
    }

    if ((payload.ver ?? 0) !== (user.tokenVersion ?? 0)) {
      throw new UnauthorizedException(
        'La sesión ya no es válida. Inicie sesión nuevamente.',
      );
    }

    return {
      ...payload,
      role: user.role,
    };
  }
}
