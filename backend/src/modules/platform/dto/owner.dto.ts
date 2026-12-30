import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsEmail, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength, ValidateIf } from 'class-validator';
import type { OwnerKind, OwnerStatus } from '../entities/business-owner.entity';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const emptyToNull = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || null : value);

/** Var olan sahibin yeni işletmesi (iletişim boşsa sahibinki yazılır). */
export class AddBusinessDto {
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'İşletme adını yazın.' })
  @MaxLength(120)
  businessName: string;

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
  @MaxLength(40)
  businessPhone?: string | null;

  @IsArray()
  @ArrayMinSize(1, { message: 'En az bir iş kolu seçin.' })
  @ArrayMaxSize(8)
  @IsUUID('all', { each: true })
  labelIds: string[];
}

/** Sistem sahibi: sahip kaydını düzeltir. */
export class UpdateOwnerDto {
  @IsOptional()
  @IsIn(['person', 'company'])
  kind?: OwnerKind;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name?: string;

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
  @ValidateIf((o: UpdateOwnerDto) => o.email !== null)
  @IsEmail({}, { message: 'Geçerli bir e-posta adresi girin.' })
  @MaxLength(160)
  email?: string | null;

  @IsOptional()
  @IsIn(['draft', 'pending', 'approved'])
  status?: OwnerStatus;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(2000)
  note?: string | null;
}

export class CreateOwnerDto extends UpdateOwnerDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  declare name: string;
}

export class MergeOwnerDto {
  /** Bu sahibin işletmeleri hangi sahibe geçsin? */
  @IsUUID()
  intoId: string;
}

export class AssignOwnerDto {
  @IsUUID()
  ownerId: string;
}
