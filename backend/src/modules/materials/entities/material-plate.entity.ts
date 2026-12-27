import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
} from 'typeorm';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';
import {
  MeasurementType,
  UnitOfMeasure,
} from '../../../common/enums/measurement-type.enum';
import { derivePlateName, plateKindName, usedPlateName, UsedSize } from '../plate-name.util';
import { isSimpleCatalog } from '../../../common/shop/catalog-mode';
import { MaterialTemplate } from './material-template.entity';
import { SupplierMaterialPrice } from './supplier-material-price.entity';

/**
 * Stok kalemi (SKU). Tarihsel adıyla "plaka" olsa da artık genel bir malzemedir:
 * tabaka (AREA, m²), rulo/şerit (LENGTH, metre — ör. kutu harf profili), adet ya da kg.
 *
 * Her kalem bir şablondan türer; en/boy/kalınlık ölçüm tipine göre opsiyoneldir
 * (rulo malzemede yükseklik/malzeme gibi nitelikler `attributes` içinde tutulur).
 * Depo bazlı miktar `StockLevel`'da; `quantityInStock` işletme stoğunun toplam cache'idir.
 */
@Entity('material_plates')
// (brand, color) indeksi kaldırıldı: sorgular hep dükkân süzgeciyle ve katlanmış/ILIKE aramayla gelir,
// btree bunu hiç kullanmaz; yalnız her yazımı ve diski yavaşlatıyordu.
@Index(['templateId'])
@Index(['shopId', 'sku'], { unique: true, where: '"sku" IS NOT NULL' })
export class MaterialPlate extends ShopScopedEntity {
  @ManyToOne(() => MaterialTemplate, (template) => template.plates, {
    eager: true,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'template_id' })
  template: MaterialTemplate;

  @Column({ name: 'template_id' })
  templateId: string;

  /**
   * Eski "elle yazılmış ad" sütunu. Artık YAZILMAZ: ad her zaman kalemin alanlarından türetilir; eski
   * değerler açılışta silinir (catalog-names-migration.ts). Sütun, eski sürümlü yerel sunucularla şema
   * uyumu için durur; okunmaz.
   */
  @Column({ name: 'name', type: 'varchar', nullable: true, select: false })
  customName?: string | null;

  /**
   * Görünen ad: tür + marka[renk kod] + kalınlık x ebat. Basit katalog kipindeki işletmede yalnız türün adı
   * ("Alüminyum Kompozit"); tür yüklenmemişse türetilmiş ad.
   */
  get name(): string {
    const type = this.template?.category?.name?.trim();
    if (type && isSimpleCatalog()) return type;
    return derivePlateName(this);
  }

  /** Kalemde kullanılan ebatla ad (150×300 tabakadan 150×120 → ad 150×120); bkz. usedPlateName. */
  usedName(used: UsedSize): string {
    return usedPlateName(this, used, isSimpleCatalog());
  }

  /** Ebatsız ad: aynı malzemenin tabakaları tek satırda toplanırken; bkz. plateKindName. */
  kindName(): string {
    return plateKindName(this, isSimpleCatalog());
  }

  /** API çıktısı: görünen `name` döner; eski sütun (`customName`) sızmaz. */
  toJSON(): Record<string, unknown> {
    const { customName: _custom, ...rest } = this as unknown as Record<string, unknown>;
    return { ...rest, name: this.name };
  }

  @Column({ nullable: true })
  sku?: string; // stok kodu (TÜR-000123; elle de girilebilir)

  @Column({ nullable: true })
  brand?: string;

  /** Marka kataloğuna işaretçi (ön-doldurma/kategori doğrulaması için). */
  @Column({ name: 'brand_id', type: 'uuid', nullable: true })
  brandId?: string | null;

  @Column({ nullable: true })
  color?: string;

  @Column({ name: 'color_code', nullable: true })
  colorCode?: string;

  /** Renk kataloğuna işaretçi (ön-doldurma/kategori doğrulaması için). */
  @Column({ name: 'color_id', type: 'uuid', nullable: true })
  colorId?: string | null;

  /** Kategori içi alt tür (örn. Pleksi için "Dökme"/"Çekme") — şablondan miras, override edilebilir. */
  @Column({ nullable: true })
  variant?: string;

  /** Ölçüm tipi (şablondan miras). m² hesabı yalnızca AREA'da uygulanır. */
  @Column({
    name: 'measurement_type',
    type: 'enum',
    enum: MeasurementType,
    default: MeasurementType.AREA,
  })
  measurementType: MeasurementType;

  /** Stok miktarının birimi (m² / metre / adet / kg). */
  @Column({
    name: 'unit_of_measure',
    type: 'enum',
    enum: UnitOfMeasure,
    default: UnitOfMeasure.PIECE,
  })
  unitOfMeasure: UnitOfMeasure;

  // Boyutlar ölçüm tipine göre opsiyoneldir (rulo malzemede en/boy gerekmez).
  @Column({
    name: 'width_mm',
    type: 'numeric',
    precision: 10,
    scale: 2,
    nullable: true,
  })
  widthMm?: number | null; // en

  @Column({
    name: 'height_mm',
    type: 'numeric',
    precision: 10,
    scale: 2,
    nullable: true,
  })
  heightMm?: number | null; // boy (tabaka) / profil yüksekliği değil — yükseklik attributes'ta

  /** Ebat kataloğuna işaretçi (ön-doldurma/kategori doğrulaması için). */
  @Column({ name: 'size_id', type: 'uuid', nullable: true })
  sizeId?: string | null;

  @Column({
    name: 'thickness_mm',
    type: 'numeric',
    precision: 8,
    scale: 2,
    nullable: true,
  })
  thicknessMm?: number | null; // kalınlık

  /** Kalınlık kataloğuna işaretçi (ön-doldurma/kategori doğrulaması için). */
  @Column({ name: 'thickness_id', type: 'uuid', nullable: true })
  thicknessId?: string | null;

  /**
   * Kaleme özel ek nitelikler. Rulo/şerit için tipik:
   * { malzeme: 'galvaniz'|'aluminyum', yukseklikCm: 7, ... }
   */
  @Column({ type: 'jsonb', default: {} })
  attributes: Record<string, unknown>;

  @Column({
    name: 'quantity_in_stock',
    type: 'numeric',
    precision: 12,
    scale: 2,
    default: 0,
  })
  quantityInStock: number;

  @Column({
    name: 'reorder_level',
    type: 'numeric',
    precision: 12,
    scale: 2,
    nullable: true,
  })
  reorderLevel?: number;

  /** Kaleme/parçaya edinilme (stoğa giriş) tarihi — elle ayarlanabilir, proje dosyasını bulmaya yarar. */
  @Column({ name: 'added_at', type: 'date', nullable: true })
  addedAt?: string | null;

  /** İşlenme (kesim/üretim) tarihi — opsiyonel; o tarihteki proje dosyasını bulmaya yarar. */
  @Column({ name: 'processed_at', type: 'date', nullable: true })
  processedAt?: string | null;

  @Column({ name: 'is_active', default: true })
  isActive: boolean;

  /**
   * Perakende (liste) birim fiyatı — satış fiyatı bunun üzerine kâr yüzdesi
   * eklenerek hesaplanır. Ölçü birimi malzemenin ölçüm tipiyle aynıdır:
   * tabaka → m², şerit/rulo → metre, diğer → adet. Boşsa satış fiyatı
   * önerilmez (elle girilir).
   */
  @Column({
    name: 'retail_price',
    type: 'numeric',
    precision: 14,
    scale: 2,
    nullable: true,
  })
  retailPrice?: number | null;

  /**
   * Perakende fiyatın para birimi (TRY / USD / EUR). Satış önerisi baz para
   * birimine çevrilerek hesaplanır, girilen değer olduğu gibi saklanır.
   */
  @Column({ name: 'retail_currency', length: 3, default: 'TRY' })
  retailCurrency: string;

  /**
   * Bu malzemeye özel kâr yüzdesi. Boşsa ayarlardaki genel kâr yüzdesi
   * kullanılır (Ayarlar › Fiyatlandırma).
   */
  @Column({
    name: 'markup_percent',
    type: 'numeric',
    precision: 6,
    scale: 2,
    nullable: true,
  })
  markupPercent?: number | null;

  @OneToMany(() => SupplierMaterialPrice, (price) => price.plate)
  supplierPrices?: SupplierMaterialPrice[];
}
