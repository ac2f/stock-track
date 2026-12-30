import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { lineMaterialName } from '../../materials/line-name';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';
import { MeasurementType } from '../../../common/enums/measurement-type.enum';
import { ProcessingStatus } from '../../../common/enums/processing-status.enum';
import { MaterialPlate } from '../../materials/entities/material-plate.entity';
import { Customer } from '../../customers/entities/customer.entity';
import { User } from '../../users/entities/user.entity';
import { Warehouse } from '../../warehouses/entities/warehouse.entity';
import { Machine } from './machine.entity';
import { ProcessingRate } from './processing-rate.entity';

/**
 * İşleme Kaydı.
 * Ne zaman işlendiği (processed_at) zaman damgasıyla tutulur. Maliyet birime
 * göre hesaplanır: total = quantity_value × rate_per_unit + extra.
 *  - AREA  → quantity_value = m² (en×boy×adet)
 *  - LENGTH→ quantity_value = metre (uzunluk×adet)   [kutu harf makineleri]
 *  - TIME  → quantity_value = saat (süre dk / 60; asgari süre uygulanmış)
 *  - PIECE → quantity_value = adet
 * rate_per_unit, şablondan ya da işlem anındaki dinamik değerden gelir (etkin
 * değer saklanır → geçmişe dönük doğru). Yabancı para işlemde baz tutar tutulur.
 */
@Entity('processing_jobs')
@Index(['customerId', 'processedAt'])
// Kuyruk (durum), teklif/plakaya bağlı işler ve tarihli geçmiş listesi.
@Index(['status'])
@Index(['quoteId'])
@Index(['plateId'])
@Index(['shopId', 'processedAt'])
export class ProcessingJob extends ShopScopedEntity {
  /** İşlenen malzeme. Hizmet işinde (harf büküm, montaj …) malzeme yoktur: boş. */
  @ManyToOne(() => MaterialPlate, { eager: true, nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'plate_id' })
  plate?: MaterialPlate | null;

  @Column({ name: 'plate_id', type: 'uuid', nullable: true })
  plateId?: string | null;

  /** Malzemesiz hizmet işinin adı ("Harf yapıştırma — 10 cm altı"); kuyrukta ve ekstrede görünür. */
  @Column({ type: 'varchar', length: 200, nullable: true })
  title?: string | null;

  /** Hizmet kataloğundaki hizmet türü (hizmet işi ise). */
  @Column({ name: 'service_type_id', type: 'uuid', nullable: true })
  serviceTypeId?: string | null;

  @ManyToOne(() => Customer, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'customer_id' })
  customer?: Customer;

  @Column({ name: 'customer_id', nullable: true })
  customerId?: string;

  @ManyToOne(() => User, { eager: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'processed_by_id' })
  processedBy: User;

  @Column({ name: 'processed_by_id' })
  processedById: string;

  @ManyToOne(() => Warehouse, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'warehouse_id' })
  warehouse?: Warehouse;

  @Column({ name: 'warehouse_id', nullable: true })
  warehouseId?: string;

  @ManyToOne(() => ProcessingRate, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'rate_preset_id' })
  ratePreset?: ProcessingRate;

  @Column({ name: 'rate_preset_id', nullable: true })
  ratePresetId?: string;

  // ── Üretim kuyruğu ──
  @ManyToOne(() => Machine, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'machine_id' })
  machine?: Machine;

  @Column({ name: 'machine_id', type: 'uuid', nullable: true })
  machineId?: string | null;

  // ── İş emri aşaması (modules/field): tasarım → onay → üretim → montaj → teslim ──
  // Üretim durumundan (status; stok/cari etkiler) bağımsızdır: yalnız atölyedeki ilerlemeyi gösterir.
  @Column({ name: 'stage_id', type: 'uuid', nullable: true })
  stageId?: string | null;

  @Column({ name: 'stage_changed_at', type: 'timestamptz', nullable: true })
  stageChangedAt?: Date | null;

  /** Kuyrukta elle verilen sıra (sürükle-bırak). Boşsa kuyruğa giriş zamanına göre sonda. */
  @Column({ name: 'queue_order', type: 'int', nullable: true })
  queueOrder?: number | null;

  /** Üretim/atölye durumu (kuyruk). */
  @Column({
    type: 'enum',
    enum: ProcessingStatus,
    default: ProcessingStatus.PENDING,
  })
  status: ProcessingStatus;

  @Column({ name: 'processed_at', type: 'timestamptz' })
  processedAt: Date;

  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  completedAt?: Date | null;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 1 })
  quantity: number;

  /** Müşteriye söz verilen teslim günü (YYYY-MM-DD). Yalnız işletme görür; boşsa kuyrukta uyarı çıkmaz. */
  @Column({ name: 'promised_date', type: 'date', nullable: true })
  promisedDate?: string | null;

  /** Elle yazılan tahmini süre (dakika). Yalnız "ne zaman biter" hesabı içindir, ücrete girmez. */
  @Column({ name: 'estimated_minutes', type: 'numeric', precision: 9, scale: 1, nullable: true })
  estimatedMinutes?: number | null;

  // Tabaka (AREA) için ölçüler; diğer birimlerde opsiyonel.
  @Column({ name: 'width_mm', type: 'numeric', precision: 10, scale: 2, nullable: true })
  widthMm?: number | null;

  @Column({ name: 'height_mm', type: 'numeric', precision: 10, scale: 2, nullable: true })
  heightMm?: number | null;

  // LENGTH birimi için işlenen uzunluk (metre/adet bazında girilen).
  @Column({ name: 'length_m', type: 'numeric', precision: 12, scale: 4, nullable: true })
  lengthM?: number | null;

  /** TIME birimi: faturalanan süre (dakika, asgari süre uygulanmış). */
  @Column({ name: 'duration_minutes', type: 'numeric', precision: 10, scale: 2, nullable: true })
  durationMinutes?: number | null;

  /** Faturalama birimi (m² / metre / adet). */
  @Column({ name: 'billing_unit', type: 'enum', enum: MeasurementType })
  billingUnit: MeasurementType;

  /** Faturalanan ölçü miktarı (m² / metre / adet — billingUnit'e göre). */
  @Column({ name: 'quantity_value', type: 'numeric', precision: 14, scale: 4 })
  quantityValue: number;

  /** Kombinasyon indiriminin bu işe düşen payı (teklif hizmet paketinden): toplamdan düşülmüştür. */
  @Column({
    name: 'discount_amount',
    type: 'numeric',
    precision: 14,
    scale: 2,
    default: 0,
    transformer: { to: (v?: number | null) => v ?? 0, from: (v: string | null) => (v == null ? 0 : Number(v)) },
  })
  discountAmount: number;

  /**
   * Tabaka malzemede "tabakanın tamamı kullanıldı": tamamlanınca kesilen parça değil tabakanın
   * tamamı stoktan düşülür (kalan fire; teklifte varsayılan budur).
   */
  @Column({ name: 'consume_whole', default: false })
  consumeWhole: boolean;

  /** Etkin birim fiyatı (şablon veya dinamik override). */
  @Column({ name: 'rate_per_unit', type: 'numeric', precision: 14, scale: 2 })
  ratePerUnit: number;

  @Column({ name: 'labor_cost', type: 'numeric', precision: 14, scale: 2 })
  laborCost: number;

  @Column({ name: 'extra_cost', type: 'numeric', precision: 14, scale: 2, default: 0 })
  extraCost: number;

  @Column({ name: 'total_cost', type: 'numeric', precision: 14, scale: 2 })
  totalCost: number;

  // ── Para birimi (yabancı para işlemlerde baz tutar saklanır) ──
  @Column({ length: 3, default: 'TRY' })
  currency: string;

  @Column({ name: 'exchange_rate', type: 'numeric', precision: 18, scale: 6, default: 1 })
  exchangeRate: number;

  @Column({ name: 'base_total_cost', type: 'numeric', precision: 14, scale: 2 })
  baseTotalCost: number;

  /** Müşteri cari hesabına borç olarak yansıtıldı mı. */
  @Column({ name: 'is_billed', default: false })
  isBilled: boolean;

  /**
   * Faturalama tamamlanmaya ertelendi mi (PENDING iş). true ise iş COMPLETED'a
   * geçtiğinde cariye borç (DEBIT) yazılır; false ise oluştururken yazıldı/yazılmaz.
   */
  @Column({ name: 'bill_on_completion', default: false })
  billOnCompletion: boolean;

  /** Toplam fiyatlı teklifin işi: tutarı iç paydır, cariye işle değil teklifin toplamıyla yazılır; müşteriye gösterilmez. */
  @Column({ name: 'in_total', default: false })
  inTotal: boolean;

  /** Stok bu iş için düşüldü mü (tamamlama/iptalde mükerrerliği önler). */
  @Column({ name: 'stock_consumed', default: false })
  stockConsumed: boolean;

  /** Bu iş için fiilen düşülen miktar (iptalde tam bu kadar iade edilir). */
  @Column({ name: 'consumed_quantity', type: 'numeric', precision: 12, scale: 2, default: 0 })
  consumedQuantity: number;

  /**
   * Tabaka (AREA) işinde stoktan düşülen kalan boy (mm). İptalde bu kadar boy
   * tabakaya geri eklenir. AREA dışı işlerde null.
   */
  @Column({ name: 'consumed_height_mm', type: 'numeric', precision: 10, scale: 2, nullable: true })
  consumedHeightMm?: number | null;

  /**
   * Tabaka (AREA) işinde stoktan düşülen kalan EN (mm) — enlemesine (dikey şerit)
   * kesimde kullanılır. İptalde bu kadar en tabakaya geri eklenir. Yoksa null.
   */
  @Column({ name: 'consumed_width_mm', type: 'numeric', precision: 10, scale: 2, nullable: true })
  consumedWidthMm?: number | null;

  /**
   * iyiCAM'in kesim raporundan ÖNERİLEN fire/kalan parça ebadı (mm). Hiçbir
   * şeyi kendiliğinden değiştirmez: "Tamamla"daki fire alanlarını önceden
   * doldurur; stoğa ancak kullanıcı tamamlarken eklenir.
   */
  @Column({ name: 'suggested_offcut_width_mm', type: 'numeric', precision: 10, scale: 2, nullable: true })
  suggestedOffcutWidthMm?: number | null;

  @Column({ name: 'suggested_offcut_height_mm', type: 'numeric', precision: 10, scale: 2, nullable: true })
  suggestedOffcutHeightMm?: number | null;

  @Column({ name: 'suggested_offcut_at', type: 'timestamptz', nullable: true })
  suggestedOffcutAt?: Date | null;

  /** Bu iş bir teklif dönüşümünden geldiyse kaynak teklif (kuyruktan teklife gitmek için). */
  @Column({ name: 'quote_id', type: 'uuid', nullable: true })
  quoteId?: string | null;

  /** Bağlı teklifin fiyatı onaydan sonra düzeltildiyse o an (kuyrukta "fiyat düzeltildi" rozeti). */
  @Column({ name: 'price_edited_at', type: 'timestamptz', nullable: true })
  priceEditedAt?: Date | null;

  @Column({ type: 'text', nullable: true })
  note?: string;

  /** API çıktısı: işlenen malzemenin adı, işlenen ebatla (`displayName`; malzemesiz hizmet işinde boş). */
  toJSON(): Record<string, unknown> {
    return { ...(this as unknown as Record<string, unknown>), displayName: this.plate ? lineMaterialName(this) : null };
  }
}
