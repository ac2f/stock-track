import { Type } from 'class-transformer';
import { IsArray, IsOptional, IsUUID, ValidateNested } from 'class-validator';

export class QuoteItemMachineDto {
  @IsUUID()
  id: string;

  // null/boş → teklifin makinesi.
  @IsOptional()
  @IsUUID()
  machineId?: string | null;
}

/** Teklifi (onaylı/dönüşmüş olsa da) makineye bağlar: yalnız rapor ve kuyruk; fiyat, stok ve cari değişmez. */
export class QuoteMachineDto {
  // null/boş → makine bağı kaldırılır.
  @IsOptional()
  @IsUUID()
  machineId?: string | null;

  // Kaleme özel makineler; gönderilmezse kalemlerin seçimi değişmez.
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuoteItemMachineDto)
  items?: QuoteItemMachineDto[];
}
