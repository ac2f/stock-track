import { Column, Entity, Index, JoinColumn, OneToOne } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';
import { Shop } from '../../shops/entities/shop.entity';

/** Bir günün çalışma saati: kapalı ya da "HH:MM" aralığı. Dizinin 0. öğesi Pazartesi. */
export interface DayHours {
  closed: boolean;
  open?: string;
  close?: string;
}

/** Hangi iletişim bilgileri herkese açık sayfada görünür (işletme seçer; öntanımlı hiçbiri). */
export interface ContactShow {
  phone?: boolean;
  whatsapp?: boolean;
  website?: boolean;
}

/**
 * İşletmenin (dükkân ya da şube) herkese açık profili (vitrin). Ad, il/ilçe, telefon ve web `shops` satırından,
 * iş kolları `shop_labels`ten, logo onaylı `app_settings.business_logo`dan gelir; burada yalnız vitrine özgü alanlar var.
 *
 * Dükkâna bağlı varlık DEĞİLDİR (ShopScopedEntity değil): herkese açık uçlar dükkân bağlamı olmadan okur ve sorgular
 * `shop_id` koşulunu açıkça yazar. Yalnız merkezde yaşar, yerel sunuculara eşitlenmez (sync-tables.ts).
 */
@Entity('shop_profiles')
export class ShopProfile extends BaseEntity {
  @Index({ unique: true })
  @Column({ name: 'shop_id', type: 'uuid' })
  shopId: string;

  @OneToOne(() => Shop, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'shop_id' })
  shop?: Shop;

  /** Adres çubuğundaki kısa ad (/i/<slug>); Türkçe karakterleri dönüştürülmüş, benzersiz. */
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 60 })
  slug: string;

  /** Profil herkese açık mı? Öntanımlı KAPALI (işletme bilerek açar). */
  @Index()
  @Column({ name: 'is_public', default: false })
  isPublic: boolean;

  /** Kısa tanıtım (düz metin; arayüz kaçırarak gösterir). */
  @Column({ type: 'varchar', length: 1000, nullable: true })
  intro?: string | null;

  /** Haftalık çalışma saatleri (7 öğe, Pazartesi'den) ya da boş. */
  @Column({ type: 'jsonb', nullable: true })
  hours?: DayHours[] | null;

  /** WhatsApp numarası (yalnız `contactShow.whatsapp` açıksa yayımlanır). */
  @Column({ type: 'varchar', length: 40, nullable: true })
  whatsapp?: string | null;

  @Column({ name: 'contact_show', type: 'jsonb', default: () => "'{}'" })
  contactShow: ContactShow;

  /** İşletme yorum alabilir mi? (Profil açıksa öntanımlı açık.) */
  @Column({ name: 'reviews_enabled', default: true })
  reviewsEnabled: boolean;

  /** İşletme başka işletmelere yorum yapabilir mi? (öntanımlı açık) */
  @Column({ name: 'can_review', default: true })
  canReview: boolean;

  /** Vitrindeki hesaplayıcıda "Teklif iste" düğmesi çıksın mı? Öntanımlı KAPALI (işletme bilerek açar). */
  @Column({ name: 'quote_requests_enabled', default: false })
  quoteRequestsEnabled: boolean;

  /** Sistem sahibi profili yayından kaldırdı (moderasyon); işletme tekrar açamaz. */
  @Column({ name: 'moderation_hidden', default: false })
  moderationHidden: boolean;

  @Column({ name: 'moderation_note', type: 'varchar', length: 300, nullable: true })
  moderationNote?: string | null;

  @Column({ name: 'moderated_at', type: 'timestamptz', nullable: true })
  moderatedAt?: Date | null;
}
