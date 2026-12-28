import { ArrayMaxSize, IsArray, IsNumber, IsOptional, IsUUID } from 'class-validator';

/** Ekranda görülen stok: bu arada mal eklendiyse görülmeyen mal da silinmesin diye işlem yapılmaz (409). */
export class DepletePlateDto {
  @IsOptional()
  @IsNumber()
  expectedQuantity?: number;

  /** Ekranda malı görünen müşteriler. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  @IsUUID(undefined, { each: true })
  seenOwnerIds?: string[];
}
