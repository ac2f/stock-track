import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsOptional, IsString, MaxLength } from 'class-validator';
import { IsAppPassword } from '../../../common/utils/password-policy';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class ForgotPasswordDto {
  @Transform(trim)
  @IsEmail()
  @MaxLength(160)
  email: string;
}

export class ResetPasswordDto {
  @IsString()
  @MaxLength(200)
  token: string;

  @IsString()
  @IsAppPassword()
  newPassword: string;
}

export class VerifyEmailDto {
  @IsString()
  @MaxLength(200)
  token: string;
}

export class ChangePasswordDto {
  @IsString()
  @MaxLength(100)
  currentPassword: string;

  @IsString()
  @IsAppPassword()
  newPassword: string;

  /** Diğer cihazların oturumlarını kapat (öntanımlı: evet). */
  @IsOptional()
  @IsBoolean()
  revokeOthers?: boolean;
}

export class TwoFactorSetupDto {
  @IsString()
  @MaxLength(100)
  password: string;
}

export class TwoFactorEnableDto {
  @IsString()
  @MaxLength(40)
  code: string;
}

export class TwoFactorDisableDto {
  @IsString()
  @MaxLength(100)
  password: string;

  /** Güncel 6 haneli kod ya da kurtarma kodu. */
  @IsString()
  @MaxLength(40)
  code: string;
}
