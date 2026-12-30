import {
  AfterLoad,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
} from 'typeorm';
import { sortLines } from '../../../common/utils/line-order';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';
import { QuoteStatus } from '../../../common/enums/quote-status.enum';
import { Customer } from '../../customers/entities/customer.entity';
import type { QuoteAnswer } from './quote-version.entity';
import { QuoteItem } from './quote-item.entity';

/**
 * Teklif (proforma). Müşteriye verilen fiyat tahmini; cari/stok hareketi YOK.
 * ACCEPTED olduğunda `convert` ile gerçek Satış ve/veya İşleme kaydına dönüşür.
 * Karışık olabilir: aynı teklifte hem satış hem işleme kalemleri.
 */
@Entity('quotes')
@Index(['buyerCustomerId'])
@Index(['status'])
@Index(['shopId', 'quoteNo'], { unique: true })
// Teklif listesi tarihe göre (varsayılan: son 1 hafta).
@Index(['shopId', 'createdAt'])
export class Quote extends ShopScopedEntity {
  @Column({ name: 'quote_no' })
  quoteNo: string; // ör. TKF-2026-0001

  @ManyToOne(() => Customer, { eager: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'buyer_customer_id' })
  buyerCustomer: Customer;

  @Column({ name: 'buyer_customer_id' })
  buyerCustomerId: string;

  // Satılan malzeme üçüncü kişiye aitse sahibi (konsinye satışları için).
  @ManyToOne(() => Customer, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'owner_customer_id' })
  ownerCustomer?: Customer;

  @Column({ name: 'owner_customer_id', type: 'uuid', nullable: true })
  ownerCustomerId?: string | null;

  // Dönüşümde satışın stok düşeceği depo (opsiyonel).
  @Column({ name: 'warehouse_id', type: 'uuid', nullable: true })
  warehouseId?: string | null;

  @Column({ type: 'enum', enum: QuoteStatus, default: QuoteStatus.DRAFT })
  status: QuoteStatus;

  @Column({ name: 'valid_until', type: 'timestamptz', nullable: true })
  validUntil?: Date | null;

  /**
   * Teklifin tarihi. Geriye dönük girişte (eski bir iş sisteme sonradan
   * işlenirken) gerçek tarih buraya yazılır; boşsa kayıt tarihi (createdAt)
   * geçerlidir. Liste, süzgeç, yazdırma ve dönüşümde oluşan satış/iş tarihleri
   * bunu kullanır.
   */
  @Column({ name: 'quote_date', type: 'timestamptz', nullable: true })
  quoteDate?: Date | null;

  /** Müşteriye söz verilen teslim günü (YYYY-MM-DD); işlere geçer. Yalnız işletme görür, belgeye yazılmaz. */
  @Column({ name: 'promised_date', type: 'date', nullable: true })
  promisedDate?: string | null;

  /**
   * true → dükkân bilgisayarındaki runner bu teklif için KENDİLİĞİNDEN klasör
   * açmaz (geriye dönük kayıt: "bugün" için klasör oluşmasın). Klasör yine de
   * elle istenebilir (request-folders).
   */
  @Column({ name: 'skip_folders', default: false })
  skipFolders: boolean;

  @Column({ length: 3, default: 'TRY' })
  currency: string;

  @Column({
    name: 'exchange_rate',
    type: 'numeric',
    precision: 18,
    scale: 6,
    default: 1,
  })
  exchangeRate: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0 })
  subtotal: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0 })
  total: number;

  /**
   * Hizmet kombinasyonu indirimi (bkz. ServiceBundle): teklif paketteki hizmetlerin hepsini
   * içerdiğinde kendiliğinden uygulanır; teklifte ve belgede ayrı satır olarak görünür.
   * total = subtotal − discountAmount.
   */
  @Column({
    name: 'discount_amount',
    type: 'numeric',
    precision: 14,
    scale: 2,
    default: 0,
    transformer: { to: (v?: number | null) => v ?? 0, from: (v: string | null) => (v == null ? 0 : Number(v)) },
  })
  discountAmount: number;

  @Column({ name: 'discount_label', type: 'varchar', length: 200, nullable: true })
  discountLabel?: string | null;

  @Column({ name: 'discount_bundle_id', type: 'uuid', nullable: true })
  discountBundleId?: string | null;

  /** Kullanıcı bu teklifte kombinasyon indirimini kaldırdı (yeniden hesaplanırken uygulanmaz). */
  @Column({ name: 'discount_off', default: false })
  discountOff: boolean;

  /**
   * Bu teklifte asgari fiyatlandırma (asgari süre / m² / metre / adet) uygulanmasın. Kalemde
   * açıkça seçilen tercih (QuoteItem.minimumMode) bunu ezer.
   */
  @Column({ name: 'minimum_off', default: false })
  minimumOff: boolean;

  @Column({
    name: 'base_total',
    type: 'numeric',
    precision: 14,
    scale: 2,
    default: 0,
  })
  baseTotal: number;

  /** Toplam fiyatlı teklif: kalem fiyatı yok, müşteri yalnız içeriği ve toplamı görür (quote-total.ts). */
  @Column({ name: 'total_only', default: false })
  totalOnly: boolean;

  /** Toplam fiyatlı teklifin işler bitince cariye yazılacak tutarı (ana para birimi); yazılınca 0. */
  @Column({ name: 'total_pending', type: 'numeric', precision: 14, scale: 2, default: 0 })
  totalPending: number;

  @Column({ name: 'converted_sale_id', type: 'uuid', nullable: true })
  convertedSaleId?: string | null;

  @Column({ name: 'converted_at', type: 'timestamptz', nullable: true })
  convertedAt?: Date | null;

  /** Kabul (onay) anı — fiyat düzeltme kapsamı (son 3 gün) bununla ölçülür. */
  @Column({ name: 'accepted_at', type: 'timestamptz', nullable: true })
  acceptedAt?: Date | null;

  /** Onaydan sonra fiyatı en son düzeltildiği an (rozet). */
  @Column({ name: 'price_edited_at', type: 'timestamptz', nullable: true })
  priceEditedAt?: Date | null;

  // ── Bağlantıyla paylaşım ve müşterinin online yanıtı ──
  /** Herkese açık teklif bağlantısının jetonu (/teklif/<jeton>); null = paylaşılmadı. */
  @Index({ unique: true, where: 'share_token IS NOT NULL' })
  @Column({ name: 'share_token', type: 'varchar', length: 64, nullable: true, select: false })
  shareToken?: string | null;

  /** Bağlantıyı oluşturan kullanıcı (online onayda dönüşümü bu kullanıcı adına yapar). */
  @Column({ name: 'shared_by_id', type: 'uuid', nullable: true })
  sharedById?: string | null;

  @Column({ name: 'shared_at', type: 'timestamptz', nullable: true })
  sharedAt?: Date | null;

  /** Müşterinin bağlantıdan verdiği yanıt: accepted | rejected | revision. */
  @Column({ name: 'customer_decision', type: 'varchar', length: 12, nullable: true })
  customerDecision?: string | null;

  @Column({ name: 'customer_decision_note', type: 'text', nullable: true })
  customerDecisionNote?: string | null;

  @Column({ name: 'customer_decided_at', type: 'timestamptz', nullable: true })
  customerDecidedAt?: Date | null;

  /** Bağlantı müşteri tarafından ilk açıldığında (görüldü bilgisi). */
  @Column({ name: 'customer_viewed_at', type: 'timestamptz', nullable: true })
  customerViewedAt?: Date | null;

  /** Müşterinin teklifi en son açtığı an, kaç kez açtığı ve açtığı hâl (`version`). */
  @Column({ name: 'customer_last_viewed_at', type: 'timestamptz', nullable: true })
  customerLastViewedAt?: Date | null;

  @Column({ name: 'customer_view_count', type: 'int', default: 0 })
  customerViewCount: number;

  @Column({ name: 'customer_viewed_version', type: 'int', nullable: true })
  customerViewedVersion?: number | null;

  /** Kaçıncı hâl: müşteriye gönderilmiş hâl her değiştiğinde artar; eskileri `quote_versions`'ta. */
  @Column({ type: 'int', default: 1 })
  version: number;

  /** Güncel hâlin müşteriye gönderildiği an; gönderilmediyse boş. */
  @Column({ name: 'sent_at', type: 'timestamptz', nullable: true })
  sentAt?: Date | null;

  /** Müşterinin güncel hâle verdiği bütün yanıtlar (`customer_decision_note` yalnız sonuncuyu tutar). */
  @Column({ name: 'customer_answers', type: 'jsonb', nullable: true })
  customerAnswers?: QuoteAnswer[] | null;

  // ── Değişiklik isteğine yanıt (quote-reply.ts) ──
  /** İşletmenin son değişiklik isteğine yanıtı: accepted | rejected | new_quote (bu teklif yeni teklif olarak verildi). */
  @Column({ name: 'revision_reply', type: 'varchar', length: 12, nullable: true })
  revisionReply?: string | null;

  @Column({ name: 'revision_reply_note', type: 'text', nullable: true })
  revisionReplyNote?: string | null;

  @Column({ name: 'revision_replied_at', type: 'timestamptz', nullable: true })
  revisionRepliedAt?: Date | null;

  /** Bu teklif hangi teklifin yerine verildi / yerine hangisi verildi (gönderilene dek eskisi yürürlüktedir). */
  @Column({ name: 'replaces_id', type: 'uuid', nullable: true })
  replacesId?: string | null;

  @Column({ name: 'replaced_by_id', type: 'uuid', nullable: true })
  replacedById?: string | null;

  /** Yanıtta: yerine geçtiği ve yerine verilen teklifin numarası (saklanmaz). */
  replacesNo?: string | null;
  replacedByNo?: string | null;

  // ── Takip ──
  /** Kaybedilen (reddedilen) teklifin nedeni: price | time | competitor | no_need | no_answer | other; replaced = yerine yeni teklif verildi (kayıp sayılmaz). */
  @Column({ name: 'lost_reason', type: 'varchar', length: 20, nullable: true })
  lostReason?: string | null;

  @Column({ name: 'lost_note', type: 'text', nullable: true })
  lostNote?: string | null;

  /** Yanıtsız teklif için en son hatırlatma anı. */
  @Column({ name: 'reminded_at', type: 'timestamptz', nullable: true })
  remindedAt?: Date | null;

  @Column({ type: 'text', nullable: true })
  note?: string;

  /**
   * Dükkân bilgisayarındaki runner bu teklifin klasörlerini açtığını
   * bildirdiği an, açtığı müşteri klasörü ve bilgisayarın adı.
   */
  @Column({ name: 'folders_created_at', type: 'timestamptz', nullable: true })
  foldersCreatedAt?: Date | null;

  @Column({ name: 'folders_path', type: 'varchar', length: 500, nullable: true })
  foldersPath?: string | null;

  @Column({ name: 'folders_host', type: 'varchar', length: 120, nullable: true })
  foldersHost?: string | null;

  /** Runner'ın notu (ör. yeniden adlandırılamayan klasör). */
  @Column({ name: 'folders_note', type: 'text', nullable: true })
  foldersNote?: string | null;

  /**
   * Klasörlerin yeniden istendiği an (runner kapalıyken dönüşen ya da
   * klasörü silinen teklif için). Runner bundan sonra açınca düşer.
   */
  @Column({ name: 'folders_requested_at', type: 'timestamptz', nullable: true })
  foldersRequestedAt?: Date | null;

  /**
   * iyiCAM'den (iyi ext pack) gelen son kesim raporu: ne zaman, hangi
   * bilgisayardan ve kısa özeti (tabaka, süre, kalan parça). Yalnız bilgidir;
   * fiyatı, kullanılan alanı ve stoğu değiştirmez. Ayrıntı corel_cut_reports'ta.
   */
  @Column({ name: 'cut_report_at', type: 'timestamptz', nullable: true })
  cutReportAt?: Date | null;

  @Column({ name: 'cut_report_host', type: 'varchar', length: 120, nullable: true })
  cutReportHost?: string | null;

  @Column({ name: 'cut_report_summary', type: 'text', nullable: true })
  cutReportSummary?: string | null;

  @OneToMany(() => QuoteItem, (item) => item.quote, {
    cascade: true,
    eager: true,
  })
  items: QuoteItem[];

  @AfterLoad()
  protected orderItems(): void {
    sortLines(this.items);
  }

  /**
   * İşin yapıldığı makine: yalnız iç rapor ("makine kazancı") ve üretim kuyruğu için. Müşteriye giden hiçbir çıktıda
   * (yazdırma, paylaşım bağlantısı, ekstre, müşteri paneli) yer almaz; fiyatı ve cariyi değiştirmez.
   */
  @Column({ name: 'machine_id', type: 'uuid', nullable: true })
  machineId?: string | null;

  // ── KDV (docs/MALI.md) ──
  /** Fiyat biçimi: 'none' (KDV yok, eski davranış) | 'excluded' (KDV hariç) | 'included' (KDV dahil). */
  @Column({ name: 'vat_mode', type: 'varchar', length: 10, default: 'none' })
  vatMode: string;

  /** Matrah toplamı (yalnız vatMode != 'none' iken dolu). */
  @Column({ name: 'net_total', type: 'numeric', precision: 14, scale: 2, default: 0 })
  netTotal: number;

  @Column({ name: 'vat_total', type: 'numeric', precision: 14, scale: 2, default: 0 })
  vatTotal: number;

  /** Tevkifat toplamı; müşteriden alınacak = genel toplam − tevkifat. */
  @Column({ name: 'withholding_total', type: 'numeric', precision: 14, scale: 2, default: 0 })
  withholdingTotal: number;

  // ── Vade / ödeme koşulu ──
  /** Ödeme koşulu (gün); 0 = peşin. */
  @Column({ name: 'payment_term_days', type: 'int', nullable: true })
  paymentTermDays?: number | null;

  /** Vade tarihi = belge tarihi + ödeme koşulu (boşsa vadesiz). */
  @Column({ name: 'due_date', type: 'date', nullable: true })
  dueDate?: string | null;
}
