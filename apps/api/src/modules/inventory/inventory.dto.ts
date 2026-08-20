import { IsEnum, IsString, IsUUID, Length, Matches } from 'class-validator';
import { GlobalStockLocation, InventoryMovementType } from '../../generated/prisma/client';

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
