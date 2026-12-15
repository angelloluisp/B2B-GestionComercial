import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

/** Una fila del archivo ya normalizada por el frontend; todo se vuelve a validar aquí */
export class BulkProductRowDto {
  @IsInt() @Min(1)
  row!: number; // Número de fila en el archivo, para reportar errores

  @IsOptional() @IsString() @MaxLength(60)
  internalCode?: string;

  @IsOptional() @IsString() @MaxLength(60)
  barcode?: string;

  @IsOptional() @IsString() @MaxLength(300)
  name?: string;

  @IsOptional() @IsString() @MaxLength(120)
  brand?: string;

  @IsOptional() @IsString() @MaxLength(120)
  category?: string;

  @IsOptional() @IsNumber() @Min(0) @Max(1_000_000)
  minStock?: number;

  @IsOptional() @IsBoolean()
  isTaxable?: boolean;

  @IsOptional() @IsNumber() @Min(0) @Max(10_000_000)
  price1?: number;

  @IsOptional() @IsNumber() @Min(0) @Max(10_000_000)
  price2?: number;

  @IsOptional() @IsNumber() @Min(0) @Max(10_000_000)
  price3?: number;

  @IsOptional() @IsString() @MaxLength(20)
  supplierRuc?: string;

  @IsOptional() @IsString() @MaxLength(100)
  supplierSku?: string;

  @IsOptional() @IsNumber() @Min(0) @Max(10_000_000)
  stock?: number;

  @IsOptional() @IsNumber() @Min(0) @Max(10_000_000)
  costPrice?: number;
}

export class BulkImportDto {
  /** true = solo valida y devuelve el reporte, sin guardar nada */
  @IsBoolean()
  dryRun!: boolean;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => BulkProductRowDto)
  rows!: BulkProductRowDto[];
}
