import { BeforeInsert, BeforeUpdate, Column, Entity, Index, OneToMany } from 'typeorm';
import { normalizePhone } from '../../../common/utils/phone.util';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';
import { CustomerLedgerEntry } from './customer-ledger-entry.entity';
import { Payment } from './payment.entity';

/**
 * Müşteri (Cari).
 * current_balance, defterle (ledger) tutarlı tutulan ANLIK borç bakiyesidir
 * (cache). Kaynağı: opening_balance + Σ DEBIT − Σ CREDIT.
 */
@Entity('customers')
export class Customer extends ShopScopedEntity {
  @Index()
  @Column()
  name: string;

  @Column({ name: 'company_name', nullable: true })
  companyName?: string;

  @Column({ nullable: true })
  phone?: string;

  /**
   * Telefonun karşılaştırılabilir biçimi (905321234567). Elle yazılmaz: telefon
   * her kaydedildiğinde hesaplanır. İşletmeler arası eşleşme ve borç uyarısı
   * bu sütunla yapılır (bkz. customer-network).
   */
  @Index()
  @Column({ name: 'phone_normalized', type: 'varchar', length: 20, nullable: true })
  phoneNormalized?: string | null;

  @Column({ nullable: true })
  email?: string;

  @Column({ nullable: true })
  address?: string;

  @Column({ name: 'tax_number', nullable: true })
  taxNumber?: string;

  @Column({
    name: 'opening_balance',
    type: 'numeric',
    precision: 14,
    scale: 2,
    default: 0,
  })
  openingBalance: number;

  /** Anlık borç (pozitif = müşteri borçlu). */
  @Column({
    name: 'current_balance',
    type: 'numeric',
    precision: 14,
    scale: 2,
    default: 0,
  })
  currentBalance: number;

  /**
   * Hesap birimi (TRY) dışındaki bakiyeler: {"USD": 1000}. `current_balance` yalnız hesap biriminin bakiyesidir;
   * hepsi için bkz. common/money/currency.ts › balancesOf.
   */
  @Column({ name: 'other_balances', type: 'jsonb', default: {} })
  otherBalances: Record<string, number>;

  @Column({ name: 'is_active', default: true })
  isActive: boolean;

  // Bildirim (borç hatırlatma, ödeme onayı) için Telegram chat id'si.
  @Column({ name: 'telegram_chat_id', nullable: true })
  telegramChatId?: string;

  // Müşteri self-servis portalı için tahmin edilemez, salt-okunur erişim token'ı.
  // `select: false`: listelerde, seçicilerde, teklif/iş ilişkilerinde yanıta
  // sızmasın; gereken yer (portal araması, borç hatırlatma) açıkça seçer.
  @Index({ unique: true })
  @Column({ name: 'portal_token', type: 'varchar', nullable: true, select: false })
  portalToken?: string | null;

  /**
   * Müşteri bildirimi tercihi (iş durumu e-postası / WhatsApp'ı). Yalnız işlemsel bilgilendirmeler içindir; müşteri
   * kapatırsa (kayıttan ya da mesajdaki vazgeçme bağlantısından) hiçbir kanaldan gönderilmez.
   */
  @Column({ name: 'notify_email', type: 'boolean', default: true })
  notifyEmail: boolean;

  @Column({ name: 'notify_whatsapp', type: 'boolean', default: true })
  notifyWhatsapp: boolean;

  /**
   * WhatsApp 24 saatlik serbest mesaj penceresinin bitişi (müşteri son mesajını yazınca açılır). Gelen mesaj
   * bağlantısı (webhook) henüz yoktur: boşken yalnız onaylı şablonla gönderilir.
   */
  @Column({ name: 'whatsapp_session_until', type: 'timestamptz', nullable: true })
  whatsappSessionUntil?: Date | null;

  /**
   * Bu cari başka bir DÜKKÂNI temsil eder (dükkânlar arası satışta alıcı).
   * Kendiliğinden açılır; bakiyesi o dükkânın bu dükkâna borcudur.
   */
  @Index()
  @Column({ name: 'linked_shop_id', type: 'uuid', nullable: true })
  linkedShopId?: string | null;

  /**
   * KVKK: kişisel bilgileri silinip hesap arşivlendiği an. Mali hareketleri olan
   * müşteri silinmez, anonimleştirilir (kayıt tutma yükümlülüğü); tutarlar kalır.
   */
  @Column({ name: 'anonymized_at', type: 'timestamptz', nullable: true })
  anonymizedAt?: Date | null;

  @BeforeInsert()
  @BeforeUpdate()
  private syncPhoneNormalized(): void {
    // Kısmi güncellemede (telefon hiç gelmediyse) mevcut değere dokunma.
    if (this.phone !== undefined) this.phoneNormalized = normalizePhone(this.phone);
  }

  @OneToMany(() => CustomerLedgerEntry, (entry) => entry.customer)
  ledgerEntries?: CustomerLedgerEntry[];

  @OneToMany(() => Payment, (payment) => payment.customer)
  payments?: Payment[];

  /** Müşterinin varsayılan ödeme koşulu (gün). Boş: işletme varsayılanı geçerli. */
  @Column({ name: 'payment_term_days', type: 'int', nullable: true })
  paymentTermDays?: number | null;

  /** Kredi limiti (baz para). Boş: sınırsız. Bakiye + yeni borç bunu aşarsa uyarı verilir. */
  @Column({
    name: 'credit_limit',
    type: 'numeric',
    precision: 14,
    scale: 2,
    nullable: true,
    transformer: { to: (v?: number | null) => v ?? null, from: (v: string | null) => (v == null ? null : Number(v)) },
  })
  creditLimit?: number | null;

  /** Müşteri grubu (fiyat listesi): retail · wholesale · dealer · corporate. Boş: grup yok. */
  @Column({ type: 'varchar', length: 20, nullable: true })
  segment?: string | null;

  /** Müşteriye özel liste indirimi (%). Doluysa grubun indirimi yerine geçer. */
  @Column({
    name: 'discount_percent',
    type: 'numeric',
    precision: 5,
    scale: 2,
    nullable: true,
    transformer: { to: (v?: number | null) => v ?? null, from: (v: string | null) => (v == null ? null : Number(v)) },
  })
  discountPercent?: number | null;
}
