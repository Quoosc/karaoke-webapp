import { Equals, IsEnum, IsString, Matches } from 'class-validator';
import { PaymentMethod } from '../../generated/prisma/client';
export class ConfirmPaymentDto {
  @IsEnum(PaymentMethod) paymentMethod!: PaymentMethod;
  @IsString() @Matches(/^(0|[1-9][0-9]*)$/) expectedTotalVnd!: string;
  @Equals('RECEIVED_IN_FULL') confirmation!: 'RECEIVED_IN_FULL';
}
