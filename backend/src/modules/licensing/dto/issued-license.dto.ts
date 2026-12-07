import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  Validate,
  ValidateIf,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { LIMIT_KEYS, LIMIT_MAX } from '../../../common/licensing/limits';
import { SHOP_FEATURES } from '../../../common/shop/shop-features';
import { LimitsPatchConstraint } from './licensing.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DATE_MSG = 'Tarih YYYY-AA-GG biçiminde olmalı.';

/** Limit değeri: yalnız sayı ya da null (lisansta "plan" yok; her limit açıkça yazılır). */
@ValidatorConstraint({ name: 'licenseLimits', async: false })
export class LicenseLimitsConstraint extends LimitsPatchConstraint {
  override validate(value: unknown): boolean {
    if (!super.validate(value)) return false;
    return Object.values(value as Record<string, unknown>).every((v) => v !== 'plan');
  }
  override defaultMessage(): string {
    return `Limitler yalnız ${LIMIT_KEYS.join(', ')} olabilir; değer 0-${LIMIT_MAX} arası tam sayı ya da null (sınırsız).`;
  }
}

const featuresOk = (v: unknown): boolean =>
  !!v &&
  typeof v === 'object' &&
  !Array.isArray(v) &&
  Object.entries(v as Record<string, unknown>).every(
    ([k, x]) => (SHOP_FEATURES as readonly string[]).includes(k) && typeof x === 'boolean',
  );

@ValidatorConstraint({ name: 'licenseFeatures', async: false })
class LicenseFeaturesConstraint implements ValidatorConstraintInterface {
  validate(v: unknown): boolean {
    return featuresOk(v);
  }
  defaultMessage(): string {
    return `Özellikler yalnız şunlar olabilir ve değerleri true/false olmalı: ${SHOP_FEATURES.join(', ')}.`;
  }
}

/** Yeni işletme lisansı. */
export class CreateIssuedLicenseDto {
  /** Lisanslanacak işletme (ana dükkân). */
  @IsUUID()
  shopId: string;

  /** Bitiş günü (dahil). */
  @Matches(DATE_RE, { message: DATE_MSG })
  expiresAt: string;

  /** Paket kodu (verilmezse işletmenin paketi kalır). */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  planKey?: string;

  /** Verilmeyen limit, işletmenin o anki geçerli değeriyle sabitlenir. */
  @IsOptional()
  @IsObject()
  @Validate(LicenseLimitsConstraint)
  limits?: Record<string, number | null>;

  @IsOptional()
  @IsObject()
  @Validate(LicenseFeaturesConstraint)
  features?: Record<string, boolean>;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  note?: string;
}

/** Düzenleme = yeni sürüm. Verilmeyen alan önceki sürümden kalır. */
export class ReviseIssuedLicenseDto {
  @IsOptional()
  @Matches(DATE_RE, { message: DATE_MSG })
  expiresAt?: string;

  /** Bitişi bugünden (ya da ileri bitişten) bu kadar gün uzat ("süre uzat"). expiresAt ile birlikte verilemez. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3650)
  extendDays?: number;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  planKey?: string;

  /** Yalnız verilen limitler değişir ("ek limit tanımla"). */
  @IsOptional()
  @IsObject()
  @Validate(LicenseLimitsConstraint)
  limits?: Record<string, number | null>;

  @IsOptional()
  @IsObject()
  @Validate(LicenseFeaturesConstraint)
  features?: Record<string, boolean>;

  @IsOptional()
  @Transform(trim)
  @ValidateIf((_o: unknown, v: unknown) => v !== null)
  @IsString()
  @MaxLength(500)
  note?: string | null;
}

export class RevokeIssuedLicenseDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  reason?: string;

  /** İşletmenin limit değerlerini de paketine döndür (varsayılan: hayır, yalnız lisans iptal edilir). */
  @IsOptional()
  @IsBoolean()
  resetLimits?: boolean;
}

/** Kurulum lisansı (STL1): yazılımı çalıştıran firmaya. */
export class CreateInstallationLicenseDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  licensee: string;

  /** null = sınırsız. */
  @ValidateIf((_o: unknown, v: unknown) => v !== null)
  @IsInt()
  @Min(1)
  @Max(100000)
  maxBusinesses: number | null;

  /** null = süresiz. */
  @ValidateIf((_o: unknown, v: unknown) => v !== null)
  @Matches(DATE_RE, { message: DATE_MSG })
  expiresAt: string | null;

  /** İzinli özellikler; null = hepsi. */
  @ValidateIf((_o: unknown, v: unknown) => v !== null)
  @IsArray()
  @IsIn(SHOP_FEATURES as unknown as string[], { each: true })
  features: string[] | null;

  /** Üretince bu kurulumda hemen etkinleştir (Platform ayarına yazar). */
  @IsOptional()
  @IsBoolean()
  apply?: boolean;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class ListIssuedLicensesDto {
  @IsOptional()
  @IsUUID()
  shopId?: string;

  @IsOptional()
  @IsIn(['active', 'superseded', 'revoked', 'all'])
  status?: 'active' | 'superseded' | 'revoked' | 'all';

  @IsOptional()
  @IsIn(['business', 'installation'])
  kind?: 'business' | 'installation';

  /** "30 gün içinde bitecek": etkin ve bitişi bugünden bu kadar gün içinde. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(3650)
  expiringInDays?: number;

  /** "Süresi dolmuş": etkin ve bitişi geçmiş. */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  expired?: boolean;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;
}

export class ExpiringQueryDto {
  /** Bitişi bugünden bu kadar gün içinde olan (ve süresi dolmuş) işletmeler; varsayılan 30. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(3650)
  days?: number;
}
