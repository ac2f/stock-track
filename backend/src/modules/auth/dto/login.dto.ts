import { ArrayMaxSize, IsArray, IsBoolean, IsEmail, IsOptional, IsString, IsUUID, MinLength } from 'class-validator';

export class LoginDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(6)
  password: string;

  /**
   * Cihaz limiti dolunca (409 DEVICE_LIMIT) ikinci deneme: kendi diğer oturumlarını kapat. Yalnız parola
   * doğruysa uygulanır.
   */
  @IsOptional()
  @IsBoolean()
  revokeOwnOthers?: boolean;

  /** Cihaz limiti dolunca kapatılacak oturumlar (kendisinin ya da yöneticisi olduğu işletmenin). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('all', { each: true })
  revokeSessionIds?: string[];
}
