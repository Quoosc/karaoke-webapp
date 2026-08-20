import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsString,
  IsUUID,
  Length,
  Matches,
  ValidateNested,
} from 'class-validator';

import { StockPolicy } from '../../generated/prisma/client';

export class UpsertCategoryDto {
  @IsString()
  @Length(1, 100)
  name!: string;

  @IsBoolean()
  active!: boolean;
}

export class UpsertUnitDto {
  @IsString()
  @Length(1, 30)
  code!: string;

  @IsString()
  @Length(1, 60)
  name!: string;

  @IsBoolean()
  active!: boolean;
}

export class ProductUnitDto {
  @IsUUID()
  unitId!: string;

  @IsString()
  @Matches(/^[1-9][0-9]*$/)
  factorToBase!: string;

  @IsBoolean()
  base!: boolean;

  @IsBoolean()
  canAllocateToRoom!: boolean;

  @IsBoolean()
  sealedPackage!: boolean;

  @IsBoolean()
  active!: boolean;
}

export class UpsertProductDto {
  @IsString()
  @Length(1, 60)
  sku!: string;

  @IsString()
  @Length(1, 160)
  name!: string;

  @IsUUID()
  categoryId!: string;

  @IsUUID()
  baseUnitId!: string;

  @IsString()
  @Matches(/^(0|[1-9][0-9]*)$/)
  salePricePerBaseUnitVnd!: string;

  @IsEnum(StockPolicy)
  stockPolicy!: StockPolicy;

  @IsBoolean()
  active!: boolean;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => ProductUnitDto)
  units!: ProductUnitDto[];
}
