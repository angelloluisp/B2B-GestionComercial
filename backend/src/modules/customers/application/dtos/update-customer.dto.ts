// backend/src/modules/customers/application/dtos/update-customer.dto.ts
import { IsEnum, IsOptional, IsString, MaxLength, ValidateIf, Validate, IsEmail } from 'class-validator';
import { DocumentNumberConstraint } from './document-number.validator.js';
import { CustomerType } from '@prisma/client';

export class UpdateCustomerDto {
  @IsEnum(CustomerType)
  @IsOptional()
  type?: CustomerType;

  @IsString()
  @IsOptional()
  @MaxLength(20)
  @Validate(DocumentNumberConstraint)
  documentNumber?: string;

  @IsString()
  @IsOptional()
  @MaxLength(255)
  name?: string;

  @IsString()
  @IsOptional()
  @MaxLength(255)
  @ValidateIf((o: { email?: string }) => Boolean(o.email))
  @IsEmail({}, { message: 'El correo no es válido' })
  email?: string;

  @IsString()
  @IsOptional()
  @MaxLength(20)
  phone?: string;

  @IsString()
  @IsOptional()
  address?: string;
}