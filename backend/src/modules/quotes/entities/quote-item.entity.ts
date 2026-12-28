import { exactUnitPrice } from '../../../common/utils/unit-price';
import { pricedMeasureOrNull } from '../quote-measure';
import { AfterLoad, Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';
import { MeasurementType } from '../../../common/enums/measurement-type.enum';
import {
  OwnerSettlementType,
  SaleStockSource,
} from '../../../common/enums/sale-source.enum';
import { QuoteLineKind } from '../../../common/enums/quote-status.enum';
import { MaterialPlate } from '../../materials/entities/material-plate.entity';
import { MaterialTemplate } from '../../materials/entities/material-template.entity';
import { Quote } from './quote.entity';
import { StoredStrategy, strategyView } from '../../price-strategies/stored-strategy';
import { lineMaterialName } from '../../materials/line-name';

/**
 * Teklif kalemi. `lineKind` türe göre alanları belirler:
 *  - SALE       → satış kalemi (stockSource/ownerSettlement/...).
 *  - PROCESSING → işleme kalemi (billingUnit/en-boy/uzunluk; unitPrice = birim işleme ücreti).
 */
@Entity('quote_items')
@Index(['quoteId'])
@Index(['plateId'])
export class QuoteItem extends ShopScopedEntity {
  @ManyToOne(() => Quote, (q) => q.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'quote_id' })
  quote: Quote;

  @Column({ name: 'quote_id' })
  quoteId: string;

  @Column({ name: 'line_kind', type: 'enum', enum: QuoteLineKind })
  lineKind: QuoteLineKind;

  // Serbest (stoksuz) kalemde plaka yoktur → nullable.
  @ManyToOne(() => MaterialPlate, { eager: true, nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'plate_id' })
  plate?: MaterialPlate | null;

  @Column({ name: 'plate_id', type: 'uuid', nullable: true })
  plateId?: string | null;

  /** Serbest (stoksuz) kalemde malzeme adı; plaka seçilen kalemde null. */
  @Column({ name: 'item_name', type: 'varchar', nullable: true })
  itemName?: string | null;

  @Column({ nullable: true })
  description?: string;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  quantity: number;

  /** Satış: birim satış fiyatı; İşleme: birim işleme ücreti (rate). */
  @Column({ name: 'unit_price', type: 'numeric', precision: 14, scale: 2 })
  unitPrice: number;

  @Column({ name: 'line_total', type: 'numeric', precision: 14, scale: 2 })
  lineTotal: number;

  /** Kuruşun altındaki fiyat (0,125) sütunda yuvarlanır; okunurken tutardan geri bulunur. */
  @AfterLoad()
  protected restoreUnitPrice(): void {
    if (this.unitPrice == null || this.lineTotal == null || this.quantity == null) return;
    const exact = exactUnitPrice(pricedMeasureOrNull(this), this.unitPrice, this.lineTotal);
    if (exact !== Number(this.unitPrice)) this.unitPrice = exact;
  }

  /**
   * Kaleme özel işlenme/teslim tarihi (opsiyonel). Dönüşümde işleme işinin
   * `processedAt`'ine, satış kaleminde (ilk verilen) satışın `saleDate`'ine yansır.
   */
  @Column({ name: 'item_date', type: 'timestamptz', nullable: true })
  itemDate?: Date | null;

  // ── İşleme (PROCESSING) kalemi alanları ──
  @Column({
    name: 'billing_unit',
    type: 'enum',
    enum: MeasurementType,
    nullable: true,
  })
  billingUnit?: MeasurementType | null;

  @Column({
    name: 'width_mm',
    type: 'numeric',
    precision: 10,
    scale: 2,
    nullable: true,
  })
  widthMm?: number | null;

  @Column({
    name: 'height_mm',
    type: 'numeric',
    precision: 10,
    scale: 2,
    nullable: true,
  })
  heightMm?: number | null;

  // Teklif işe dönüştürüldüğü andaki tabaka ölçüsü (kesimden ÖNCE). Dönüşüm
  // plakanın kalan ölçüsünü düşürdüğü için o an kaydedilir; dükkândaki runner
  // takım yolu klasörüne plakanın tam ölçüsünü bununla yazar.
  @Column({
    name: 'sheet_width_mm',
    type: 'numeric',
    precision: 10,
    scale: 2,
    nullable: true,
  })
  sheetWidthMm?: number | null;

  @Column({
    name: 'sheet_height_mm',
    type: 'numeric',
    precision: 10,
    scale: 2,
    nullable: true,
  })
  sheetHeightMm?: number | null;

  // Dönüşüm anında malzemenin sahibi: 'business' (dükkânın stoğu) ya da
  // 'customer' (müşterinin/konsinye malı, kimliği material_owner_id). Runner
  // takım yolu klasörünün belirtecine sahibi yazar; stok sonradan tükenip
  // seviye kaydı silinse de bilinsin diye o an kaydedilir. Eski kalemde boş.
  @Column({ name: 'material_owner_kind', type: 'varchar', length: 10, nullable: true })
  materialOwnerKind?: 'business' | 'customer' | null;

  @Column({ name: 'material_owner_id', type: 'uuid', nullable: true })
  materialOwnerId?: string | null;

  @Column({
    name: 'length_meters',
    type: 'numeric',
    precision: 12,
    scale: 4,
    nullable: true,
  })
  lengthMeters?: number | null;

  /**
   * Süreyle (TIME) faturalanan işin FATURALANAN süresi (dakika) — asgari süre
   * uygulanmış hâli. Birim fiyat saatliktir.
   */
  @Column({
    name: 'duration_minutes',
    type: 'numeric',
    precision: 10,
    scale: 2,
    nullable: true,
  })
  durationMinutes?: number | null;

  // ── Satış (SALE) kalemi alanları ──
  @Column({
    name: 'stock_source',
    type: 'enum',
    enum: SaleStockSource,
    nullable: true,
  })
  stockSource?: SaleStockSource | null;

  @Column({
    name: 'owner_settlement',
    type: 'enum',
    enum: OwnerSettlementType,
    nullable: true,
  })
  ownerSettlement?: OwnerSettlementType | null;

  @Column({
    name: 'commission_percent',
    type: 'numeric',
    precision: 5,
    scale: 2,
    nullable: true,
  })
  commissionPercent?: number | null;

  @Column({
    name: 'owner_amount',
    type: 'numeric',
    precision: 14,
    scale: 2,
    nullable: true,
  })
  ownerAmount?: number | null;

  /**
   * Stoğa HENÜZ girmemiş malzeme (işe özel / yeni gelecek levha): tarifi burada durur, teklif kabul
   * edilince stoğa eklenir ve kalemin plakası olur (plateId dolar, bu alan boşalır). Taslak, gönderilmiş
   * ya da reddedilmiş teklif stoğa hiç dokunmaz.
   */
  @Column({ name: 'new_material', type: 'jsonb', nullable: true })
  newMaterial?: Record<string, unknown> | null;

  /** Stoksuz kalemin ürün türü (tarif; stok hareketi yok): düzenlemede ve fiyat önerisinde kullanılır. */
  @Column({ name: 'template_id', type: 'uuid', nullable: true })
  templateId?: string | null;

  /**
   * Stoksuz kalemin ürün türü (adı her okunuşta türden + kalemin ebadından üretilir). Yabancı anahtar
   * kurulmaz: tür silinse de kalem durur (o zaman saklı `itemName` görünür).
   */
  @ManyToOne(() => MaterialTemplate, { eager: true, nullable: true, createForeignKeyConstraints: false })
  @JoinColumn({ name: 'template_id' })
  template?: MaterialTemplate | null;

  /**
   * true: ad ürün türünden üretilir (kategori seçilmiş, ad elle değiştirilmemiş); `itemName` yalnız tür
   * bulunamazsa görünen yedektir. false/boş: `itemName` kullanıcının yazdığı serbest addır.
   */
  @Column({ name: 'name_auto', type: 'boolean', default: false })
  nameAuto: boolean;

  /** Bu kaleme özel makine (yalnız rapor/kuyruk); boş → teklifin makinesi. */
  @Column({ name: 'machine_id', type: 'uuid', nullable: true })
  machineId?: string | null;

  // ── SERVICE kalemi (hizmet kataloğu) ──
  @Column({ name: 'service_type_id', type: 'uuid', nullable: true })
  serviceTypeId?: string | null;

  @Column({ name: 'service_tier_id', type: 'uuid', nullable: true })
  serviceTierId?: string | null;

  /** Kademeyi seçtiren ölçü (ör. harf boyu, cm). */
  @Column({ name: 'measure_value', type: 'numeric', precision: 10, scale: 2, nullable: true })
  measureValue?: number | null;

  /** Asgari fiyatlandırma tercihi: 'apply' / 'skip'; boş → teklif geneli (Quote.minimumOff). */
  @Column({ name: 'minimum_mode', type: 'varchar', length: 8, nullable: true })
  minimumMode?: 'apply' | 'skip' | null;

  /**
   * Asgari uygulandıysa faturalanan ölçü (m² / metre / adet); tutar bunun üzerinden. Boş → asgari
   * uygulanmadı (süreyle kalemde faturalanan süre durationMinutes'tadır).
   */
  @Column({
    name: 'billed_measure',
    type: 'numeric',
    precision: 14,
    scale: 4,
    nullable: true,
    transformer: { to: (v?: number | null) => v ?? null, from: (v: string | null) => (v == null ? null : Number(v)) },
  })
  billedMeasure?: number | null;

  /**
   * Tabaka malzemede onayda (dönüşümde) tabakanın TAMAMI stoktan düşülür (kalan fire, stokta
   * görünmez); false → yalnız kesilen parça düşülür, kalan stokta kalır. Boş: eski kayıt (parça).
   */
  @Column({ name: 'consume_whole', type: 'boolean', nullable: true })
  consumeWhole?: boolean | null;

  /** Fiyat stratejisi kullanıldıysa o anki hâli, girdileri ve sonucu; strateji sonradan değişse de değişmez. */
  @Column({ type: 'jsonb', nullable: true })
  strategy?: StoredStrategy | null;

  // ── KDV (işletmede KDV açıksa dolar; kapalıyken boş/0 kalır) ──
  /** KDV oranı (yüzde). Boş: KDV uygulanmamış kalem. */
  @Column({ name: 'vat_rate', type: 'numeric', precision: 5, scale: 2, nullable: true })
  vatRate?: number | null;

  /** Tevkifat payı (n/10); 0 = yok. */
  @Column({ name: 'withholding_tenths', type: 'smallint', default: 0 })
  withholdingTenths: number;

  /** Matrah (KDV hariç, iskonto düşülmüş) ve KDV tutarı (kalem başına yuvarlanmış). */
  @Column({ name: 'net_amount', type: 'numeric', precision: 14, scale: 2, nullable: true })
  netAmount?: number | null;

  @Column({ name: 'vat_amount', type: 'numeric', precision: 14, scale: 2, nullable: true })
  vatAmount?: number | null;

  /** API çıktısı: kalemin görünen malzeme adı (kullanılan ebatla / türden) `displayName` olarak eklenir. */
  toJSON(): Record<string, unknown> {
    return { ...(this as unknown as Record<string, unknown>), displayName: lineMaterialName(this, '') || null, strategy: strategyView(this.strategy, this.lineTotal) };
  }
}
