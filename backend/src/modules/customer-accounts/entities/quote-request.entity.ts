import { Column, Entity, Index } from 'typeorm';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';

export type QuoteRequestStatus = 'new' | 'seen' | 'converting' | 'quoted' | 'declined' | 'cancelled';

/** Müşteriye "açık" (işletmenin yanıt vermediği) talep durumları. */
export const OPEN_REQUEST_STATUSES: QuoteRequestStatus[] = ['new', 'seen'];

/** Vitrindeki hesaplayıcıda seçilen hizmet, ölçü ve miktar (istek anındaki kopya; tutar o an görülen tahmindir). */
export interface ShowcasePick {
  typeId: string;
  typeName: string;
  measureLabel: string | null;
  measure: number | null;
  quantity: number;
  unit: string;
  estimate: number | null;
  currency: string | null;
}

/**
 * Müşteri hesabının bir işletmeye gönderdiği teklif talebi. İşletmeye aittir (dükkâna bağlı: işletmenin
 * sorguları kendiliğinden kendi talepleriyle süzülür); müşteri tarafı `account_id` ile açıkça süzer.
 *
 * Müşterinin iletişim bilgisi talep anındaki KOPYADIR: işletme yalnız kendisine gönderilen talepteki bilgiyi
 * görür, müşteri hesabının kendisini (diğer talepleri, bağları) asla görmez.
 */
@Entity('quote_requests')
@Index(['shopId', 'status'])
@Index(['accountId', 'createdAt'])
export class QuoteRequest extends ShopScopedEntity {
  /** Talebi gönderen müşteri hesabı; vitrinden üye olmadan gönderilen istekte boştur. */
  @Column({ name: 'account_id', type: 'uuid', nullable: true })
  accountId?: string | null;

  /** Nereden geldi: müşteri hesabından ya da herkese açık vitrin sayfasından. */
  @Column({ type: 'varchar', length: 12, default: 'account' })
  source: 'account' | 'showcase';

  @Column({ name: 'showcase_pick', type: 'jsonb', nullable: true })
  showcasePick?: ShowcasePick | null;

  @Column({ type: 'varchar', length: 120 })
  title: string;

  @Column({ type: 'text' })
  description: string;

  @Column({ name: 'width_mm', type: 'numeric', precision: 10, scale: 1, nullable: true })
  widthMm?: number | null;

  @Column({ name: 'height_mm', type: 'numeric', precision: 10, scale: 1, nullable: true })
  heightMm?: number | null;

  @Column({ type: 'int', default: 1 })
  quantity: number;

  @Column({ name: 'material_preference', type: 'varchar', length: 300, nullable: true })
  materialPreference?: string | null;

  /** Müşterinin istediği teslim tarihi (bilgi). */
  @Column({ name: 'needed_by', type: 'date', nullable: true })
  neededBy?: string | null;

  // ── Müşteri bilgisi (talep anındaki kopya) ──
  @Column({ name: 'contact_name', type: 'varchar', length: 120 })
  contactName: string;

  @Column({ name: 'company_name', type: 'varchar', length: 160, nullable: true })
  companyName?: string | null;

  @Column({ name: 'contact_phone', type: 'varchar', length: 40 })
  contactPhone: string;

  @Column({ name: 'contact_email', type: 'varchar', length: 160 })
  contactEmail: string;

  @Column({ type: 'varchar', length: 60, nullable: true })
  province?: string | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  district?: string | null;

  /** Müşteri bu talepte fatura bilgisini paylaştı mı? (Paylaşmadıysa vergi/TC no aşağıda boştur.) */
  @Column({ name: 'share_billing', default: false })
  shareBilling: boolean;

  @Column({ name: 'tax_id', type: 'varchar', length: 11, nullable: true })
  taxId?: string | null;

  @Column({ name: 'tax_office', type: 'varchar', length: 80, nullable: true })
  taxOffice?: string | null;

  // ── İşletmenin yanıtı ──
  @Column({ type: 'varchar', length: 16, default: 'new' })
  status: QuoteRequestStatus;

  @Column({ name: 'seen_at', type: 'timestamptz', nullable: true })
  seenAt?: Date | null;

  @Column({ name: 'decided_at', type: 'timestamptz', nullable: true })
  decidedAt?: Date | null;

  @Column({ name: 'decline_reason', type: 'varchar', length: 300, nullable: true })
  declineReason?: string | null;

  /** Talepten açılan ya da eşleşen müşteri (cari) kaydı. */
  @Column({ name: 'customer_id', type: 'uuid', nullable: true })
  customerId?: string | null;

  /** Talepten açılan teklif taslağı. */
  @Index()
  @Column({ name: 'quote_id', type: 'uuid', nullable: true })
  quoteId?: string | null;

  @Column({ name: 'attachment_count', type: 'int', default: 0 })
  attachmentCount: number;
}
