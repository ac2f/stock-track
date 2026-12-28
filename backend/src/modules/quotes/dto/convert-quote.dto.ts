import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsUUID } from 'class-validator';

export class ConvertQuoteDto {
  /**
   * true → dönüşüm sonrası her işleme işi hemen COMPLETED yapılır (stok düşer +
   * faturalanır). Kullanıcı isteği: "kuyruğa eklenen eşyalar eklendiği gibi
   * tamamlanmış gibi gösterme".
   */
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  completeProcessing?: boolean = false;

  /** Müşterinin kredi limiti aşılsa da dönüştür (yalnız işletme yöneticisi/sahibi için geçerli). */
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  creditOverride?: boolean;

  /**
   * Ekranda görülen teklifin bir kaleminin kimliği. Teklif düzenlenince kalemler yeniden yazılır: kimlik artık teklifte
   * yoksa teklif bu arada değişmiştir ve işlem yapılmaz (409).
   */
  @IsOptional()
  @IsUUID()
  seenItemId?: string;
}
