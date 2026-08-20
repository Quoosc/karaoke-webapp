import { IsString, Matches } from 'class-validator';
import { BusinessDatePaginationQueryDto } from '../../common/http/query.dto';

export class ListShiftsQueryDto extends BusinessDatePaginationQueryDto {}

export class OpenShiftDto {
  @IsString() @Matches(/^(0|[1-9][0-9]*)$/) openingCashVnd!: string;
}
export class CloseShiftDto {
  @IsString() @Matches(/^(0|[1-9][0-9]*)$/) actualCashVnd!: string;
}
