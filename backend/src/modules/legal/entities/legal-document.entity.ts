import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';

/**
 * Yasal metin türleri. `marketing` ve `cookie` isteğe bağlıdır (öntanımlı `required=false`).
 * `dpa`: işletme ile hizmet sağlayıcı arasındaki veri işleme şartları; `customer`: müşteri hesabı
 * (son müşteri) koşulları ve aydınlatma metni.
 */
export const LEGAL_KINDS = ['privacy', 'terms', 'dpa', 'customer', 'consent', 'cookie', 'marketing'] as const;
export type LegalKind = (typeof LEGAL_KINDS)[number];

export const LEGAL_KIND_LABELS: Record<LegalKind, string> = {
  privacy: 'Aydınlatma metni (KVKK)',
  terms: 'Kullanım şartları',
  dpa: 'Veri işleme şartları (işletme)',
  customer: 'Müşteri hesabı koşulları ve aydınlatma',
  consent: 'Açık rıza metni',
  cookie: 'Çerez politikası',
  marketing: 'Pazarlama (ticari ileti) izni',
};

/** Metni kimin kabul edeceği: işletme hesapları, müşteri hesapları ya da herkes. */
export type LegalAudience = 'business' | 'customer' | 'all';

export const LEGAL_AUDIENCE: Record<LegalKind, LegalAudience> = {
  privacy: 'business',
  terms: 'business',
  dpa: 'business',
  customer: 'customer',
  consent: 'all',
  cookie: 'all',
  marketing: 'all',
};

/** Bu tür, verilen hesap türüne gösterilir mi? */
export const legalAppliesTo = (kind: LegalKind, account: 'business' | 'customer'): boolean =>
  LEGAL_AUDIENCE[kind] === 'all' || LEGAL_AUDIENCE[kind] === account;

export type LegalStatus = 'draft' | 'published' | 'retired';

/**
 * Sürümlü yasal metin. Yayımlanan sürüm değiştirilmez; düzeltme yeni sürümdür.
 * Bir türün en son yayımlanan sürümü geçerlidir; `required` ise kullanıcılar
 * yeni sürümü kabul edene dek (ya da kayıtta) onay kutusuyla karşılaşır.
 * Dükkâna bağlı değildir: sistem sahibi (platform) yönetir.
 */
@Entity('legal_documents')
@Index('ux_legal_documents_kind_version', ['kind', 'version'], { unique: true })
export class LegalDocument extends BaseEntity {
  @Column({ type: 'varchar', length: 24 })
  kind: LegalKind;

  @Column({ type: 'int' })
  version: number;

  @Column({ type: 'varchar', length: 200 })
  title: string;

  /** Düz metin (arayüzde satır sonları korunarak gösterilir). */
  @Column({ type: 'text' })
  body: string;

  @Column({ type: 'varchar', length: 12, default: 'draft' })
  status: LegalStatus;

  /** Zorunlu: kabul edilmeden kayıt/kullanım olmaz. İsteğe bağlılar ayrı ve geri alınabilir. */
  @Column({ type: 'boolean', default: true })
  required: boolean;

  @Column({ name: 'published_at', type: 'timestamptz', nullable: true })
  publishedAt: Date | null;

  @Column({ name: 'created_by_id', type: 'uuid', nullable: true })
  createdById: string | null;
}
