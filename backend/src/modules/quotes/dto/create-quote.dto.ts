import { IsCurrency } from '../../../common/validators/is-currency.decorator';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { QuoteItemStrategyDto } from '../../price-strategies/dto/price-strategy.dto';
import { MeasurementType } from '../../../common/enums/measurement-type.enum';
import {
  OwnerSettlementType,
  SaleStockSource,
} from '../../../common/enums/sale-source.enum';
import { QuoteLineKind } from '../../../common/enums/quote-status.enum';
import { BatchPlateItemDto } from '../../materials/dto/batch-create-plates.dto';
import { IsPromisedDay } from '../../../common/validators/is-promised-day.decorator';

export class QuoteItemDto {
  // KDV oranı (yüzde); yalnız işletmede KDV açıkken kullanılır, verilmezse varsayılan oran.
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  vatRate?: number;

  // Tevkifat payı (n/10): 0–10.
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10)
  withholdingTenths?: number;

  // Bu kaleme özel makine; boş → teklifin makinesi (yalnız rapor ve üretim kuyruğu; fiyatı/cariyi değiştirmez).
  @IsOptional()
  @IsUUID()
  machineId?: string;

  @IsEnum(QuoteLineKind)
  lineKind: QuoteLineKind;

  // Stoktaki bir malzeme seçildiğinde plaka kimliği. Serbest (stoksuz) kalemde
  // boş bırakılır; bu durumda itemName + ölçü/fiyat ile satılır.
  @IsOptional()
  @IsUUID()
  plateId?: string;

  // Serbest (stoksuz) kalemde malzemenin adı — fiş/ekstrede görünür.
  @IsOptional()
  @IsString()
  itemName?: string;

  /**
   * Stoksuz kalemde ad ürün türünden üretilsin (kategori seçildi, ad elle değiştirilmedi): ad saklanmaz,
   * her okunuşta türden + ebattan üretilir (`itemName` yalnız yedek).
   */
  @IsOptional()
  @IsBoolean()
  nameAuto?: boolean;

  @IsOptional()
  @IsString()
  description?: string;

  @IsNumber()
  @Min(0.01)
  quantity: number;

  // SALE: birim satış fiyatı; PROCESSING: birim işleme ücreti (rate).
  @IsNumber()
  @Min(0)
  unitPrice: number;

  // Kaleme özel işlenme/tamamlanma tarihi (opsiyonel). Dönüşümde işleme işinin
  // processedAt'ine (ve tamamlanmış eklenirse completedAt'ine) / satışın
  // saleDate'ine yansır.
  @IsOptional()
  @IsDateString()
  itemDate?: string;

  /**
   * Teklifi kaydederken AYNI İŞLEMDE stoğa eklenecek malzeme ("işe özel
   * malzeme", müşterinin X tarihinde getirdiği levha…). Ürün türü kimlikle ya
   * da adla verilir (yoksa açılır); `addedAt` malzemenin geliş tarihidir.
   * Verilirse plateId yerine kullanılır: oluşan stok kalemi bu kalemin
   * malzemesi olur.
   */
  @IsOptional()
  @ValidateNested()
  @Type(() => BatchPlateItemDto)
  newMaterial?: BatchPlateItemDto;

  /** Stoksuz kalemin ürün türü (yalnız tarif: fiyat önerisi ve düzenleme için; stok hareketi yok). */
  @IsOptional()
  @IsUUID()
  templateId?: string;

  // ── SERVICE kalemi ──
  @IsOptional()
  @IsUUID()
  serviceTypeId?: string;

  @IsOptional()
  @IsUUID()
  serviceTierId?: string;

  /** Kademeyi seçtiren ölçü (ör. harf boyu, cm). */
  @IsOptional()
  @IsNumber()
  @Min(0)
  measureValue?: number;

  /** Asgari fiyatlandırma: 'apply' uygula / 'skip' uygulama; verilmezse teklif geneli. */
  @IsOptional()
  @IsIn(['apply', 'skip'])
  minimumMode?: 'apply' | 'skip';

  /**
   * Tabaka malzemede tabakanın tamamı kullanıldı (varsayılan: evet) ya da yalnız kesilen parça
   * (false: kalan stokta kalır).
   */
  @IsOptional()
  @IsBoolean()
  consumeWhole?: boolean;

  // ── PROCESSING kalemi ──
  @IsOptional()
  @IsEnum(MeasurementType)
  billingUnit?: MeasurementType;

  @IsOptional()
  @IsNumber()
  @Min(0)
  widthMm?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  heightMm?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  lengthMeters?: number;

  /** Fiyat stratejisiyle hesaplanan kalem (yalnız işleme). */
  @IsOptional()
  @ValidateNested()
  @Type(() => QuoteItemStrategyDto)
  strategy?: QuoteItemStrategyDto;

  // TIME birimi: işin toplam süresi (dakika). Asgari süre sunucuda uygulanır.
  @IsOptional()
  @IsNumber()
  @Min(0)
  durationMinutes?: number;

  // ── SALE kalemi ──
  @IsOptional()
  @IsEnum(SaleStockSource)
  stockSource?: SaleStockSource;

  @IsOptional()
  @IsEnum(OwnerSettlementType)
  ownerSettlement?: OwnerSettlementType;

  @IsOptional()
  @IsNumber()
  @Min(0)
  ownerAmount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  commissionPercent?: number;
}

export class CreateQuoteDto {
  // Fiyatlar KDV hariç mi dahil mi ('none': bu belgede KDV yok); verilmezse işletme ayarı.
  @IsOptional()
  @IsIn(['excluded', 'included', 'none'])
  vatMode?: 'excluded' | 'included' | 'none';

  // Ödeme koşulu (gün); verilmezse müşteri varsayılanı, o da yoksa işletme varsayılanı.
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(720)
  paymentTermDays?: number;

  @IsUUID()
  buyerCustomerId: string;

  // İşin yapıldığı makine (yalnız rapor ve üretim kuyruğu; fiyatı/cariyi değiştirmez).
  @IsOptional()
  @IsUUID()
  machineId?: string;

  @IsOptional()
  @IsUUID()
  ownerCustomerId?: string;

  @IsOptional()
  @IsUUID()
  warehouseId?: string;

  @IsOptional()
  @IsDateString()
  validUntil?: string;

  @IsOptional()
  @IsString()
  @IsCurrency()
  currency?: string;

  @IsOptional()
  @IsString()
  note?: string;

  /** Teklif tarihi (geriye dönük giriş). Boşsa şimdi. */
  @IsOptional()
  @IsDateString()
  quoteDate?: string;

  /**
   * Müşteriye söz verilen teslim günü (YYYY-MM-DD); dönüşümde bütün işlere geçer. Müşteri görmez.
   * Düzenlemede verilmezse kayıtlı gün korunur, null kaldırır.
   */
  @IsPromisedDay()
  promisedDate?: string | null;

  /**
   * Runner bu teklif için kendiliğinden klasör açmasın. Verilmezse: teklif
   * tarihi bugünden önceyse true (geriye dönük kayıt), değilse false.
   */
  @IsOptional()
  @IsBoolean()
  skipFolders?: boolean;

  /**
   * Kaydederken tek adımda ilerlet (yeni teklifte): 'convert' → kabul et ve
   * satış/işleme kayıtlarına dönüştür; 'complete' → bunlara ek olarak işleme
   * işlerini kalem tarihleriyle TAMAMLANMIŞ yap. Geriye dönük girişte üç
   * ayrı tıklama yerine tek tık.
   */
  @IsOptional()
  @IsIn(['convert', 'complete'])
  finalize?: 'convert' | 'complete';

  /**
   * Ekranda görülen teklifin bir kaleminin kimliği. Teklif düzenlenince kalemler yeniden yazılır: kimlik artık teklifte
   * yoksa teklif bu arada değişmiştir ve işlem yapılmaz (409). Yalnız düzenlemede.
   */
  @IsOptional()
  @IsUUID()
  seenItemId?: string;

  /** Düzenlemede: müşterinin bekleyen değişiklik isteği bu kayıtla kabul edildi (müşteri bağlantıda görür). */
  @IsOptional()
  @IsBoolean()
  acceptRevision?: boolean;

  /** Yeni teklifte: müşterinin değişiklik istediği bu teklifin yerine verilir; numarası "eski/2" olur. */
  @IsOptional()
  @IsUUID()
  replacesId?: string;

  /** Yeni teklifle birlikte müşteriye yazılan kısa açıklama. */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  replyNote?: string;

  /**
   * Toplam fiyat: kalemlerin fiyatı yerine tek tutar (KDV biçimi kalemlerdeki gibi). Verilirse kalemlerin birim fiyatı
   * yalnız iç paylaştırmanın ağırlığıdır ve müşteri kalem fiyatı görmez.
   */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(999_999_999)
  totalPrice?: number;

  /** Bu teklifte hizmet kombinasyonu indirimi uygulanmasın (kendiliğinden eklenen satır kaldırıldı). */
  @IsOptional()
  @IsBoolean()
  discountOff?: boolean;

  /** Bu teklifte asgari fiyatlandırma uygulanmasın (kalemdeki tercih ezer). */
  @IsOptional()
  @IsBoolean()
  minimumOff?: boolean;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => QuoteItemDto)
  items: QuoteItemDto[];
}
