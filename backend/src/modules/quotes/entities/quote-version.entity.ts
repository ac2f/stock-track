import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';
import { Quote } from './quote.entity';

/** Müşterinin bir teklif hâline verdiği yanıt (bağlantıdan ya da müşteri panelinden). */
export interface QuoteAnswer {
  at: string;
  decision: 'accepted' | 'rejected' | 'revision' | 'note' | 'reply_accepted' | 'reply_rejected' | 'reply_new';
  note: string | null;
  name: string | null;
}

/**
 * Teklifin müşteriye gönderilmiş ve sonradan değiştirilmiş hâli (docs/DATABASE.md). Güncel hâl `quotes`'tadır; kayıt
 * değişiklikten hemen önceki içeriği tutar. Yalnız işletme görür: müşteriye giden hiçbir çıktıda yer almaz.
 */
@Entity('quote_versions')
@Index(['quoteId', 'version'], { unique: true })
export class QuoteVersion extends ShopScopedEntity {
  @ManyToOne(() => Quote, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'quote_id' })
  quote?: Quote;

  @Column({ name: 'quote_id', type: 'uuid' })
  quoteId: string;

  /** Kaçıncı hâl (1'den başlar). Güncel hâlin numarası `quotes.version`'dadır. */
  @Column({ type: 'int' })
  version: number;

  @Column({ type: 'numeric', precision: 14, scale: 2 })
  total: number;

  /** Müşteriye gönderildiği an (bilinmiyorsa boş). */
  @Column({ name: 'sent_at', type: 'timestamptz', nullable: true })
  sentAt?: Date | null;

  /** Yerine yenisinin yazıldığı an ve yazan kullanıcı. */
  @Column({ name: 'replaced_at', type: 'timestamptz' })
  replacedAt: Date;

  @Column({ name: 'replaced_by_id', type: 'uuid', nullable: true })
  replacedById?: string | null;

  /** Bu hâl kabul edildiyse kabul anı (kabulden sonraki fiyat düzeltmesi yeni hâl açar). */
  @Column({ name: 'accepted_at', type: 'timestamptz', nullable: true })
  acceptedAt?: Date | null;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  answers: QuoteAnswer[];

  /** Teklifin o hâldeki alanları (not, indirim, KDV, geçerlilik …). */
  @Column({ type: 'jsonb' })
  fields: Record<string, unknown>;

  /** O hâldeki kalemler; `displayName` o günkü görünen addır. */
  @Column({ type: 'jsonb' })
  items: Record<string, unknown>[];
}
