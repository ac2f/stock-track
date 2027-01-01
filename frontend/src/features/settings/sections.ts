/**
 * Ayarlar ekranının bölümleri: soldaki menü, arama ve kart başlıkları.
 * Ayrı dosyadadır — hızlı arama (Ctrl+K) Ayarlar ekranının parçasını
 * yüklemeden bölümleri listeleyebilsin.
 */

import type { ShopFeatureKey } from '../../types';

export type SectionId =
  | 'isletme'
  | 'gorunum'
  | 'fiyatlandirma'
  | 'doviz'
  | 'fiyat-duzeltme'
  | 'musteri-gruplari'
  | 'mali'
  | 'corel'
  | 'yerel-sunucu'
  | 'katalog'
  | 'kilit'
  | 'telegram'
  | 'olay-bildirimleri'
  | 'musteri-bildirimleri'
  | 'sabah-ozeti'
  | 'yedek'
  | 'bakim'
  | 'bildirimler';

export interface SectionMeta {
  id: SectionId;
  icon: string;
  title: string;
  /** Hızlı aramadaki kısa ad. */
  short: string;
  /** Telefondaki listede adın altındaki kısa yazı. */
  description: string;
  /** Aramada eşleşen ek sözcükler. */
  keywords: string;
  /** Yalnız sistem sahibine görünür (sayfadaki koşulla aynı). */
  ownerOnly?: boolean;
  /** Yalnız işletme yöneticisine (ve sistem sahibine) görünür; çalışana hiç görünmez. */
  adminOnly?: boolean;
  /** Sistem sahibinin işletmeye açtığı özellik gerekir (kapalıysa bölüm hiç görünmez). */
  feature?: ShopFeatureKey;
}

/** Sayfadaki sırayla bütün bölümler (hızlı arama da bu listeyi kullanır). */
export const SECTIONS: SectionMeta[] = [
  {
    id: 'isletme',
    icon: '🏪',
    title: 'İşletme bilgileri',
    short: 'İşletme',
    description: 'Ad, adres, iletişim',
    keywords: 'ad isim adres telefon vergi vkn pdf belge fatura başlık',
  },
  {
    id: 'gorunum',
    icon: '👁️',
    title: 'Görünüm',
    short: 'Görünüm',
    description: 'Belge ayrıntısı, Geri al düğmesi',
    keywords: 'geri al ekstre cari düğme gizle göster',
  },
  {
    id: 'fiyatlandirma',
    icon: '💰',
    title: 'Fiyatlandırma',
    short: 'Fiyatlandırma',
    description: 'Birim ücretler, kâr, komisyon',
    keywords:
      'fiyat ücret birim metre m2 metrekare süre saatlik dakika adet kâr kar yüzde marj markup konsinye komisyon perakende kesim işçilik asgari',
  },
  {
    id: 'doviz',
    icon: '💱',
    title: 'Döviz',
    short: 'Döviz',
    description: 'Ana para birimi, kurlar',
    keywords: 'döviz doviz kur para birimi dolar euro avro sterlin lira usd eur gbp try tl çevir karşılık',
    adminOnly: true,
  },
  {
    id: 'musteri-gruplari',
    icon: '🏷️',
    title: 'Müşteri grupları ve sadakat',
    short: 'Müşteri grupları',
    description: 'Liste indirimi, ciro kademeleri',
    keywords: 'müşteri grup segment bayi toptan kurumsal perakende fiyat listesi indirim sadakat ciro kademe altın gümüş',
    adminOnly: true,
  },
  {
    id: 'fiyat-duzeltme',
    icon: '💲',
    title: 'Onaylı teklif fiyat düzeltme',
    short: 'Fiyat düzeltme',
    description: 'Onaylı teklifi 10 dakika düzelt',
    keywords: 'fiyat düzelt onaylı teklif kabul satış kuyruk iş değiştir 10 dakika kilit aç',
    adminOnly: true,
  },
  {
    id: 'mali',
    icon: '🧾',
    title: 'Gelişmiş mali ayarlar (KDV ve vade)',
    short: 'KDV / Vade',
    description: 'KDV oranı, ödeme koşulu',
    keywords: 'kdv vergi tevkifat oran yüzde hariç dahil fatura vade ödeme koşulu gün matrah',
    // Gelişmiş mali özellik: sistem sahibi açmadıkça ayar ekranında da görünmez.
    feature: 'advancedFinance',
  },
  {
    id: 'corel',
    icon: '🖌️',
    title: 'Corel entegrasyonu',
    short: 'Corel',
    description: 'Eklenti adresi ve anahtarı',
    keywords: 'coreldraw eklenti ac2f anahtar api key dxf runner klasör',
    feature: 'corel',
  },
  {
    id: 'yerel-sunucu',
    icon: '🖥️',
    title: 'Yerel sunucular (çevrimdışı çalışma)',
    short: 'Yerel sunucu',
    description: 'İnternet kesilince çalışma',
    keywords: 'replika offline çevrimdışı internet kesinti eşitleme senkron yerel sunucu anahtar token',
    ownerOnly: true,
  },
  {
    id: 'katalog',
    icon: '🗂️',
    title: 'Katalog sağlığı',
    short: 'Katalog',
    description: 'Farklı yazılmış kopyalar',
    keywords: 'kopya birleştir tekrar mükerrer marka renk ebat kalınlık şablon',
  },
  {
    id: 'kilit',
    icon: '🔒',
    title: 'Ekran kilidi',
    short: 'Ekran kilidi',
    description: 'Bu cihazda PIN',
    keywords: 'pin şifre parola kilitle süre dakika güvenlik',
  },
  {
    id: 'telegram',
    icon: '📨',
    title: 'Telegram',
    short: 'Telegram',
    description: 'Bildirim grubu',
    keywords: 'bot grup sohbet chat id bildirim test mesaj',
  },
  {
    id: 'olay-bildirimleri',
    icon: '🔔',
    title: 'Bana gelen bildirimler',
    short: 'Bana bildirim',
    description: 'Hangi haber nereye gelsin',
    keywords: 'bildirim telefon push teklif görüntüledi onay ret değişiklik not telegram aç kapat',
  },
  {
    id: 'musteri-bildirimleri',
    icon: '💬',
    title: 'Müşteri bildirimleri',
    short: 'Müşteri bildirimi',
    description: 'E-posta ve WhatsApp',
    keywords: 'müşteri bildirim e-posta mail whatsapp wa şablon iş durumu teklif randevu hatırlatma ödeme borç vade vazgeç opt-out smtp meta',
    adminOnly: true,
  },
  {
    id: 'sabah-ozeti',
    icon: '☀️',
    title: 'Sabah özeti',
    short: 'Sabah özeti',
    description: 'Günün işleri, stok, teklif',
    keywords: 'günlük rapor telegram geciken bekleyen iş plaka stok teklif',
  },
  {
    id: 'yedek',
    icon: '🗄️',
    title: 'Veritabanı yedekleme',
    short: 'Yedek',
    description: 'İndir, geri yükle',
    keywords: 'backup sql enc şifreli geri yükle indir anahtar',
    ownerOnly: true,
  },
  {
    id: 'bakim',
    icon: '🧹',
    title: 'Bakım — kayıt ve log temizliği',
    short: 'Bakım',
    description: 'Eski kayıt ve loglar',
    keywords: 'log temizlik temizle sil docker yedek dosya disk',
    ownerOnly: true,
  },
  {
    id: 'bildirimler',
    icon: '📜',
    title: 'Bildirim geçmişi',
    short: 'Bildirimler',
    description: 'Son gönderilenler',
    keywords: 'gönderim defteri log telegram hata yedek borç stok',
  },
];


/**
 * Bu kullanıcının görebildiği bölümler: sistem sahibine özel olanlar yalnız sistem
 * sahibine, bir özelliğe bağlı olanlar (Corel ...) yalnız o özelliği açık işletmeye.
 * Ayarlar ekranı ve hızlı arama (Ctrl+K) aynı listeyi kullanır; kapalı özelliğin
 * adı hiçbir yerde (bölüm, arama, öneri) görünmez.
 */
export function visibleSections(
  isOwner: boolean,
  hasFeature: (f: ShopFeatureKey) => boolean,
  isShopAdmin = false,
): SectionMeta[] {
  return SECTIONS.filter(
    (s) => (!s.ownerOnly || isOwner) && (!s.adminOnly || isOwner || isShopAdmin) && (!s.feature || hasFeature(s.feature)),
  );
}

/** Ayarlar menüsünün grupları (soldaki sıra). Her bölüm tam bir gruptadır. */
export const SECTION_GROUPS: { title: string; ids: SectionId[] }[] = [
  { title: 'İşletme ve belgeler', ids: ['isletme', 'gorunum', 'mali'] },
  { title: 'Fiyatlar', ids: ['fiyatlandirma', 'doviz', 'musteri-gruplari', 'fiyat-duzeltme'] },
  { title: 'Bildirimler', ids: ['olay-bildirimleri', 'musteri-bildirimleri', 'telegram', 'sabah-ozeti', 'bildirimler'] },
  { title: 'Sistem', ids: ['kilit', 'katalog', 'corel', 'yerel-sunucu', 'yedek', 'bakim'] },
];
