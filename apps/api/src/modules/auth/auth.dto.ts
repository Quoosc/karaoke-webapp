import { IsString, Length } from 'class-validator';

export class LoginDto {
  @IsString()
  @Length(1, 80)
  username!: string;

  @IsString()
  @Length(8, 1024)
  password!: string;
}

export class ChangePasswordDto {
  @IsString()
  @Length(8, 1024)
  currentPassword!: string;

  @IsString()
  @Length(12, 1024)
  newPassword!: string;
}
