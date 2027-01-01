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
  /** Başlıktaki simgenin rengi; açılan grubun ekranlarını başlığa bağlayan çizgi de bu renktir. */
  color: string;
  /** Başlık simgesi: 24×24 çizim yolu (ekran simgeleri emoji olduğundan başlık ayırt edilsin). */
  path: string;
  items: NavItem[];
}

/**
 * Menü grupları. İlk grup hep açıktır ve telefondaki alt çubuk ilk dört görünür öğeyi alır; ötekiler masaüstünde açılıp
 * kapanır. Her ekranın simgesi ayrıdır.
 */
export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Günlük işler',
    color: '#2563eb',
    path: 'M13 2 4 14h7l-1 8 9-12h-7z',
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
    color: '#7c3aed',
    path: 'M9 4h6v3H9zM7 5H5v16h14V5h-2M8.5 14l2.5 2.5 4.5-5',
    items: [
      { to: '/field-board', label: 'Pano', title: 'İş Panosu (aşamalar)', icon: '📋', module: 'processing', keywords: 'aşama tasarım onay üretim montaj teslim kanban saha iş emri' },
      { to: '/schedule', label: 'Takvim', title: 'Keşif / Montaj Takvimi', icon: '📅', module: 'processing', keywords: 'randevu keşif montaj teslim takvim bugünkü işlerim saha' },
      { to: '/customer-requests', label: 'Gelen talepler', title: 'Gelen talepler (müşteri hesapları)', icon: '📥', anyOf: ['quotes', 'customers'], feature: 'customerRequests', keywords: 'müşteri talep teklif isteği hesap bağlama davet kodu' },
    ],
  },
  {
    label: 'Stok işlemleri',
    color: '#b45309',
    path: 'M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8',
    items: [
      { to: '/purchases', label: 'Satın Alma', title: 'Satın Alma', icon: '🛒', module: 'purchases', keywords: 'tedarikçi alış' },
      { to: '/stock-history', label: 'Stok geçmişi', title: 'Stok geçmişi', icon: '🕘', module: 'stock', keywords: 'ne girdi ne kestim kesilen satılan giren malzeme hareket tarih girişi sil' },
      { to: '/stock-tools', label: 'Sayım ve aktarma', title: 'Stok hareketleri, sayım ve içe aktarma', icon: '🔢', module: 'stock', keywords: 'stok sayım hareket geçmiş defter içe aktar excel csv toplu aktarım şablon kurulum' },
    ],
  },
  {
    label: 'Para',
    color: '#047857',
    path: 'M3 7h18v12H3zM3 7l12-4v4M16 13h2',
    items: [
      { to: '/expenses', label: 'Gider', title: 'Giderler', icon: '💸', module: 'expenses', keywords: 'masraf' },
      { to: '/cheques', label: 'Çek/Senet', title: 'Çek / Senet', icon: '🧾', module: 'payments', feature: 'advancedFinance', keywords: 'çek senet portföy vade ciro tahsil karşılıksız' },
      { to: '/bank-reconciliation', label: 'Mutabakat', title: 'Banka Mutabakatı', icon: '🏦', module: 'banking', keywords: 'banka ekstre' },
      { to: '/reports', label: 'Rapor', title: 'İşletme Özeti', icon: '📊', module: 'reports', keywords: 'rapor kâr zarar dashboard' },
    ],
  },
  {
    label: 'Fiyat ve katalog',
    color: '#be185d',
    path: 'M3 3h9l9 9-9 9-9-9zM8 8h.01',
    items: [
      { to: '/catalog', label: 'Katalog', title: 'Katalog', icon: '🗂️', module: 'catalog', keywords: 'ürün türü malzeme türü şablon kategori marka renk kalınlık ebat pleksi dekota' },
      { to: '/services', label: 'Hizmetler', title: 'Hizmet listesi', icon: '🧰', module: 'catalog', keywords: 'hizmet grup tür harf büküm yapıştırma montaj kademe kombinasyon indirim paket' },
      { to: '/price-rules', label: 'Fiyat Çatıları', title: 'Fiyat Çatıları', icon: '💰', module: 'catalog', keywords: 'fiyat çatı malzemeci tedarikçi referans döviz dolar satış önerisi' },
      { to: '/price-strategies', label: 'Fiyat Stratejileri', title: 'Fiyat Stratejileri', icon: '🧮', module: 'strategies', keywords: 'fiyat strateji formül algoritma hesap katsayı saat ücreti açılış ücreti işleme' },
    ],
  },
  {
    label: 'İşletmeler ağı',
    color: '#0e7490',
    path: 'M12 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM5 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM11 8l-5 8M13 8l5 8',
    items: [
      { to: '/shop-transfers', label: 'İşletmeler Arası', title: 'İşletmeler Arası Satış', icon: '🔁', anyOf: ['sales', 'purchases', 'stock', 'settings'], feature: 'trade', keywords: 'işletme dükkân şube transfer aktarım satış alış onay bende var stok paylaşım pazar yetki otomatik onay' },
      { to: '/directory', label: 'Rehber', title: 'İşletme Rehberi', icon: '🧭', feature: 'directory', keywords: 'işletme firma rehber il ilçe makine lazer cnc ebat etiket iş kolu ara bul telefon' },
      { to: '/vitrin', label: 'Vitrin', title: 'Vitrin (herkese açık işletme sayfaları)', icon: '🛍️', keywords: 'vitrin yorum puan değerlendirme herkese açık profil öne çıkan işletme sayfası' },
    ],
  },
  {
    label: 'Yönetim',
    color: '#475569',
    path: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 4v6M8 14v6',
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
    color: '#475569',
    path: 'M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2M12 18h.01',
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
