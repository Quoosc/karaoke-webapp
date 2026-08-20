import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  ValidateNested,
} from 'class-validator';

import { RoomType } from '../../generated/prisma/client';

export class RoomDefaultDto {
  @IsUUID() productId!: string;
  @IsUUID() productUnitId!: string;
  @IsString() @Matches(/^[1-9][0-9]*$/) quantity!: string;
}

export class UpsertRoomDto {
  @IsString() @Length(1, 80) name!: string;
  @IsEnum(RoomType) roomType!: RoomType;
  @IsString() @Matches(/^(0|[1-9][0-9]*)$/) hourlyRateVnd!: string;
  @IsBoolean() active!: boolean;
  @IsOptional() @IsString() @Length(0, 2000) note?: string | null;
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => RoomDefaultDto)
  defaults!: RoomDefaultDto[];
}

export class RoomMaintenanceDto {
  @IsBoolean() enabled!: boolean;
  @IsOptional() @IsString() @Length(0, 1000) note?: string | null;
}

export class RoomMapQueryDto {
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  includeInactive = false;
}
