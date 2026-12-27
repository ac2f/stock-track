import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsDateString, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator';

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
