import { IsEnum, IsOptional, IsString, Matches } from 'class-validator';
import { BUSINESS_DATE_PATTERN } from '../../common/http/query.dto';
import { PaymentMethod } from '../../generated/prisma/client';

export class ReportsInventoryQueryDto {
  @IsOptional() @IsString() @Matches(BUSINESS_DATE_PATTERN) fromBusinessDate?: string;
  @IsOptional() @IsString() @Matches(BUSINESS_DATE_PATTERN) toBusinessDate?: string;
}

export class ReportsRevenueQueryDto extends ReportsInventoryQueryDto {
  @IsOptional() @IsEnum(PaymentMethod) paymentMethod?: PaymentMethod;
}
