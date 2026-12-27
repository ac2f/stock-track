import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator';

/** Kayıtlı alım kaleminin düzeltmesi: yalnız gönderilen alan değişir. */
export class UpdatePurchaseItemDto {
  @IsUUID()
  id: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  unitPrice?: number;

  /** Yeni miktar: stok aradaki fark kadar değişir. 0 kalemi alımdan çıkarır. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100000)
  quantity?: number;
}

/** Kayıtlı alımı düzeltme: yalnız gönderilen alanlar değişir; stok yalnız miktar değişirse değişir. */
export class UpdatePurchaseDto {
  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @IsOptional()
  @IsDateString()
  purchaseDate?: string;

  /** true: tutar tedarikçinin hesabına borç yazılır; false: peşin ödendi. */
  @IsOptional()
  @Transform(({ obj }) => (obj as { onCredit?: unknown }).onCredit)
  @IsBoolean()
  onCredit?: boolean;

  /** Vade (gün); 0 vadeyi kaldırır. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(720)
  paymentTermDays?: number;

  /** Boş metin notu siler. */
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => UpdatePurchaseItemDto)
  items?: UpdatePurchaseItemDto[];
}
