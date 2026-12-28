import { totalAreaM2 } from '../../../common/utils/area.util';
import { exactUnitPrice } from '../../../common/utils/unit-price';
import { AfterLoad, Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { lineMaterialName } from '../../materials/line-name';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';
import {
  OwnerSettlementType,
  SaleStockSource,
} from '../../../common/enums/sale-source.enum';
import { MeasurementType } from '../../../common/enums/measurement-type.enum';
import { MaterialPlate } from '../../materials/entities/material-plate.entity';
import { Sale } from './sale.entity';

/** Satış kalemi — bir malzemeden kaç birim, hangi fiyata, hangi stok kaynağıyla. */
@Entity('sale_items')
@Index(['saleId'])
// Kalemin satış geçmişi / işletmeler arası izleme / kalem silme denetimi: plakaya göre arama (FK'ye PG indeks açmaz).
@Index(['plateId'])
export class SaleItem extends ShopScopedEntity {
  @ManyToOne(() => Sale, (sale) => sale.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sale_id' })
  sale: Sale;

  @Column({ name: 'sale_id' })
  saleId: string;

  // Serbest (stoksuz) kalemde plaka yoktur → nullable.
  @ManyToOne(() => MaterialPlate, { eager: true, nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'plate_id' })
  plate?: MaterialPlate | null;

  @Column({ name: 'plate_id', type: 'uuid', nullable: true })
  plateId?: string | null;

  /** Serbest (stoksuz) kalemde malzeme adı; plaka seçilen kalemde null. */
  @Column({ name: 'item_name', type: 'varchar', nullable: true })
  itemName?: string | null;

  /** Serbest kalemde fiyatlama birimi (m²/metre/adet); plaka varsa null (ölçüm tipinden gelir). */
  @Column({
    name: 'billing_unit',
    type: 'enum',
    enum: MeasurementType,
    nullable: true,
  })
  billingUnit?: MeasurementType | null;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  quantity: number;

  // Tabaka (AREA) satışında satılan ebat (mm) — fiş/raporda m² göstermek için.
  @Column({ name: 'width_mm', type: 'numeric', precision: 10, scale: 2, nullable: true })
  widthMm?: number | null;

  @Column({ name: 'height_mm', type: 'numeric', precision: 10, scale: 2, nullable: true })
  heightMm?: number | null;

  @Column({ name: 'unit_price', type: 'numeric', precision: 14, scale: 2 })
  unitPrice: number;

  @Column({ name: 'line_total', type: 'numeric', precision: 14, scale: 2 })
  lineTotal: number;

  /** Kuruşun altındaki fiyat (0,125) sütunda yuvarlanır; okunurken tutardan geri bulunur. */
  @AfterLoad()
  protected restoreUnitPrice(): void {
    if (this.unitPrice == null || this.lineTotal == null || this.quantity == null) return;
    const unit = this.billingUnit ?? this.plate?.measurementType;
    const [w, h, n] = [Number(this.widthMm), Number(this.heightMm), Number(this.quantity)];
    const measure = unit === MeasurementType.AREA && w > 0 && h > 0 && n > 0 ? totalAreaM2(w, h, n) : n;
    const exact = exactUnitPrice(measure, this.unitPrice, this.lineTotal);
    if (exact !== Number(this.unitPrice)) this.unitPrice = exact;
  }

  /** Stok kaynağı: kendi stok / konsinye-takipli / takipsiz. Serbest kalemde null. */
  @Column({ name: 'stock_source', type: 'enum', enum: SaleStockSource, nullable: true })
  stockSource?: SaleStockSource | null;

  // Üçüncü kişi malzemesinde sahip payının belirlenme yöntemi.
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

  /** Bu kalemden sahibe yansıyan tutar (işlem para biriminde). */
  @Column({ name: 'owner_amount', type: 'numeric', precision: 14, scale: 2, default: 0 })
  ownerAmount: number;

  // ── Stok iadesi için tüketim izleme (satış geri alınırken kullanılır) ──
  /** Tabaka (AREA) satışında stoktan düşülen EN (mm). İadede bu kadar en eklenir. */
  @Column({ name: 'consumed_width_mm', type: 'numeric', precision: 10, scale: 2, nullable: true })
  consumedWidthMm?: number | null;

  /** Tabaka (AREA) satışında stoktan düşülen BOY (mm). İadede bu kadar boy eklenir. */
  @Column({ name: 'consumed_height_mm', type: 'numeric', precision: 10, scale: 2, nullable: true })
  consumedHeightMm?: number | null;

  /** AREA dışı satışta stoktan düşülen adet/metre. İadede bu kadar geri eklenir. */
  @Column({ name: 'consumed_quantity', type: 'numeric', precision: 12, scale: 2, default: 0 })
  consumedQuantity: number;

  /** İşin yapıldığı makine (yalnız "makine kazancı" raporu; müşteriye gösterilmez). */
  @Column({ name: 'machine_id', type: 'uuid', nullable: true })
  machineId?: string | null;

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
    return { ...(this as unknown as Record<string, unknown>), displayName: lineMaterialName(this, '') || null };
  }
}
