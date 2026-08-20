import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Min,
} from 'class-validator';

export class OpenSessionDto {
  @IsUUID() roomId!: string;
  @IsOptional() @IsDateString() checkInAt?: string;
  @IsOptional() @IsDateString() expectedEndAt?: string;
}
export class AddSessionItemDto {
  @IsUUID() productId!: string;
  @IsUUID() productUnitId!: string;
  @IsString() @Matches(/^[1-9][0-9]*$/) quantity!: string;
}
export class SetItemQuantityDto {
  @IsString() @Matches(/^(0|[1-9][0-9]*)$/) quantityBaseUnits!: string;
  @IsOptional() @IsIn(['RETURN_TO_MAIN', 'RETURN_TO_LOOSE']) returnDisposition?:
    'RETURN_TO_MAIN' | 'RETURN_TO_LOOSE' | null;
}
export class TransferSessionDto {
  @IsUUID() targetRoomId!: string;
  @IsOptional() @IsDateString() expectedEndAt?: string;
}
export class MergeSessionsDto {
  @IsUUID() sourceSessionId!: string;
  @IsInt() @Min(1) sourceVersion!: number;
  @IsOptional() @IsDateString() expectedEndAt?: string;
}
