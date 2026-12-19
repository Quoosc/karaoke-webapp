import { IsString, Matches, ValidateIf } from 'class-validator';
import { BusinessDatePaginationQueryDto } from '../../common/http/query.dto';

export class ListShiftsQueryDto extends BusinessDatePaginationQueryDto {}

export class OpenShiftDto {
  @IsString() @Matches(/^(0|[1-9][0-9]*)$/) openingCashVnd!: string;
}
export class CloseShiftDto {
  @IsString() @Matches(/^(0|[1-9][0-9]*)$/) actualCashVnd!: string;
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @Matches(/^[a-f0-9]{64}$/)
  previewToken?: string;
}
