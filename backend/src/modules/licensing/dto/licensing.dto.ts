import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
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
import { SHOP_FEATURES, ShopFeature } from '../../../common/shop/shop-features';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** Özellik yaması: yalnız bilinen anahtarlar, boolean değerler. */
@ValidatorConstraint({ name: 'planFeatures', async: false })
class FeaturesConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    return Object.entries(value as Record<string, unknown>).every(
      ([k, v]) => (SHOP_FEATURES as readonly string[]).includes(k) && typeof v === 'boolean',
    );
  }
  defaultMessage(): string {
    return `Özellikler yalnız şunlar olabilir ve değerleri true/false olmalı: ${SHOP_FEATURES.join(', ')}.`;
  }
}

/** İşletmeye özel limit yaması: { devices: 3 } · { employees: null } (sınırsız) · { branches: 'plan' } (pakete dön). */
@ValidatorConstraint({ name: 'limitsPatch', async: false })
export class LimitsPatchConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    return Object.entries(value as Record<string, unknown>).every(
      ([k, v]) =>
        (LIMIT_KEYS as readonly string[]).includes(k) &&
        (v === null || v === 'plan' || (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= LIMIT_MAX)),
    );
  }
  defaultMessage(): string {
    return `Limitler yalnız ${LIMIT_KEYS.join(', ')} olabilir; değer 0-${LIMIT_MAX} arası tam sayı, null (sınırsız) ya da "plan".`;
  }
}

/** Paket limiti: tam sayı ya da null (sınırsız). */
const limitField = () => [
  IsOptional(),
  ValidateIf((_o: unknown, v: unknown) => v !== null),
  IsInt(),
  Min(0),
  Max(LIMIT_MAX),
];

function LimitField(): PropertyDecorator {
  return (target, key) => {
    for (const d of limitField()) d(target, key as string);
  };
}

export class CreatePlanDto {
  @Transform(trim)
  @IsString()
  @Matches(/^[a-z0-9][a-z0-9_-]{1,39}$/, { message: 'Paket kodu küçük harf, rakam ve tire içermeli (2-40).' })
  key: string;

  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @LimitField()
  maxBranches?: number | null;

  @LimitField()
  maxEmployees?: number | null;

  @LimitField()
  maxDevices?: number | null;

  @LimitField()
  maxStockItems?: number | null;

  @LimitField()
  maxPendingQuotes?: number | null;

  @LimitField()
  maxCustomers?: number | null;

  @LimitField()
  maxShowcaseFeatured?: number | null;

  /** Fiyat stratejisi sayısı (null = sınırsız). */
  @LimitField()
  maxPriceStrategies?: number | null;

  @IsOptional()
  @IsObject()
  @Validate(FeaturesConstraint)
  features?: Partial<Record<ShopFeature, boolean>>;

  /** Onayda verilen süre (gün); null → platform deneme süresi, 0 → süresiz. */
  @IsOptional()
  @ValidateIf((_o: unknown, v: unknown) => v !== null)
  @IsInt()
  @Min(0)
  @Max(3650)
  durationDays?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  priceText?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  sortOrder?: number;
}

export class UpdatePlanDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @LimitField()
  maxBranches?: number | null;

  @LimitField()
  maxEmployees?: number | null;

  @LimitField()
  maxDevices?: number | null;

  @LimitField()
  maxStockItems?: number | null;

  @LimitField()
  maxPendingQuotes?: number | null;

  @LimitField()
  maxCustomers?: number | null;

  @LimitField()
  maxShowcaseFeatured?: number | null;

  /** Fiyat stratejisi sayısı (null = sınırsız). */
  @LimitField()
  maxPriceStrategies?: number | null;

  @IsOptional()
  @IsObject()
  @Validate(FeaturesConstraint)
  features?: Partial<Record<ShopFeature, boolean>>;

  @IsOptional()
  @ValidateIf((_o: unknown, v: unknown) => v !== null)
  @IsInt()
  @Min(0)
  @Max(3650)
  durationDays?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  priceText?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  sortOrder?: number;
}

export class SetLicenseDto {
  /** Boş: Platform'dan girilen anahtarı kaldırır (LICENSE_KEY ortam değişkenine düşer). */
  @IsString()
  @MaxLength(8000)
  key: string;
}

export class UpdateBrandingDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  productName?: string;

  /** https:// adresi ya da sunucudaki yol (/logo.png). */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  @Matches(/^$|^https:\/\/\S+$|^\/[^\s/]\S*$/, { message: 'Logo adresi https:// ile ya da / ile başlamalı.' })
  logoUrl?: string;

  @IsOptional()
  @Transform(trim)
  @ValidateIf((_o: unknown, v: unknown) => v !== '')
  @IsEmail({}, { message: 'Destek e-postası geçersiz.' })
  @MaxLength(160)
  supportEmail?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(40)
  @Matches(/^[0-9+()\s-]*$/, { message: 'Destek telefonu yalnız rakam, boşluk, +, (, ) ve - içerebilir.' })
  supportPhone?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  @Matches(/^$|^https:\/\/\S+$/, { message: 'Destek adresi https:// ile başlamalı.' })
  supportUrl?: string;
}

export class CreateBranchDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  /** Ana dükkânın kataloğu kopyalansın mı (malzeme türleri, tarifeler, makineler, gider türleri). */
  @IsOptional()
  @IsBoolean()
  copyCatalog?: boolean;

  /** Ana dükkânın ayarları kopyalansın mı (ad hariç). */
  @IsOptional()
  @IsBoolean()
  copySettings?: boolean;
}

export class SetLimitsDto {
  /** { devices: 3 } · { employees: null } (sınırsız) · { branches: 'plan' } (özel değeri kaldır). */
  @IsObject()
  @Validate(LimitsPatchConstraint)
  limits: Record<string, number | null | 'plan'>;
}
