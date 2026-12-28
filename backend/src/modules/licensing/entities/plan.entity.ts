import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';

/**
 * Paket (kiralama planı): sistem sahibinin tanımladığı limitler, açık özellikler, süre ve fiyat bilgisi.
 * İşletmeye `shops.plan` = `key` ile bağlanır (eski serbest metin alanıyla uyumlu: 'standard', 'deneme' ...).
 * Silinmez; pasife alınır (atanmış işletmeler etkilenmez, yalnız yeni atamada görünmez).
 */
@Entity('plans')
export class Plan extends BaseEntity {
  /** İşletmedeki `plan` değeri (küçük harf, boşluksuz). */
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 40 })
  key: string;

  @Column({ type: 'varchar', length: 80 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description?: string | null;

  /** Ek şube (alt işletme) sayısı; null = sınırsız. */
  @Column({ name: 'max_branches', type: 'int', nullable: true, default: 1 })
  maxBranches: number | null;

  /** Çalışan hesabı (hesap sahibi hariç); null = sınırsız. */
  @Column({ name: 'max_employees', type: 'int', nullable: true, default: 1 })
  maxEmployees: number | null;

  /** Aynı anda açık cihaz (hesap sahibi dahil); null = sınırsız. */
  @Column({ name: 'max_devices', type: 'int', nullable: true, default: 2 })
  maxDevices: number | null;

  /** Aktif stok kalemi (material_plates) sayısı; null = sınırsız. Dolunca yalnız yeni ekleme engellenir. */
  @Column({ name: 'max_stock_items', type: 'int', nullable: true, default: 50 })
  maxStockItems: number | null;

  /** Aynı anda bekleyen (taslak/gönderilmiş, süresi geçmemiş) teklif; null = sınırsız. */
  @Column({ name: 'max_pending_quotes', type: 'int', nullable: true, default: 2 })
  maxPendingQuotes: number | null;

  /** Aktif cari müşteri sayısı; null = sınırsız. */
  @Column({ name: 'max_customers', type: 'int', nullable: true, default: 50 })
  maxCustomers: number | null;

  /** Şube başına vitrinde öne çıkarılabilen öğe sayısı; null = sınırsız. */
  @Column({ name: 'max_showcase_featured', type: 'int', nullable: true, default: 1 })
  maxShowcaseFeatured: number | null;

  /** Fiyat stratejisi sayısı; null = sınırsız. Dolunca yalnız yenisi engellenir. */
  @Column({ name: 'max_price_strategies', type: 'int', nullable: true, default: 1 })
  maxPriceStrategies: number | null;

  /** Pakette açık/kapalı özellikler (corel, network, directory, trade); yazılmayan varsayılanına düşer. */
  @Column({ type: 'jsonb', default: () => "'{}'" })
  features: Partial<Record<string, boolean>>;

  /** Onayda verilecek deneme/kiralama süresi (gün); null → platform ayarındaki deneme süresi. 0 → süresiz. */
  @Column({ name: 'duration_days', type: 'int', nullable: true })
  durationDays?: number | null;

  /** Fiyat bilgisi (serbest metin: "₺1.500 / ay"); ödeme alınmaz. */
  @Column({ name: 'price_text', type: 'varchar', length: 120, nullable: true })
  priceText?: string | null;

  @Column({ name: 'is_active', default: true })
  isActive: boolean;

  @Column({ name: 'sort_order', type: 'int', default: 0 })
  sortOrder: number;
}
