import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';

export type IssuedLicenseKind = 'business' | 'installation';
export type IssuedLicenseStatus = 'active' | 'superseded' | 'revoked';

/**
 * Panelden (Platform › Lisans) üretilen lisansların kayıt defteri: kim, ne zaman, hangi sürüm, hangisinin yerine
 * geçti, iptal. Dükkâna bağlı DEĞİLDİR (yalnız sistem sahibi yönetir; `shop_id` hedef işletmedir).
 *
 * Her düzenleme YENİ sürüm (yeni imzalı anahtar) açar; eski sürüm `superseded` olur. Bir işletmenin en çok bir
 * `active` işletme lisansı vardır (kısmi tekil indeks). İmzalama ÖZEL anahtarı burada ASLA bulunmaz; yalnız
 * imzalı (herkese doğrulanabilir) lisans metni saklanır.
 */
@Entity('issued_licenses')
@Index('uq_issued_licenses_family_version', ['licenseCode', 'version'], { unique: true })
@Index('uq_issued_licenses_one_active', ['shopId'], {
  unique: true,
  where: `"status" = 'active' AND "kind" = 'business' AND "deleted_at" IS NULL`,
})
export class IssuedLicense extends BaseEntity {
  @Column({ type: 'varchar', length: 16 })
  kind: IssuedLicenseKind;

  /** Lisans kodu (sürümler arasında sabit): LB-… (işletme) / LI-… (kurulum). */
  @Column({ name: 'license_code', type: 'varchar', length: 40 })
  licenseCode: string;

  @Column({ type: 'int', default: 1 })
  version: number;

  /** Önceki sürümün kaydı (düzenleme zinciri). */
  @Column({ name: 'previous_id', type: 'uuid', nullable: true })
  previousId?: string | null;

  @Index()
  @Column({ type: 'varchar', length: 16, default: 'active' })
  status: IssuedLicenseStatus;

  /** İşletme lisansında hedef (ana) işletme; kurulum lisansında boş. */
  @Column({ name: 'shop_id', type: 'uuid', nullable: true })
  shopId?: string | null;

  @Column({ type: 'varchar', length: 160 })
  licensee: string;

  @Column({ name: 'plan_key', type: 'varchar', length: 40, nullable: true })
  planKey?: string | null;

  /** İşletme lisansı: şube/çalışan/cihaz/stok/bekleyen teklif/cari limitleri (null = sınırsız). */
  @Column({ type: 'jsonb', nullable: true })
  limits?: Record<string, number | null> | null;

  /** Açık özellikler (işletme lisansı) ya da izinli özellikler (kurulum; null = hepsi). */
  @Column({ type: 'jsonb', nullable: true })
  features?: string[] | null;

  /** Kurulum lisansı: en çok işletme (null = sınırsız). */
  @Column({ name: 'max_businesses', type: 'int', nullable: true })
  maxBusinesses?: number | null;

  /** Son geçerlilik günü (dahil). Kurulum lisansında null = süresiz. */
  @Index()
  @Column({ name: 'expires_at', type: 'date', nullable: true })
  expiresAt?: string | null;

  /** İmzalı lisans metni (STB1… / STL1…). */
  @Column({ name: 'license_key', type: 'text' })
  licenseKey: string;

  @Column({ type: 'text', nullable: true })
  note?: string | null;

  @Column({ name: 'issued_by_id', type: 'uuid', nullable: true })
  issuedById?: string | null;

  @Column({ name: 'issued_by_name', type: 'varchar', length: 120, nullable: true })
  issuedByName?: string | null;

  @Column({ name: 'revoked_at', type: 'timestamptz', nullable: true })
  revokedAt?: Date | null;

  @Column({ name: 'revoked_by_id', type: 'uuid', nullable: true })
  revokedById?: string | null;

  @Column({ name: 'revoke_reason', type: 'varchar', length: 300, nullable: true })
  revokeReason?: string | null;
}
