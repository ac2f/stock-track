import { IsCurrency } from '../../../common/validators/is-currency.decorator';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateIf,
  MaxLength,
} from 'class-validator';
import { MeasurementType } from '../../../common/enums/measurement-type.enum';
import { ProcessingStatus } from '../../../common/enums/processing-status.enum';
import { IsPromisedDay } from '../../../common/validators/is-promised-day.decorator';

/**
 * İşleme kaydı oluşturma.
 *
 * Birim fiyat önceliği: overrideRatePerUnit (dinamik) > ratePresetId (şablon) >
 * sistem varsayılanı (config).
 *
 * Faturalama birimi (billingUnit) verilmezse malzemenin ölçüm tipinden alınır:
 *  - AREA   → en/boy gerekir (verilmezse plakadan); m² = en×boy×adet
 *  - LENGTH → lengthMeters gerekir; metre = lengthMeters×adet  (kutu harf)
 *  - TIME   → durationMinutes; saat = süre/60 (birim fiyat saatlik). En/boy
 *             verilirse plakadan o kadarı düşülür (kullanılan parça).
 *  - PIECE  → adet
 */
export class CreateProcessingJobDto {
  /** İşlenecek malzeme. Hizmet işinde (title / serviceTypeId ile) verilmez. */
  @ValidateIf((o: CreateProcessingJobDto) => !o.title && !o.serviceTypeId)
  @IsUUID()
  plateId?: string;

  /** Malzemesiz hizmet işinin adı (kuyrukta ve ekstrede görünür). */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsUUID()
  serviceTypeId?: string;

  @IsOptional()
  @IsUUID()
  customerId?: string;

  @IsOptional()
  @IsEnum(MeasurementType)
  billingUnit?: MeasurementType;

  @IsOptional()
  @IsNumber()
  @Min(0.01)
  quantity?: number = 1;

  @IsOptional()
  @IsNumber()
  @Min(0)
  widthMm?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  heightMm?: number;

  // LENGTH birimi için işlenen uzunluk (metre).
  @IsOptional()
  @IsNumber()
  @Min(0)
  lengthMeters?: number;

  // TIME birimi: işin toplam süresi (dakika). Asgari süre sunucuda uygulanır.
  @IsOptional()
  @IsNumber()
  @Min(0)
  durationMinutes?: number;

  @IsOptional()
  @IsUUID()
  ratePresetId?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  overrideRatePerUnit?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  extraCost?: number = 0;

  /** Teklifteki kombinasyon indiriminin bu işe düşen payı: tutardan düşülür (ayrı tutulur, görünür). */
  @IsOptional()
  @IsNumber()
  @Min(0)
  discountAmount?: number;

  /** Asgari fiyatlandırma (asgari süre/m²/metre/adet) bu işte uygulanmasın. */
  @IsOptional()
  @IsBoolean()
  noMinimum?: boolean;

  /**
   * Faturalanan ölçü (m² / metre / adet / saat) — verilirse ücret bunun üzerinden hesaplanır
   * (teklif dönüşümünde, teklifte asgariyle hesaplanan ölçü aynen taşınır).
   */
  @IsOptional()
  @IsNumber()
  @Min(0)
  billedQuantityValue?: number;

  /** Tabaka malzemede tabakanın tamamı stoktan düşülsün (kalan fire). */
  @IsOptional()
  @IsBoolean()
  consumeWhole?: boolean;

  // İşleme ücretinin para birimi (yabancı para ise baz tutara çevrilir).
  @IsOptional()
  @IsString()
  @IsCurrency()
  currency?: string;

  // Stoğun düşeceği depo; verilmezse varsayılan (Merkez) depo.
  @IsOptional()
  @IsUUID()
  warehouseId?: string;

  // Üretim kuyruğu makinesi (opsiyonel).
  @IsOptional()
  @IsUUID()
  machineId?: string;

  // Başlangıç durumu (verilmezse: ertelemeli→pending, anında→completed).
  @IsOptional()
  @IsEnum(ProcessingStatus)
  status?: ProcessingStatus;

  // Varsayılan: işleme cariye borç olarak yansır.
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  bill?: boolean = true;

  // true → iş PENDING kaydedilir; stok düşümü ve cari borç TAMAMLANINCA uygulanır.
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  billOnCompletion?: boolean = false;

  /** Yalnız içeriden (toplam fiyatlı teklif): dışarıdan gönderilemez. */
  inTotal?: boolean;

  // Stoktan düşülsün mü (işlenen plaka adedi).
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  consumeStock?: boolean = true;

  @IsOptional()
  @IsDateString()
  processedAt?: string;

  /** Müşteriye söz verilen teslim günü (YYYY-MM-DD). */
  @IsPromisedDay()
  promisedDate?: string | null;

  @IsOptional()
  @IsString()
  note?: string;

  /** Teklif dönüşümünde kaynak teklif id'si (kuyruktan teklife gitmek için). */
  @IsOptional()
  @IsUUID()
  quoteId?: string;
}
