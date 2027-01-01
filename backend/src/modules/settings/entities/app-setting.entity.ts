import { Column, Entity } from 'typeorm';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';

/**
 * Tek satırlık çalışma-zamanı ayarları. İşletme/proje kimliği (ad, adres,
 * telefon, VKN, logo, portal adresi) buradan düzenlenir ve belgelerde (PDF/HTML)
 * ile arayüz başlığında kullanılır. İlk erişimde .env varsayılanlarından tohumlanır.
 */
@Entity('app_settings')
export class AppSetting extends ShopScopedEntity {
  @Column({ name: 'business_name' })
  businessName: string;

  @Column({ name: 'business_address', type: 'text', default: '' })
  businessAddress: string;

  @Column({ name: 'business_phone', default: '' })
  businessPhone: string;

  @Column({ name: 'business_tax_no', default: '' })
  businessTaxNo: string;

  @Column({ name: 'business_logo_path', default: '' })
  businessLogoPath: string;

  /**
   * Onaylı işletme logosu (512×512 PNG; belgelerde kullanılır). Listelerde taşınmaz: yalnız
   * SettingsService.getLogo okur. Değişiklik sistem sahibi onayından geçer (change_requests).
   */
  @Column({ name: 'business_logo', type: 'bytea', nullable: true, select: false })
  businessLogo?: Buffer | null;

  @Column({ name: 'business_logo_at', type: 'timestamptz', nullable: true })
  businessLogoAt: Date | null;

  @Column({ name: 'portal_base_url', default: '' })
  portalBaseUrl: string;

  // ── Telegram (arayüzden düzenlenir; boşsa .env değerine düşülür) ──
  /**
   * ESKİ (tek işletmeli sürümden kalan) bot jetonu sütunu: artık KULLANILMAZ.
   * Bot jetonu tek ve sisteme aittir (SystemSetting). `select: false` →
   * hiçbir sorguda taşınmaz, yanıta/kopyaya sızmaz; açılış göçü içeriğini boşaltır.
   */
  @Column({ name: 'telegram_bot_token', default: '', select: false })
  telegramBotToken: string;

  /** Bildirim/hatırlatmaların gideceği sohbet. Boşsa TELEGRAM_OWNER_CHAT_ID. */
  @Column({ name: 'telegram_chat_id', default: '' })
  telegramChatId: string;

  /**
   * Konu başına Telegram hedefi: { sales: { chatId: '-100…' }, corel:
   * { off: true }, ... }. Yazılmayan konu bildirim sohbetine (telegramChatId)
   * gider. Birden çok dükkân aynı sohbeti kullanabilir; mesaja dükkân adı
   * eklenir.
   */
  @Column({ name: 'telegram_routes', type: 'jsonb', default: {} })
  telegramRoutes: Record<string, { chatId?: string; off?: boolean }>;

  /** ESKİ sütun, kullanılmaz (bkz. telegramBotToken): yedek sohbeti sisteme aittir. */
  @Column({ name: 'backup_telegram_chat_id', default: '', select: false })
  backupTelegramChatId: string;

  /** ESKİ sütun, kullanılmaz (bkz. telegramBotToken): yetkili kullanıcılar sisteme aittir. */
  @Column({ name: 'telegram_allowed_user_ids', type: 'text', default: '', select: false })
  telegramAllowedUserIds: string;

  // ── Fiyatlandırma ──
  /**
   * Malzeme satışında perakende fiyatın üzerine eklenen genel kâr yüzdesi.
   * Plakaya özel bir oran girilmişse o önceliklidir.
   */
  @Column({
    name: 'sale_markup_percent',
    type: 'numeric',
    precision: 6,
    scale: 2,
    default: 0,
  })
  saleMarkupPercent: number;

  /**
   * BAŞKA MÜŞTERİNİN malzemesi satıldığında işletmenin aldığı varsayılan
   * komisyon yüzdesi. Kalem bazında değiştirilebilir; teklif/satış bunu
   * başlangıç değeri olarak kullanır.
   */
  @Column({
    name: 'consignment_commission_percent',
    type: 'numeric',
    precision: 6,
    scale: 2,
    default: 0,
  })
  consignmentCommissionPercent: number;

  // ── Corel entegrasyonu ──
  /**
   * CorelDRAW eklentisinin (ac2f pack) müşteri/malzeme listesini okurken
   * gönderdiği anahtar (X-Api-Key). Boşken entegrasyon kapalıdır. Yalnız
   * okuma uçlarını açar; hiçbir kayıt yazmaz.
   */
  @Column({ name: 'corel_api_key', default: '' })
  corelApiKey: string;

  // ── Klasör oluşturucu (dükkân bilgisayarındaki runner) ──
  // Her dükkânın kendi ayarı: runner o dükkânın anahtarıyla bağlanınca
  // bunları okur (GET /corel/folder-settings).
  /** Kapalıyken runner bu dükkânın teklifleri için klasör açmaz. */
  @Column({ name: 'folders_enabled', default: true })
  foldersEnabled: boolean;

  /**
   * Klasör belirtecinde işletme malının sahibi olarak yazılan kısa kod
   * (F23-10-2026.<kod>.pleksi-beyaz). Boşsa dükkân adından türetilir.
   */
  @Column({ name: 'folder_code', default: '' })
  folderCode: string;

  /** Malzeme satışına (kesimsiz) malzeme-F... klasörü açılsın mı. */
  @Column({ name: 'material_sale_folders', default: true })
  materialSaleFolders: boolean;

  /**
   * Bu dükkânın gün klasörü kökü (dükkân bilgisayarında). Boşsa runner
   * kendi ayarını, Corel eklentisini ya da CDR Auto Renamer'ı kullanır.
   * Bir bilgisayar iki dükkâna klasör açıyorsa her birine ayrı kök verilir.
   */
  @Column({ name: 'folder_day_root', default: '' })
  folderDayRoot: string;

  // ── Kesim fiyatlandırması ──
  // Teklifte süreyle/m² ile fiyatın ücretleri ve asgarileri; Corel eklentisi
  // fiyat tahmininde bunları ve makine hızlarını okur.
  /** Süreyle faturalanan işin saatlik ücreti (baz para birimi). */
  @Column({
    name: 'cut_hourly_rate',
    type: 'numeric',
    precision: 14,
    scale: 2,
    default: 0,
  })
  cutHourlyRate: number;

  /** "İş en az X dakikadan başlar": süreyle işte asgari süre. */
  @Column({
    name: 'cut_min_minutes',
    type: 'numeric',
    precision: 8,
    scale: 2,
    default: 0,
  })
  cutMinMinutes: number;

  /** m² ile fiyatta m² ücreti (baz para birimi). */
  @Column({
    name: 'cut_area_rate',
    type: 'numeric',
    precision: 14,
    scale: 2,
    default: 0,
  })
  cutAreaRate: number;

  /** Metre ile faturalanan işin metre ücreti (baz para birimi). */
  @Column({
    name: 'cut_meter_rate',
    type: 'numeric',
    precision: 14,
    scale: 2,
    default: 0,
  })
  cutMeterRate: number;

  /** Adetle faturalanan işin adet ücreti (baz para birimi). */
  @Column({
    name: 'cut_piece_rate',
    type: 'numeric',
    precision: 14,
    scale: 2,
    default: 0,
  })
  cutPieceRate: number;

  /** m² ile fiyatta asgari alan (m²). */
  @Column({
    name: 'cut_min_area',
    type: 'numeric',
    precision: 8,
    scale: 3,
    default: 0,
  })
  cutMinArea: number;

  /** Metre ile fiyatta asgari uzunluk (metre). */
  @Column({ name: 'cut_min_meters', type: 'numeric', precision: 10, scale: 3, default: 0 })
  cutMinMeters: number;

  /** Adetle fiyatta asgari adet. */
  @Column({ name: 'cut_min_pieces', type: 'numeric', precision: 10, scale: 3, default: 0 })
  cutMinPieces: number;

  /** Kesim (ilerleme) hızı, mm/sn — Corel süre hesabı. */
  @Column({
    name: 'cut_feed_mm_s',
    type: 'numeric',
    precision: 10,
    scale: 2,
    default: 20,
  })
  cutFeedMmS: number;

  /** Boşta gezme hızı, mm/sn — Corel süre hesabı. */
  @Column({
    name: 'cut_rapid_mm_s',
    type: 'numeric',
    precision: 10,
    scale: 2,
    default: 100,
  })
  cutRapidMmS: number;

  /** Kontur başına dalma/kalkma süresi, sn — Corel süre hesabı. */
  @Column({
    name: 'cut_plunge_sec',
    type: 'numeric',
    precision: 8,
    scale: 2,
    default: 1,
  })
  cutPlungeSec: number;

  /** Paso derinliği (mm); 0 = tek paso. Kalınlık / derinlik = paso sayısı. */
  @Column({
    name: 'cut_pass_depth_mm',
    type: 'numeric',
    precision: 8,
    scale: 2,
    default: 0,
  })
  cutPassDepthMm: number;

  // ── Sabah özeti ──
  /** Her sabah Telegram'a günün işleri, gereken plakalar ve stok uyarıları. */
  @Column({ name: 'morning_summary_enabled', default: false })
  morningSummaryEnabled: boolean;

  // ── Görünüm ──
  /**
   * Cari ekstresinde hareketleri geri alma (silme) düğmeleri görünsün mü?
   *
   * VARSAYILAN KAPALI: ekran müşteriye gösterildiğinde "borcum siliniyor"
   * gibi yanlış anlaşılmasın. Kapalıyken yalnızca düğmeler gizlenir; yetkili
   * kullanıcı gerektiğinde ayarı açıp işlemi yapabilir.
   */
  @Column({ name: 'show_ledger_undo', default: false })
  showLedgerUndo: boolean;

  /** Ekstre, satış/iş özeti ve müşteri portalında ayrıntı (bkz. doc-detail.ts). VARSAYILAN: yalnız toplam. */
  @Column({ name: 'statement_detail', type: 'varchar', length: 10, default: 'total' })
  statementDetail: string;

  /** Ana para birimi (boş: TRY). Yalnız görüntüleme ve yeni kayıtta önce gelen birim; kayıtlar çevrilmez. */
  @Column({ name: 'main_currency', type: 'varchar', length: 3, nullable: true })
  mainCurrency?: string | null;

  /** Formlarda seçilebilen birimler (boş: TRY, USD, EUR). */
  @Column({ type: 'jsonb', nullable: true })
  currencies?: string[] | null;

  /** Müşterinin gördüğü belgelerde tutarın karşılığı (≈) yazılsın mı. */
  @Column({ name: 'show_equivalent', type: 'boolean', default: true })
  showEquivalent: boolean;

  /** Müşteriye giden teklifte (PDF, bağlantı, panel) ayrıntı. */
  @Column({ name: 'quote_detail', type: 'varchar', length: 10, default: 'full' })
  quoteDetail: string;

  /** Olay bildirimleri: olay → { app, telegram }; yazılmamış olan varsayılanındadır (bkz. alert-events.ts). */
  @Column({ name: 'alert_prefs', type: 'jsonb', default: () => "'{}'" })
  alertPrefs: Record<string, { app?: boolean; telegram?: boolean }>;

  // ── Mali belgeler (docs/MALI.md) ──
  /** KDV açık mı? VARSAYILAN KAPALI: kapalıyken bütün toplamlar ve belgeler eskisi gibidir. */
  @Column({ name: 'vat_enabled', default: false })
  vatEnabled: boolean;

  /** Kalemde oran verilmezse uygulanan KDV oranı (yüzde). */
  @Column({ name: 'vat_default_rate', type: 'numeric', precision: 5, scale: 2, default: 20 })
  vatDefaultRate: number;

  /** Belgede fiyat biçimi verilmezse: 'excluded' (KDV hariç) | 'included' (KDV dahil). */
  @Column({ name: 'vat_price_mode', type: 'varchar', length: 10, default: 'excluded' })
  vatPriceMode: string;

  /** Müşteride ve belgede vade verilmezse varsayılan ödeme koşulu (gün); 0 = peşin/vadesiz. */
  @Column({ name: 'default_payment_term_days', type: 'int', default: 0 })
  defaultPaymentTermDays: number;

  // ── Onaylı teklif fiyat düzeltme penceresi ──
  /** Bu ana kadar son 3 günde onaylanan tekliflerin fiyatı düzeltilebilir (null/geçmiş = kapalı). */
  @Column({ name: 'price_edit_until', type: 'timestamptz', nullable: true })
  priceEditUntil?: Date | null;

  /** Pencereyi en son açan kullanıcının adı (gösterim). */
  @Column({ name: 'price_edit_opened_by', type: 'varchar', length: 120, nullable: true })
  priceEditOpenedBy?: string | null;

  /** Müşteri grubu → liste indirimi (%) ({ dealer: 10 }). */
  @Column({ name: 'segment_discounts', type: 'jsonb', default: {} })
  segmentDiscounts: Record<string, number>;

  /** Sadakat kademeleri: son 12 ay cirosu eşiği → indirim (%). */
  @Column({ name: 'loyalty_tiers', type: 'jsonb', default: [] })
  loyaltyTiers: { name: string; minTurnover: number; discountPercent: number }[];
}
