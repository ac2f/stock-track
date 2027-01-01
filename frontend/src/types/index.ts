// Backend DTO'larının frontend aynası (tip güvenliği için).

export type UserRole = 'owner' | 'employee';

export type PaymentMethod = 'cash' | 'bank_transfer' | 'card';
export type PaymentDirection = 'incoming' | 'outgoing';

export interface Employee {
  id: string;
  fullName: string;
  email: string;
  phone?: string;
  role: UserRole;
  isActive: boolean;
}

export interface BankAccount {
  id: string;
  bankName: string;
  accountName?: string;
  iban: string;
  currency?: string;
  isActive?: boolean;
}

export interface Payment {
  id: string;
  customerId: string;
  direction: PaymentDirection;
  amount: number;
  /** KDV'li tahsilat: tutarın içindeki KDV oranı (yüzde); boşsa KDV'siz. */
  vatRate?: number | string | null;
  /** Cariye işlenen (KDV hariç) baz tutar; boşsa tutarın tamamı. */
  ledgerAmount?: number | string | null;
  currency: string;
  /** Başka birimdeki borca düşen kısımlar ve kur; yoksa tahsilat kendi birimindeki borca. */
  allocations?: { currency: string; paid: number; amount: number; rate: number }[] | null;
  paymentDate: string;
  method: PaymentMethod;
  receivedBy?: { id: string; fullName: string };
  bankAccount?: { id: string; bankName: string };
  cardBusinessName?: string;
  referenceNo?: string;
  note?: string;
  balanceAfter: number;
  isDebtClose?: boolean;
  createdAt?: string;
}

/** Uyumluluk: eski "borç kapatma" cari hareketi (gerçek ödeme kaydı yok). */
export interface LegacyDebtClose {
  ledgerEntryId: string;
  customerId: string;
  customerName: string;
  amount: number;
  occurredAt: string;
  description?: string | null;
}

export interface ExpenseCategory {
  id: string;
  name: string;
  isRecurring: boolean;
  recurringAmount?: number | null;
  recurringDayOfMonth?: number | null;
  isActive: boolean;
}

export interface PendingExpense {
  categoryId: string;
  name: string;
  amount: number;
  dueDate: string;
  overdue: boolean;
}

export interface CustomerLedgerEntry {
  id: string;
  entryType: 'debit' | 'credit';
  sourceType: string;
  /** Hareketi doğuran kayıt (ör. ödeme id'si); serbest hareketlerde boş. */
  sourceId?: string | null;
  amount: number;
  /** Hareketin birimi; `balanceAfter` bu birimin bakiyesidir. */
  currency?: string;
  balanceAfter: number;
  occurredAt: string;
  /** Kaydın girildiği an — "geri alma" süre penceresi buna göre işler. */
  createdAt?: string;
  description?: string | null;
}

export interface Project {
  id: string;
  name: string;
  description?: string;
  isActive: boolean;
}

export interface Expense {
  id: string;
  categoryId: string;
  category?: ExpenseCategory;
  projectId?: string | null;
  project?: Project | null;
  amount: number;
  currency: string;
  expenseDate: string;
  description?: string;
}

export interface ExpenseSummary {
  total: number;
  byCategory: { name: string; total: number }[];
  byProject: { name: string; total: number }[];
}
export type PriceUnit = 'per_plate' | 'per_m2' | 'per_kg';

/** Dükkân içi yetki alanları (backend: common/shop/shop-permissions.ts). */
export type ShopModule =
  | 'stock'
  | 'catalog'
  | 'purchases'
  | 'processing'
  | 'quotes'
  | 'sales'
  | 'customers'
  | 'payments'
  | 'expenses'
  | 'banking'
  | 'strategies'
  | 'reports'
  | 'settings';

export interface ModuleAccess {
  read: boolean;
  write: boolean;
}

export type ShopPermissions = Record<ShopModule, ModuleAccess>;

/** Kullanıcının girebildiği bir dükkân ve oradaki izinleri. */
/** Hesap durumu (kiralama): yalnız 'active' hesaba girilir (sistem sahibi hariç). */
export type ShopStatus = 'pending' | 'active' | 'suspended';

/**
 * Sistem sahibinin işletmeye açtığı/kapattığı özellikler. İşletme bunları
 * değiştiremez; kapalı özellik arayüzden kalkar ve API'den de kullanılamaz.
 */
export type ShopFeatureKey = 'corel' | 'network' | 'directory' | 'trade' | 'customerRequests' | 'advancedFinance';
export type ShopFeatures = Record<ShopFeatureKey, boolean>;

export interface ShopAccess {
  id: string;
  name: string;
  isActive: boolean;
  status: ShopStatus;
  plan: string;
  /** Kiralamanın son günü (YYYY-AA-GG); boşsa süresiz. */
  subscriptionUntil: string | null;
  /** Kiralama süresi dolmuş: veriler görülür, yazılamaz. */
  expired: boolean;
  isAdmin: boolean;
  permissions: ShopPermissions;
  /** Eski oturum bilgisinde olmayabilir; yoksa varsayılanlar geçer (lib/shop.ts). */
  features?: ShopFeatures;
  /**
   * Katalog kipi (işletmenin; yalnız yöneticisi değiştirir). `simple` (öntanımlı): ürünün yalnız türü
   * kullanılır ve görünür; marka/renk/kalınlık girilmez. `detailed`: ürün türleri ve bütün özellikler.
   */
  catalogMode?: CatalogMode;
  /** own: kendi işletmesi · member: çalıştığı · platform: yalnız sistem sahibi olduğu için girebildiği. */
  relation?: 'own' | 'member' | 'platform';
}

export type CatalogMode = 'simple' | 'detailed';

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  /** Hesap türü: müşteri hesabı yalnız Müşteri paneline girer (eski yanıtta yoksa işletme). */
  kind?: 'business' | 'customer';
  /** `/auth/me` doldurur; girişte boş gelir, hemen ardından yüklenir. */
  shops?: ShopAccess[];
  /** E-posta adresi doğrulandı mı (`/auth/me`)? Doğrulanmamış hesap çalışır, arayüzde bant gösterilir. */
  emailVerified?: boolean;
  /** İki adımlı doğrulama açık mı (`/auth/me`)? */
  twoFactorEnabled?: boolean;
}

export interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  timestamp: string;
}

export interface Paginated<T> {
  items: T[];
  meta: { total: number; page: number; limit: number; pageCount: number };
}

export interface MaterialCategory {
  id: string;
  name: string;
  code: string;
  defaultMeasurementType: MeasurementType;
  isActive: boolean;
}

export interface MaterialTemplate {
  id: string;
  name: string;
  categoryId: string;
  category?: MaterialCategory;
  measurementType: MeasurementType;
  defaultBrandId?: string;
  defaultBrand?: MaterialBrand;
  defaultColorId?: string;
  defaultColor?: MaterialColor;
  defaultSizeId?: string;
  defaultSize?: MaterialSize;
  defaultThicknessId?: string;
  defaultThickness?: MaterialThickness;
  defaultVariant?: string;
  defaultAttributes?: Record<string, unknown>;
  description?: string;
  isActive: boolean;
  createdAt?: string;
}

export interface MaterialBrand {
  id: string;
  name: string;
  categoryId: string;
  isActive: boolean;
}

export interface MaterialColor {
  id: string;
  name: string;
  code?: string;
  categoryId: string;
  /** Rengin markası (kod o markanın); boşsa bütün markalarda geçerli. */
  brandId?: string | null;
  isActive: boolean;
}

export interface MaterialSize {
  id: string;
  widthMm: number;
  heightMm: number;
  categoryId: string;
  isActive: boolean;
}

export interface MaterialThickness {
  id: string;
  valueMm: number;
  categoryId: string;
  isActive: boolean;
}

export interface Warehouse {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
}

export interface Plate {
  id: string;
  name: string;
  sku?: string;
  brand?: string;
  brandId?: string;
  color?: string;
  colorCode?: string;
  colorId?: string;
  variant?: string;
  measurementType: MeasurementType;
  widthMm: number;
  heightMm: number;
  sizeId?: string;
  thicknessMm: number;
  thicknessId?: string;
  quantityInStock: number;
  reorderLevel?: number;
  addedAt?: string; // edinme/stoğa giriş tarihi (YYYY-MM-DD)
  processedAt?: string; // işlenme tarihi (YYYY-MM-DD)
  owners?: string[]; // dinamik sahip(ler): "İşletme" ve/veya müşteri adları
  // Konsinye sahibi müşteri id'leri (adların kimliği) — satış kaleminde sahibin
  // otomatik belirlenmesi için.
  ownerCustomerIds?: string[];
  // Konsinye sahipleri kimlik + adla (sahip adı müşteri listesi çekilmeden gösterilir).
  ownerCustomers?: { id: string; name: string }[];
  /** Başka dükkândan alındıysa: hangi dükkândan, hangi belgeyle. */
  origin?: {
    transferId: string;
    transferNo: string;
    transferDate: string;
    fromShopName: string;
  } | null;
  templateId?: string;
  template?: {
    category: MaterialCategory;
    name: string;
    // Standart tabaka ebadı — kalan ebadın kesilmiş olduğunu tespit için.
    defaultSize?: { widthMm: number; heightMm: number } | null;
  };
}

/** Bir plakanın depo/sahip bazlı stok seviyesi (konsinye-farkında). */
export interface PlateStockLevel {
  id: string;
  plateId: string;
  warehouseId: string;
  warehouse?: Warehouse;
  ownerCustomerId?: string | null;
  quantity: number;
}

export interface PriceComparison {
  plateId: string;
  cheapest: PriceRow | null;
  mostRecent: PriceRow | null;
  average: { amount: number; currency: string } | null;
  prices: PriceRow[];
}

export interface PriceRow {
  supplierId: string;
  supplier: string;
  price: number;
  currency: string;
  unit: PriceUnit;
  updatedAt: string;
}

export interface Customer {
  id: string;
  name: string;
  /** false: pasife alınmış (ya da bilgileri silinmiş). */
  isActive?: boolean;
  anonymizedAt?: string | null;
  /** Silinmiş müşteri (yalnız eski kayıtların içinde gelir). */
  deletedAt?: string | null;
  /** Bu cari başka bir dükkânı temsil eder (dükkânlar arası satış). */
  linkedShopId?: string | null;
  /** Borcu iş bitince yazılacak açık işlerin toplamı (liste yanıtında). */
  pendingJobsTotal?: number;
  companyName?: string;
  phone?: string;
  email?: string;
  address?: string;
  taxNumber?: string;
  /** TRY bakiyesi; öbür birimler `otherBalances` içinde ({"USD": 1000}). Tümü için lib/money balancesOf. */
  currentBalance: number;
  otherBalances?: Record<string, number>;
  /** Açık işlerin birim birim toplamı. */
  pendingTotals?: Record<string, number>;
  /** Varsayılan ödeme koşulu (gün); boşsa işletme varsayılanı. */
  paymentTermDays?: number | null;
  /** Kredi limiti; boş = sınırsız. */
  creditLimit?: number | null;
  /** Müşteri bildirimi tercihi (işlemsel e-posta / WhatsApp); kapalıysa o kanaldan gönderilmez. */
  notifyEmail?: boolean;
  notifyWhatsapp?: boolean;
  /** Müşteri grubu (fiyat listesi). */
  segment?: CustomerSegment | null;
  /** Müşteriye özel liste indirimi (%); doluysa grubun yerine geçer. */
  discountPercent?: number | null;
}

export type CustomerSegment = 'retail' | 'wholesale' | 'dealer' | 'corporate';

export interface DashboardSummary {
  baseCurrency: string;
  totalReceivable: number;
  totalPayable: number;
  /** Tedarikçilere borç; `Other` dövizli olanlar (toplama katılmaz). */
  supplierPayable?: number;
  supplierPayableOther?: { currency: string; amount: number }[];
  pendingExpenses: number;
  todayCollected: number;
  monthCollected: number;
  monthProcessingRevenue: number;
  monthSalesTurnover: number;
  monthSalesMargin: number;
  /** Malzeme maliyeti bilinmediği için Satış Kârı'na katılmayan satış tutarı. */
  salesUnknownCostRevenue: number;
  criticalStockCount: number;
}

export interface CustomerAging {
  customerId: string;
  customerName: string;
  current: number;
  days31to60: number;
  days61to90: number;
  over90: number;
  total: number;
}

// ── Teklif (Quote) ──
export type QuoteStatus =
  | 'draft'
  | 'sent'
  | 'accepted'
  | 'rejected'
  | 'expired'
  | 'converted';
export type QuoteLineKind = 'sale' | 'processing' | 'service';
export type MeasurementType = 'area' | 'length' | 'piece' | 'weight' | 'time';
/** Bir malzemenin ölçülebileceği tipler — süre yalnız işleme faturalamasında. */
export type MaterialMeasurementType = Exclude<MeasurementType, 'time'>;

/**
 * Teklifi kaydederken AYNI İŞLEMDE stoğa eklenecek malzeme ("işe özel malzeme",
 * müşterinin X tarihinde getirdiği levha…). Kalemin plakası olur.
 */
export interface NewMaterialInput {
  templateId: string;
  /** Ürün türünün ölçü tipi (satır tutarı onaydan önce de doğru hesaplansın). */
  measurementType?: MaterialMeasurementType;
  /** Kalan ebat (tabaka) — verilmezse türün standart tabakası. */
  widthMm?: number;
  heightMm?: number;
  /** Şerit/rulo: uzunluk (metre); adetli malzeme: adet. Tabakada 1. */
  quantityInStock?: number;
  /** Müşterinin malıysa sahibi; boşsa işletme stoğu. */
  ownerCustomerId?: string;
  /** Malzemenin geliş (stoğa giriş) tarihi, YYYY-MM-DD. */
  addedAt?: string;
  warehouseId?: string;
}

/** Fiyat hesabında kullanılan girdi. */
export interface StrategyUsedInput {
  key: string;
  name: string;
  unit: string | null;
  value: number | string | boolean;
  source: 'system' | 'manual' | 'default';
}

/** Kaydedilen kalemde fiyat stratejisi: yeni hesap (`strategyId`) ya da değişmeden taşınan eski hesap (`keepItemId`). */
export interface QuoteStrategyInput {
  strategyId?: string;
  values?: Record<string, string | number | boolean | null>;
  price?: number;
  keepItemId?: string;
  code?: string;
}

/** Teklifte saklanan hesap (formül ve sabitler gelmez). */
export interface QuoteStrategy {
  strategyId: string;
  code: string;
  name: string;
  revision: number;
  inputs: StrategyUsedInput[];
  steps: { name: string; value: number }[];
  price: number;
  calculatedAt: string;
  /** Kalemin tutarı hesaplanandan farklı: fiyat elle değiştirildi. */
  edited: boolean;
}

export interface QuoteItemInput {
  /** Stoksuz kalemde ad ürün türünden üretilsin (kategori seçildi, ad elle değiştirilmedi). */
  nameAuto?: boolean;
  lineKind: QuoteLineKind;
  // Stoktan seçilen malzemede plaka kimliği; serbest (stoksuz) kalemde boş.
  plateId?: string;
  // Serbest (stoksuz) kalemde malzeme adı — fiş/ekstrede görünür.
  itemName?: string;
  description?: string;
  quantity: number;
  unitPrice: number;
  /** KDV oranı (yüzde); yalnız işletmede KDV açıkken. */
  vatRate?: number;
  /** Tevkifat payı (n/10). */
  withholdingTenths?: number;
  // Kaleme özel işlenme/teslim tarihi (YYYY-MM-DD). Dönüşümde işleme işinin
  // processedAt'ine / satışın saleDate'ine yansır.
  itemDate?: string;
  billingUnit?: MeasurementType;
  widthMm?: number;
  heightMm?: number;
  lengthMeters?: number;
  // Süreyle (time) fiyatlanan işleme kaleminde işin süresi (dakika). Birim
  // fiyat saatliktir; sunucu asgari süreyi uygular.
  durationMinutes?: number;
  stockSource?: 'business' | 'consignment_tracked' | 'third_party_untracked';
  /** Stoğa teklif KABUL EDİLİNCE eklenecek yeni malzeme (tarif); plateId yerine geçer. */
  newMaterial?: NewMaterialInput;
  /** Stoksuz kalemin ürün türü (yalnız tarif: fiyat önerisi ve düzenleme). */
  templateId?: string;
  // ── Hizmet kalemi ──
  serviceTypeId?: string;
  serviceTierId?: string;
  /** Kademeyi seçtiren ölçü (ör. harf boyu, cm). */
  measureValue?: number;
  /** Asgari fiyatlandırma: 'apply' / 'skip'; boş → teklif geneli. */
  minimumMode?: 'apply' | 'skip';
  /** Tabaka malzemede onayda tabakanın tamamı mı (varsayılan) yalnız kesilen parça mı düşülsün. */
  consumeWhole?: boolean;
  /** Bu kaleme özel makine (yalnız rapor/kuyruk); boş → teklifin makinesi. */
  machineId?: string | null;
  // Konsinye (sahibin malı) satışında sahip payı yöntemi.
  ownerSettlement?: 'manual_amount' | 'commission_percent';
  ownerAmount?: number;
  commissionPercent?: number;
  /** Fiyat stratejisiyle hesaplanan işleme kalemi. */
  strategy?: QuoteStrategyInput;
}

export interface QuoteItem extends Omit<QuoteItemInput, 'strategy' | 'newMaterial' | 'minimumMode' | 'consumeWhole'> {
  id: string;
  strategy?: QuoteStrategy | null;
  lineTotal: number;
  minimumMode?: 'apply' | 'skip' | null;
  consumeWhole?: boolean | null;
  /** Asgari uygulandıysa faturalanan ölçü (m² / metre / adet). */
  billedMeasure?: number | string | null;
  /** Stoğa henüz girmemiş (onayda girecek) malzemenin tarifi. */
  newMaterial?: (NewMaterialInput & { measurementType?: MaterialMeasurementType }) | null;
  plate?: PlateBrief | null;
  /** Sunucunun ürettiği görünen ad: malzeme kullanılan ebatla ya da stoksuz kalemde türden. */
  displayName?: string | null;
}

/** Müşterinin teklife verdiği yanıt (bağlantıdan ya da müşteri panelinden). */
export interface QuoteAnswer {
  at: string;
  decision: 'accepted' | 'rejected' | 'revision' | 'note' | 'reply_accepted' | 'reply_rejected' | 'reply_new';
  note: string | null;
  name: string | null;
}

export interface Quote {
  id: string;
  quoteNo: string;
  buyerCustomerId: string;
  buyerCustomer?: Customer;
  ownerCustomerId?: string | null;
  /** İşin yapıldığı makine (yalnız rapor/kuyruk; müşteri görmez). */
  machineId?: string | null;
  status: QuoteStatus;
  currency: string;
  subtotal: number;
  total: number;
  /** Toplamın ₺ karşılığı (teklif günündeki kurla). */
  baseTotal?: number;
  /** Toplam fiyatlı teklif: kalem tutarları yalnız iç dağılımdır, müşteri görmez. */
  totalOnly?: boolean;
  /** KDV: 'none' (yok) | 'excluded' (fiyatlar KDV hariç) | 'included' (KDV dahil). */
  vatMode?: 'none' | 'excluded' | 'included';
  netTotal?: number | string;
  vatTotal?: number | string;
  withholdingTotal?: number | string;
  paymentTermDays?: number | null;
  dueDate?: string | null;
  /** Hizmet kombinasyonu indirimi (ayrı satır): total = subtotal − discountAmount. */
  discountAmount?: number | string;
  discountLabel?: string | null;
  discountOff?: boolean;
  /** Bu teklifte asgari fiyatlandırma uygulanmadı. */
  minimumOff?: boolean;
  note?: string | null;
  validUntil?: string | null;
  createdAt: string;
  /** Geriye dönük girişte girilen teklif tarihi; yoksa createdAt geçerlidir. */
  quoteDate?: string | null;
  /** Söz verilen teslim günü (YYYY-MM-DD); işlere geçer, müşteri görmez. */
  promisedDate?: string | null;
  /** Geriye dönük kayıt: runner kendiliğinden klasör açmaz. */
  skipFolders?: boolean;
  /** Kaydederken tek adımda dönüştürüldüyse sonuç (yalnız oluşturma yanıtında). */
  conversion?: { saleId?: string; processingJobIds: string[]; completed: boolean };
  convertedAt?: string | null;
  /** Kabul (onay) anı — fiyat düzeltme kapsamı bununla ölçülür. */
  acceptedAt?: string | null;
  /** Onaydan sonra fiyatı düzeltildiyse o an. */
  priceEditedAt?: string | null;
  updatedAt?: string;
  /** Bağlantıyla paylaşıldığı an ve bağlantıyı oluşturan. */
  sharedAt?: string | null;
  /** Müşterinin bağlantıdan yanıtı ve notu. */
  customerDecision?: 'accepted' | 'rejected' | 'revision' | null;
  customerDecisionNote?: string | null;
  customerDecidedAt?: string | null;
  /** İşletmenin değişiklik isteğine son yanıtı. */
  revisionReply?: 'accepted' | 'rejected' | 'new_quote' | null;
  revisionReplyNote?: string | null;
  /** Yerine geçtiği teklif ve yerine verilen teklif. */
  replacesNo?: string | null;
  replacedByNo?: string | null;
  customerViewedAt?: string | null;
  /** Müşterinin son açışı, açış sayısı ve en son açtığı hâl (`version`). */
  customerLastViewedAt?: string | null;
  customerViewCount?: number;
  customerViewedVersion?: number | null;
  /** Kaçıncı hâl (gönderilmiş teklif değiştikçe artar) ve güncel hâle verilen yanıtlar. */
  version?: number;
  customerAnswers?: QuoteAnswer[] | null;
  lostReason?: string | null;
  lostNote?: string | null;
  remindedAt?: string | null;
  /** Dükkân bilgisayarındaki runner'ın açtığı müşteri klasörü ve zamanı. */
  foldersCreatedAt?: string | null;
  foldersPath?: string | null;
  foldersHost?: string | null;
  foldersNote?: string | null;
  foldersRequestedAt?: string | null;
  /** iyiCAM'den (iyi ext pack) gelen son kesim raporu; yalnız bilgi. */
  cutReportAt?: string | null;
  cutReportHost?: string | null;
  cutReportSummary?: string | null;
  items: QuoteItem[];
}

// ── Üretim Kuyruğu ──
export type ProcessingStatus =
  | 'pending'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

/** Listelerde gösterim için yeterli, kısa plaka bilgisi (kalan ebat dahil). */
export interface PlateBrief {
  name: string;
  measurementType?: MeasurementType;
  widthMm?: number | null;
  heightMm?: number | null;
  thicknessMm?: number | null;
  // Kuyruk/geçmiş gruplaması için malzeme türü (kategori) + standart tabaka ebadı.
  template?: {
    name?: string;
    category?: { name?: string } | null;
    defaultSize?: { widthMm: number; heightMm: number } | null;
  } | null;
}

export interface ProcessingJob {
  id: string;
  /** İşlenen malzemenin adı, işlenen ebatla (malzemesiz hizmet işinde boş). */
  displayName?: string | null;
  /** Hizmet işinde (harf büküm, montaj …) malzeme yok: boş; adı `title`'da. */
  plateId?: string | null;
  plate?: PlateBrief | null;
  title?: string | null;
  serviceTypeId?: string | null;
  /** Kombinasyon indiriminin bu işe düşen payı (toplamdan düşülmüş). */
  discountAmount?: number | string;
  customerId?: string;
  customer?: { name: string };
  status: ProcessingStatus;
  billingUnit: MeasurementType;
  /** Parça adedi (malzemesiz hizmette hizmetin birimindeki miktar). */
  quantity?: number | string;
  widthMm?: number | string | null;
  heightMm?: number | string | null;
  lengthM?: number | string | null;
  quantityValue: number;
  durationMinutes?: number | null;
  totalCost: number;
  /** Toplam fiyatlı teklifin işi: kendi ücreti yoktur, tutarı teklifin toplamındadır. */
  inTotal?: boolean;
  currency: string;
  processedAt: string;
  completedAt?: string | null;
  /** Müşteriye söz verilen teslim günü (YYYY-MM-DD). */
  promisedDate?: string | null;
  note?: string | null;
  machineId?: string | null;
  quoteId?: string | null;
  /** Bağlı teklifin fiyatı onaydan sonra düzeltildiyse o an (rozet). */
  priceEditedAt?: string | null;
  /** iyiCAM kesim raporundan önerilen fire ebadı: "Tamamla"daki alanları önceden doldurur. */
  suggestedOffcutWidthMm?: number | string | null;
  suggestedOffcutHeightMm?: number | string | null;
}

export interface ProcessingQueueGroup {
  machineId: string | null;
  machineName: string;
  jobs: ProcessingJob[];
}

// ── Müşteri Portalı (public) ──
export interface PortalSummary {
  businessName?: string | null;
  name: string;
  companyName?: string | null;
  currentBalance: number;
  currency: string;
  balances?: Record<string, number>;
  total?: { amount: number; currency: string; rates: Record<string, number> } | null;
}

export interface PortalLedgerEntry {
  date: string;
  type: 'debit' | 'credit';
  sourceType: string;
  amount: number;
  balanceAfter: number;
  currency?: string;
  description?: string | null;
}

export interface PortalDocuments {
  sales: { id: string; date: string; total: number | null; currency: string }[];
  processing: {
    id: string;
    date: string;
    item: string | null;
    /** Toplam fiyatlı teklifin işinde boş. */
    total: number | null;
    currency: string;
    status: ProcessingStatus;
    /** Atölye aşamasının adı (yalnız ad; iç not yok). */
    stage?: string | null;
  }[];
}
