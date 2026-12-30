import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  Equals,
  IsArray,
  IsBoolean,
  IsEmail,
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
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { SHOP_FEATURES, ShopFeature } from '../../../common/shop/shop-features';
import { CATALOG_MODES, CatalogMode } from '../../../common/shop/catalog-mode';
import { IsAppPassword } from '../../../common/utils/password-policy';

/** `features` yaması: yalnız bilinen özellik adları ve boolean değerler. */
@ValidatorConstraint({ name: 'featuresPatch', async: false })
class FeaturesPatchConstraint implements ValidatorConstraintInterface {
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

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const emptyToNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;

// ── Etiketler ─────────────────────────────────────────────────────────

export class CreateLabelDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  description?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  sortOrder?: number;
}

export class UpdateLabelDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  description?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  sortOrder?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

// ── Makine türleri ────────────────────────────────────────────────────

export class CreateMachineTypeDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name: string;

  @IsOptional()
  @IsUUID()
  parentId?: string | null;

  @IsOptional()
  @IsUUID()
  labelId?: string | null;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  description?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  sortOrder?: number;
}

export class UpdateMachineTypeDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsUUID()
  parentId?: string | null;

  @IsOptional()
  @IsUUID()
  labelId?: string | null;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  description?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  sortOrder?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateMachineTypeSizeDto {
  @IsInt()
  @Min(1)
  @Max(100000)
  widthMm: number;

  @IsInt()
  @Min(1)
  @Max(100000)
  heightMm: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  label?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  sortOrder?: number;
}

export class UpdateMachineTypeSizeDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100000)
  widthMm?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100000)
  heightMm?: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  label?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  sortOrder?: number;
}

// ── İşletme profili (işletmenin kendi) ───────────────────────────────

export class UpdateBusinessProfileDto {
  /** İşletmenin görünen adı (dükkân adı). */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(160)
  legalName?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(120)
  contactPerson?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(40)
  phone?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsEmail()
  @MaxLength(160)
  email?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(200)
  website?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(60)
  province?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(80)
  district?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(300)
  addressLine?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @IsOptional()
  @IsBoolean()
  directoryVisible?: boolean;

  @IsOptional()
  @IsBoolean()
  shareDebtInfo?: boolean;

  @IsOptional()
  @IsBoolean()
  shareCustomerInfo?: boolean;

  /** Katalog kipi: yalnız işletme yöneticisi (ve sistem sahibi) değiştirir; çalışan değiştiremez. */
  @IsOptional()
  @IsIn(CATALOG_MODES)
  catalogMode?: CatalogMode;

  /** Seçilen iş kolu etiketleri (tümü değiştirilir). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @IsUUID('all', { each: true })
  labelIds?: string[];
}

// ── Kayıt (herkese açık) ─────────────────────────────────────────────

export class RegisterBusinessDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  businessName: string;

  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  ownerName: string;

  /** Sahip şahıs mı firma mı? (Yazılmazsa şahıs: ad soyad.) */
  @IsOptional()
  @IsIn(['person', 'company'])
  ownerKind?: 'person' | 'company';

  /** Firmada ünvan; `ownerName` yetkili kişidir. */
  @ValidateIf((o: RegisterBusinessDto) => o.ownerKind === 'company')
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Firma ünvanını yazın.' })
  @MaxLength(160)
  companyName?: string;

  /** İşletmenin telefonu sahibinkinden farklıysa. */
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(40)
  businessPhone?: string | null;

  @Transform(trim)
  @IsEmail({}, { message: 'Geçerli bir e-posta adresi girin.' })
  @MaxLength(160)
  email: string;

  @Transform(trim)
  @IsString()
  @MinLength(7, { message: 'Telefon numarasını girin.' })
  @MaxLength(40)
  phone: string;

  @IsString()
  @IsAppPassword()
  @MaxLength(100)
  password: string;

  @Transform(trim)
  @IsString()
  @MaxLength(60)
  province: string;

  @Transform(trim)
  @IsString()
  @MaxLength(80)
  district: string;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(300)
  addressLine?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(200)
  website?: string | null;

  /** En az bir iş kolu etiketi (yöneticinin tanımladıklarından). */
  @IsArray()
  @ArrayMinSize(1, { message: 'En az bir iş kolu seçin.' })
  @ArrayMaxSize(8)
  @IsUUID('all', { each: true })
  labelIds: string[];

  @Equals(true, { message: 'Kullanım koşullarını kabul etmelisiniz.' })
  acceptTerms: boolean;

  /**
   * Kabul edilen yasal metin sürümleri (GET /legal/current kimlikleri). Zorunlu yayımlanmış
   * her metin burada olmalı; isteğe bağlı rızalar (pazarlama) da buradan verilir.
   */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsUUID('all', { each: true })
  acceptedLegal?: string[];
}

// ── Platform yönetimi: işletmeler ve ayarlar ─────────────────────────

export class QueryBusinessesDto extends PaginationDto {
  @IsOptional()
  @IsIn(['pending', 'active', 'suspended'])
  status?: 'pending' | 'active' | 'suspended';

  /** Silinenler (30 gün içinde geri alınabilir). */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  removed?: boolean;

  /** Yalnız şu an çevrimiçi olanlar. */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  online?: boolean;

  @IsOptional()
  @IsUUID()
  ownerId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  province?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  district?: string;

  /** true → kiralaması bitmiş ya da 7 gün içinde bitecekler. */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  expiring?: boolean;

  /** Yalnız bu iş kolu etiketini seçmiş işletmeler (malzemeci, baskıcı, atölye ...). */
  @IsOptional()
  @IsUUID()
  labelId?: string;

  /** Yalnız bu özelliği açık olan işletmeler (ör. corel). */
  @IsOptional()
  @IsIn([...SHOP_FEATURES])
  feature?: ShopFeature;
}

export class UpdateBusinessAdminDto {
  @IsOptional()
  @IsIn(['pending', 'active', 'suspended'])
  status?: 'pending' | 'active' | 'suspended';

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(40)
  plan?: string;

  /** YYYY-AA-GG; null → süresiz. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Tarih YYYY-AA-GG biçiminde olmalı.' })
  subscriptionUntil?: string | null;

  /** Bugünden / mevcut bitişten itibaren kaç gün uzatılsın (bitiş geçmişse bugünden). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(3650)
  extendDays?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  adminNote?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsBoolean()
  directoryVisible?: boolean;

  /**
   * İşletmeye açılan/kapatılan özellikler: { corel: true, network: false }.
   * Yalnız gönderilen anahtarlar değişir; bilinmeyen anahtar reddedilir.
   */
  @IsOptional()
  @IsObject()
  @Validate(FeaturesPatchConstraint)
  features?: Partial<Record<ShopFeature, boolean>>;
}

/** Silmeyi onaylamak için işletmenin adı yazılır. */
export class RemoveBusinessDto {
  @IsString()
  @MaxLength(160)
  name: string;
}

export class UpdatePlatformSettingsDto {
  @IsOptional()
  @IsBoolean()
  registrationOpen?: boolean;

  @IsOptional()
  @IsBoolean()
  registrationAutoApprove?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(3650)
  trialDays?: number;

  /** Müşteri hesabı kaydı: open (hemen etkin) | approval (onaylı) | closed. */
  @IsOptional()
  @IsIn(['open', 'approval', 'closed'])
  customerRegistration?: 'open' | 'approval' | 'closed';

  /** Gelişmiş mali özellikler için platform varsayılanı (işletme değeri yoksa geçerli). */
  @IsOptional()
  @IsBoolean()
  advancedFinance?: boolean;

  /** Vitrin ana anahtarı: kapalıyken herkese açık işletme sayfaları yanıt vermez. */
  @IsOptional()
  @IsBoolean()
  showcaseEnabled?: boolean;

  /** Yorum ana anahtarı: kapalıyken yorum yazılamaz, yorumlar ve puanlar gizlenir. */
  @IsOptional()
  @IsBoolean()
  reviewsEnabled?: boolean;
}

// ── Rehber (üyeler için arama) ───────────────────────────────────────

const csv = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.split(',').map((s) => s.trim()).filter(Boolean) : value;

export class QueryDirectoryDto extends PaginationDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  province?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  district?: string;

  /** Virgülle ayrılmış etiket kimlikleri (herhangi biri). */
  @IsOptional()
  @Transform(csv)
  @IsArray()
  @ArrayMaxSize(10)
  @IsUUID('all', { each: true })
  labelIds?: string[];

  /** Makine türü (alt türleri dahil). */
  @IsOptional()
  @IsUUID()
  machineTypeId?: string;

  /** En az bu çalışma alanına sahip makine (döndürerek de olur). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  minWidthMm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  minHeightMm?: number;
}

export class DirectoryFacetsDto {
  /** Bu ildeki ilçeleri de say. */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  province?: string;
}
