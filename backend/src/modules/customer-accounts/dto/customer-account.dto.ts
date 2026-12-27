import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, Equals, IsArray, IsBoolean, IsDateString, IsEmail, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { IsAppPassword } from '../../../common/utils/password-policy';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const emptyToNull = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || null : value);
/** Vergi/TC no: boşluk ve tireler atılır. */
const digitsOrNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.replace(/[\s-]/g, '') || null : value;

/** KVKK aydınlatma / açık rıza metninin sürümü (metin değişirse artar; kayıtta saklanır). */
export const CONSENT_VERSION = '2026-12';

class CustomerProfileFields {
  @IsIn(['individual', 'corporate'])
  accountType: 'individual' | 'corporate';

  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName: string;

  /** Kurumsal hesapta zorunlu (serviste denetlenir). */
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(160)
  companyName?: string | null;

  /** Vergi no (10) ya da T.C. kimlik no (11): isteğe bağlı, yalnız fatura için. */
  @IsOptional()
  @Transform(digitsOrNull)
  @Matches(/^\d{10,11}$/, { message: 'Vergi no 10, T.C. kimlik no 11 haneli olmalı.' })
  taxId?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(80)
  taxOffice?: string | null;

  @Transform(trim)
  @IsString()
  @MinLength(7, { message: 'Telefon numarasını girin.' })
  @MaxLength(40)
  phone: string;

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
}

export class RegisterCustomerDto extends CustomerProfileFields {
  @Transform(trim)
  @IsEmail({}, { message: 'Geçerli bir e-posta adresi girin.' })
  @MaxLength(160)
  email: string;

  @IsString()
  @IsAppPassword()
  @MaxLength(100)
  password: string;

  /** Aydınlatma metnini okudum. Talebin işletmeye iletilmesi hizmetin gereğidir: ayrıca açık rıza istenmez. */
  @Equals(true, { message: 'Aydınlatma metnini okuduğunuzu onaylamalısınız.' })
  acceptKvkk: boolean;

  /** Eski istemciler için kabul edilir, yok sayılır (açık rıza artık şart değil). */
  @IsOptional()
  @IsBoolean()
  acceptConsent?: boolean;

  /** Kayıtta kabul edilen yayımlanmış müşteri metinleri (sürümleri kayda yazılır). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsUUID('all', { each: true })
  acceptedLegal?: string[];
}

export class UpdateCustomerProfileDto {
  @IsOptional()
  @IsIn(['individual', 'corporate'])
  accountType?: 'individual' | 'corporate';

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName?: string;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(160)
  companyName?: string | null;

  @IsOptional()
  @Transform(digitsOrNull)
  @Matches(/^\d{10,11}$/, { message: 'Vergi no 10, T.C. kimlik no 11 haneli olmalı.' })
  taxId?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(80)
  taxOffice?: string | null;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(7)
  @MaxLength(40)
  phone?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  province?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  district?: string;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(300)
  addressLine?: string | null;

  /** İş durumu bildirimi tercihi (işlemsel e-posta / WhatsApp). */
  @IsOptional()
  @IsBoolean()
  notifyEmail?: boolean;

  @IsOptional()
  @IsBoolean()
  notifyWhatsapp?: boolean;
}

export class ChangeCustomerPasswordDto {
  @IsString()
  @MaxLength(100)
  currentPassword: string;

  @IsString()
  @IsAppPassword()
  @MaxLength(100)
  newPassword: string;
}

// ── Teklif talebi ────────────────────────────────────────────────────

export class CreateQuoteRequestDto {
  @IsUUID()
  shopId: string;

  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  title: string;

  @Transform(trim)
  @IsString()
  @MinLength(5, { message: 'Ne istediğinizi kısaca anlatın.' })
  @MaxLength(4000)
  description: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100000)
  widthMm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100000)
  heightMm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  quantity?: number;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(300)
  materialPreference?: string | null;

  @IsOptional()
  @IsDateString()
  neededBy?: string;

  /** Fatura bilgilerimi (vergi/TC no, vergi dairesi) bu işletmeyle paylaş. */
  @IsOptional()
  @IsBoolean()
  shareBilling?: boolean;
}

export class CustomerQuoteDecisionDto {
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(1000)
  note?: string | null;

  /** Müşterinin baktığı hâlin izi (`revision`); teklif o sırada değiştiyse yanıt 409 alır. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  seen?: string;
}

export class CustomerRevisionDto {
  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'Neyin değişmesini istediğinizi yazın.' })
  @MaxLength(1000)
  note: string;
}

// ── Hesap bağlama ────────────────────────────────────────────────────

export class RedeemInviteDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/[\s-]/g, '').toUpperCase() : value))
  @Matches(/^[A-Z0-9]{8}$/, { message: 'Davet kodu 8 karakterdir.' })
  code: string;
}

export class RequestLinkDto {
  @IsUUID()
  shopId: string;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(300)
  note?: string | null;
}

// ── İşletme tarafı ───────────────────────────────────────────────────

export class QueryShopRequestsDto extends PaginationDto {
  @IsOptional()
  @IsIn(['open', 'new', 'seen', 'quoted', 'declined', 'cancelled', 'all'])
  status?: 'open' | 'new' | 'seen' | 'quoted' | 'declined' | 'cancelled' | 'all';
}

export class DeclineRequestDto {
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(300)
  reason?: string | null;
}

export class InviteLinkDto {
  @IsUUID()
  customerId: string;
}

export class LinkMaterialsDto {
  // Örtük dönüşüm her metni ("false" bile) true yapar: ham değere bakılır, metin reddedilir.
  @Transform(({ obj }) => (obj as { show?: unknown }).show)
  @IsBoolean()
  show: boolean;
}

export class ApproveLinkDto {
  @IsUUID()
  customerId: string;
}

// ── Platform (sistem sahibi) ─────────────────────────────────────────

export class QueryCustomerAccountsDto extends PaginationDto {
  @IsOptional()
  @IsIn(['active', 'pending', 'suspended'])
  status?: 'active' | 'pending' | 'suspended';

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}

export class UpdateCustomerAccountAdminDto {
  @IsOptional()
  @IsIn(['active', 'suspended'])
  status?: 'active' | 'suspended';

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(2000)
  adminNote?: string | null;
}

// ── Rehber (müşteri görünümü) ────────────────────────────────────────

export class QueryPanelDirectoryDto extends PaginationDto {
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
  @MaxLength(60)
  district?: string;

  @IsOptional()
  @IsUUID()
  labelId?: string;
}

export class ConvertRequestDto {
  /** Var olan müşteri kaydına bağla; verilmezse telefonla eşleşir ya da yeni kayıt açılır. */
  @IsOptional()
  @IsUUID()
  customerId?: string;
}
