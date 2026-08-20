import { IsDateString, IsEnum, IsOptional } from 'class-validator';
import { PaymentMethod } from '../../generated/prisma/client';
export class AdjustTimeDto {
  @IsOptional() @IsDateString() checkInAt?: string;
  @IsOptional() @IsDateString() checkoutTime?: string;
}
export class PaymentMethodDto {
  @IsEnum(PaymentMethod) paymentMethod!: PaymentMethod;
}
