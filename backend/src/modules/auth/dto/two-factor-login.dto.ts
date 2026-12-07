import { ArrayMaxSize, IsArray, IsBoolean, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

/** Girişin ikinci adımı: ara belirteç + TOTP kodu ya da kurtarma kodu. */
export class TwoFactorLoginDto {
  @IsString()
  @MaxLength(200)
  twoFactorToken: string;

  /** 6 haneli uygulama kodu ya da kurtarma kodu. Cihaz limiti nedeniyle yeniden denemede boş olabilir. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  code?: string;

  @IsOptional()
  @IsBoolean()
  revokeOwnOthers?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('all', { each: true })
  revokeSessionIds?: string[];
}
