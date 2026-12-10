// backend/src/modules/customers/application/dtos/create-customer.dto.ts
import { IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength, ValidateIf, Validate, IsEmail } from 'class-validator';
import { DocumentNumberConstraint } from './document-number.validator.js';
import { CustomerType } from '@prisma/client';

export class CreateCustomerDto {
  @IsEnum(CustomerType, {
    message: 'El tipo de cliente debe ser NATURAL o BUSINESS',
  })
  @IsNotEmpty()
  type!: CustomerType;

  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  @Validate(DocumentNumberConstraint)
  documentNumber!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name!: string;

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