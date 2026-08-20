import { IsEnum, IsOptional, IsString, IsUUID, Length, Matches } from 'class-validator';
import {
  GlobalStockLocation,
  InventoryLocation,
  InventoryMovementType,
} from '../../generated/prisma/client';
import { PaginationQueryDto } from '../../common/http/query.dto';

export class InventoryBalancesQueryDto {
  @IsOptional() @IsUUID() productId?: string;
  @IsOptional() @IsEnum(InventoryLocation) location?: InventoryLocation;
}

export class InventoryMovementsQueryDto extends PaginationQueryDto {
  @IsOptional() @IsUUID() productId?: string;
  @IsOptional() @IsEnum(InventoryMovementType) movementType?: InventoryMovementType;
}

export class PurchaseStockDto {
  @IsUUID() productId!: string;
  @IsUUID() productUnitId!: string;
  @IsString() @Matches(/^[1-9][0-9]*$/) quantity!: string;
  @IsString() @Length(1, 1000) reason!: string;
}
export class InventoryAdjustmentDto {
  @IsUUID() productId!: string;
  @IsEnum(GlobalStockLocation) location!: GlobalStockLocation;
  @IsEnum(InventoryMovementType) movementType!: InventoryMovementType;
  @IsString() @Matches(/^-?(0|[1-9][0-9]*)$/) quantityBaseUnits!: string;
  @IsString() @Length(1, 2000) reason!: string;
}
