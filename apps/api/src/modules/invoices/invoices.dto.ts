import { IsOptional } from 'class-validator';
import { Equals, IsEnum, IsString, Matches, MaxLength } from 'class-validator';
import { PaymentMethod } from '../../generated/prisma/client';
import { BusinessDatePaginationQueryDto } from '../../common/http/query.dto';

export class ListInvoicesQueryDto extends BusinessDatePaginationQueryDto {
  @IsOptional() @IsEnum(PaymentMethod) paymentMethod?: PaymentMethod;
  @IsOptional() @IsString() @MaxLength(80) query?: string;
}
export class ConfirmPaymentDto {
  @IsEnum(PaymentMethod) paymentMethod!: PaymentMethod;
  @IsString() @Matches(/^(0|[1-9][0-9]*)$/) expectedTotalVnd!: string;
  @Equals('RECEIVED_IN_FULL') confirmation!: 'RECEIVED_IN_FULL';
}
