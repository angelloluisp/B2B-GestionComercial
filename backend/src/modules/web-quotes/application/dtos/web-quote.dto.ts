import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  Equals,
  IsArray,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { WebQuoteStatus } from '@prisma/client';

export class WebQuoteItemDto {
  @IsOptional()
  @IsUUID()
  productId?: string;

  /** Solo se usa cuando el cliente escribe un producto que no está en el catálogo */
  @IsOptional()
  @IsString()
  @MaxLength(255)
  productName?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(99999)
  quantity!: number;
}

export class CreateWebQuoteDto {
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  fullName!: string;

  @IsString()
  @Matches(/^[0-9+()\s-]{7,20}$/, { message: 'Teléfono inválido.' })
  phone!: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(180)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(180)
  company?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  message?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => WebQuoteItemDto)
  items!: WebQuoteItemDto[];

  /** Consentimiento expreso de tratamiento de datos (Ley 29733) */
  @Equals(true, { message: 'Debes aceptar la política de privacidad.' })
  acceptPrivacy!: boolean;

  /** Campo trampa anti-bots: un usuario real nunca lo llena */
  @IsOptional()
  @IsString()
  website?: string;
}

export class QueryWebQuotesDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  query?: string;

  @IsOptional()
  @IsEnum(WebQuoteStatus)
  status?: WebQuoteStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}

export class UpdateWebQuoteStatusDto {
  @IsEnum(WebQuoteStatus)
  status!: WebQuoteStatus;
}
