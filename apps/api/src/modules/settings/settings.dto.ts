import {
  IsBoolean,
  IsDateString,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';

export class UpdateFeatureFlagDto {
  @IsBoolean()
  enabled!: boolean;

  @IsOptional()
  @IsObject()
  config?: Record<string, unknown>;
}

export class UpsertSurchargeRuleDto {
  @IsString()
  @Length(1, 120)
  name!: string;

  @IsDateString({ strict: true })
  startDate!: string;

  @IsDateString({ strict: true })
  endDate!: string;

  @IsInt()
  @Min(0)
  @Max(100_000)
  rateBps!: number;

  @IsInt()
  priority!: number;

  @IsBoolean()
  active!: boolean;
}
