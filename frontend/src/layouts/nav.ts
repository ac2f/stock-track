import type { ShopFeatureKey, ShopModule } from '../types';

export interface NavItem {
  to: string;
  label: string;
  /** Sayfa başlığı ve hızlı aramada görünen uzun ad. */
  title: string;
  icon: string;
  /** Seçili dükkânda bu alanı görme izni olan görür. */
  module?: ShopModule;
  /** Ekip ekranı: sistem sahibi ve dükkân yöneticileri. */
  team?: boolean;
  /** Bu alanlardan birini görebilen görür (`module` yerine). */
  anyOf?: ShopModule[];
  /** Yalnız birden çok dükkâna girebilen kullanıcıya gösterilir. */
  multiShop?: boolean;
  /** Yalnız sistem sahibi (platform yönetimi). */
  owner?: boolean;
  /** Sistem sahibinin işletmeye açtığı özellik gerekir (kapalıysa menüde yoktur). */
  feature?: ShopFeatureKey;
  /** Hızlı aramada eşleşecek ek sözcükler. */
  keywords?: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

/**
 * Menü grupları. İlk grup hep açıktır ve telefondaki alt çubuk ilk dört görünür öğeyi alır; ötekiler masaüstünde açılıp
 * kapanır. Her ekranın simgesi ayrıdır.
 */
export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Günlük işler',
    items: [
      { to: '/plates', label: 'Stok', title: 'Stok / Plakalar', icon: '📦', module: 'stock', keywords: 'plaka depo malzeme' },
      { to: '/quotes', label: 'Teklif', title: 'Teklifler', icon: '📝', module: 'quotes', keywords: 'fiyat teklifi' },
      { to: '/queue', label: 'Kuyruk', title: 'Üretim Kuyruğu', icon: '🛠️', module: 'processing', keywords: 'iş kesim işleme üretim' },
      { to: '/payments', label: 'Tahsilat', title: 'Ödemeler / Tahsilat', icon: '💵', module: 'payments', keywords: 'ödeme kasa nakit' },
      { to: '/customers', label: 'Cari', title: 'Müşteriler / Cari', icon: '💳', module: 'customers', keywords: 'müşteri borç ekstre' },
    ],
  },
  {
    label: 'İş takibi',
    items: [
      { to: '/field-board', label: 'Pano', title: 'İş Panosu (aşamalar)', icon: '📋', module: 'processing', keywords: 'aşama tasarım onay üretim montaj teslim kanban saha iş emri' },
      { to: '/schedule', label: 'Takvim', title: 'Keşif / Montaj Takvimi', icon: '📅', module: 'processing', keywords: 'randevu keşif montaj teslim takvim bugünkü işlerim saha' },
      { to: '/customer-requests', label: 'Gelen talepler', title: 'Gelen talepler (müşteri hesapları)', icon: '📥', anyOf: ['quotes', 'customers'], feature: 'customerRequests', keywords: 'müşteri talep teklif isteği hesap bağlama davet kodu' },
    ],
  },
  {
    label: 'Stok işlemleri',
    items: [
      { to: '/purchases', label: 'Satın Alma', title: 'Satın Alma', icon: '🛒', module: 'purchases', keywords: 'tedarikçi alış' },
      { to: '/stock-history', label: 'Stok geçmişi', title: 'Stok geçmişi', icon: '🕘', module: 'stock', keywords: 'ne girdi ne kestim kesilen satılan giren malzeme hareket tarih girişi sil' },
      { to: '/stock-tools', label: 'Sayım ve aktarma', title: 'Stok hareketleri, sayım ve içe aktarma', icon: '🔢', module: 'stock', keywords: 'stok sayım hareket geçmiş defter içe aktar excel csv toplu aktarım şablon kurulum' },
    ],
  },
  {
    label: 'Para',
    items: [
      { to: '/expenses', label: 'Gider', title: 'Giderler', icon: '💸', module: 'expenses', keywords: 'masraf' },
      { to: '/cheques', label: 'Çek/Senet', title: 'Çek / Senet', icon: '🧾', module: 'payments', feature: 'advancedFinance', keywords: 'çek senet portföy vade ciro tahsil karşılıksız' },
      { to: '/bank-reconciliation', label: 'Mutabakat', title: 'Banka Mutabakatı', icon: '🏦', module: 'banking', keywords: 'banka ekstre' },
      { to: '/reports', label: 'Rapor', title: 'İşletme Özeti', icon: '📊', module: 'reports', keywords: 'rapor kâr zarar dashboard' },
    ],
  },
  {
    label: 'Fiyat ve katalog',
    items: [
      { to: '/catalog', label: 'Katalog', title: 'Katalog', icon: '🗂️', module: 'catalog', keywords: 'ürün türü malzeme türü şablon kategori marka renk kalınlık ebat pleksi dekota' },
      { to: '/services', label: 'Hizmetler', title: 'Hizmet listesi', icon: '🧰', module: 'catalog', keywords: 'hizmet grup tür harf büküm yapıştırma montaj kademe kombinasyon indirim paket' },
      { to: '/price-rules', label: 'Fiyat Çatıları', title: 'Fiyat Çatıları', icon: '💰', module: 'catalog', keywords: 'fiyat çatı malzemeci tedarikçi referans döviz dolar satış önerisi' },
      { to: '/price-strategies', label: 'Fiyat Stratejileri', title: 'Fiyat Stratejileri', icon: '🧮', module: 'strategies', keywords: 'fiyat strateji formül algoritma hesap katsayı saat ücreti açılış ücreti işleme' },
    ],
  },
  {
    label: 'İşletmeler ağı',
    items: [
      { to: '/shop-transfers', label: 'İşletmeler Arası', title: 'İşletmeler Arası Satış', icon: '🔁', anyOf: ['sales', 'purchases', 'stock', 'settings'], feature: 'trade', keywords: 'işletme dükkân şube transfer aktarım satış alış onay bende var stok paylaşım pazar yetki otomatik onay' },
      { to: '/directory', label: 'Rehber', title: 'İşletme Rehberi', icon: '🧭', feature: 'directory', keywords: 'işletme firma rehber il ilçe makine lazer cnc ebat etiket iş kolu ara bul telefon' },
      { to: '/vitrin', label: 'Vitrin', title: 'Vitrin (herkese açık işletme sayfaları)', icon: '🛍️', keywords: 'vitrin yorum puan değerlendirme herkese açık profil öne çıkan işletme sayfası' },
    ],
  },
  {
    label: 'Yönetim',
    items: [
      { to: '/business', label: 'İşletme Profili', title: 'İşletme profili ve makineler', icon: '🪪', anyOf: ['settings', 'catalog'], keywords: 'profil adres il ilçe iletişim etiket makine envanter ebat rehber paylaşım borç uyarı vitrin yorum öne çıkarma' },
      { to: '/team', label: 'Ekip', title: 'Ekip ve yetkiler', icon: '👥', team: true, keywords: 'çalışan kullanıcı yetki dükkân' },
      { to: '/settings', label: 'Ayarlar', title: 'Dükkân ayarları', icon: '⚙️', module: 'settings', keywords: 'ayar telegram fiyat yedek' },
      { to: '/audit', label: 'Hareket Geçmişi', title: 'Hareket geçmişi', icon: '📜', team: true, keywords: 'denetim kayıt log kim sildi işlem geçmişi' },
      { to: '/privacy', label: 'Veri ve Gizlilik', title: 'Veri ve gizlilik', icon: '🔐', keywords: 'kvkk kişisel veri dışa aktar rıza izin pazarlama yedek' },
      { to: '/platform', label: 'Platform', title: 'Platform yönetimi', icon: '🛰️', owner: true, keywords: 'kiralama işletme onay kayıt etiket makine türü abonelik süre askıya redis önbellek' },
    ],
  },
  {
    label: 'Yardım',
    items: [
      { to: '/help', label: 'Yardım', title: 'Kullanım rehberi', icon: '❓', keywords: 'yardım kılavuz nasıl kullanılır sss soru sorun teklif nasıl hazırlanır' },
    ],
  },
];

export const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

/** Bu kullanıcının seçili dükkânda görebildiği menü öğeleri. */
export function visibleNav(
  can: (m: ShopModule) => boolean,
  managesAnyShop: boolean,
  shopCount = 1,
  isOwner = false,
  hasFeature: (f: ShopFeatureKey) => boolean = () => true,
): NavGroup[] {
  const visible = (n: NavItem): boolean => {
    if (n.owner) return isOwner;
    if (n.feature && !hasFeature(n.feature)) return false;
    if (n.team) return managesAnyShop;
    if (n.multiShop && shopCount < 2) return false;
    if (n.anyOf) return n.anyOf.some((m) => can(m));
    return !n.module || can(n.module);
  };
  return NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter(visible) })).filter(
    (g) => g.items.length > 0,
  );
}
