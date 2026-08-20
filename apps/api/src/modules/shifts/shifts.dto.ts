import { IsString, Matches } from 'class-validator';

export class OpenShiftDto {
  @IsString() @Matches(/^(0|[1-9][0-9]*)$/) openingCashVnd!: string;
}
export class CloseShiftDto {
  @IsString() @Matches(/^(0|[1-9][0-9]*)$/) actualCashVnd!: string;
}
