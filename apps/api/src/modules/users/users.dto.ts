import { IsBoolean, IsOptional, IsString, Length } from 'class-validator';

export class CreateCashierDto {
  @IsString()
  @Length(1, 80)
  username!: string;

  @IsString()
  @Length(1, 120)
  displayName!: string;

  @IsString()
  @Length(12, 1024)
  password!: string;
}

export class UpdateCashierDto {
  @IsOptional()
  @IsString()
  @Length(1, 120)
  displayName?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class ResetCashierPasswordDto {
  @IsString()
  @Length(12, 1024)
  newPassword!: string;
}
