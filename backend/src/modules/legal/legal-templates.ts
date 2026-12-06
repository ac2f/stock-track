import type { LegalKind } from './entities/legal-document.entity';

const NOT =
  'NOT: Bu metin genel bir örnek şablondur ve hukuki danışmanlık değildir. Yayımlamadan önce kendi durumunuza göre ' +
  'düzenleyin ve bir hukuk danışmanına kontrol ettirin. Köşeli parantezli [ALANLARI] doldurun ve bu notu silin.\n\n';

export interface LegalTemplate {
  kind: LegalKind;
  title: string;
  required: boolean;
  body: string;
}

/** Sistem sahibi için örnek Türkçe şablonlar (taslak olarak eklenir; sahip düzenleyip yayımlar). */
export const LEGAL_TEMPLATES: LegalTemplate[] = [
  {
    kind: 'privacy',
    title: 'Aydınlatma Metni (KVKK m.10)',
    required: true,
    body:
      NOT +
      `1. Veri sorumlusu\n[ŞİRKET ÜNVANI], [ADRES], [E-POSTA] (StockTrack hizmetinin sağlayıcısı).\n\n` +
      `2. İşlenen veriler\nKimlik ve iletişim bilgileri (ad, e-posta, telefon), işletme bilgileri, hizmet kullanımına ilişkin kayıtlar ` +
      `(işlem geçmişi, oturum açma kayıtları, IP adresi), işletmenizin müşterilerine ve tedarikçilerine ait sizin girdiğiniz veriler.\n\n` +
      `3. Amaçlar ve hukuki sebepler\nHizmetin sunulması ve sözleşmenin ifası, güvenliğin sağlanması ve denetim kayıtlarının tutulması, ` +
      `yasal yükümlülüklerin yerine getirilmesi, meşru menfaat (hizmetin geliştirilmesi). Ticari ileti yalnız ayrıca vereceğiniz izinle gönderilir.\n\n` +
      `4. Aktarım\nVeriler yasal zorunluluk dışında üçüncü kişilere satılmaz. Barındırma, e-posta/SMS gibi hizmet sağlayıcılarla yalnız hizmetin gerektirdiği ölçüde paylaşılır. ` +
      `Yurt dışına aktarım varsa KVKK m.9 şartlarına uyulur: [AÇIKLAYIN].\n\n` +
      `5. Saklama\nVeriler hizmet süresince ve yasal saklama süreleri boyunca tutulur; denetim kayıtları iki yıl saklanır.\n\n` +
      `6. Haklarınız (KVKK m.11)\nVerilerinizin işlenip işlenmediğini öğrenme, bilgi isteme, düzeltme, silme/yok etme, aktarılan kişileri öğrenme, ` +
      `itiraz ve zararın giderilmesini isteme haklarına sahipsiniz. Başvuru: [E-POSTA]. Uygulama içinden verinizi dışa aktarabilirsiniz.`,
  },
  {
    kind: 'terms',
    title: 'Kullanım Şartları',
    required: true,
    body:
      NOT +
      `1. Hizmet\nStockTrack; stok, teklif, satış, cari hesap ve iş takibi için bulut tabanlı bir yönetim yazılımıdır. Hizmeti [ŞİRKET ÜNVANI] sunar.\n\n` +
      `2. Hesap ve sorumluluk\nHesap bilgilerinizin gizliliğinden siz sorumlusunuz. İşletmenize eklediğiniz kullanıcıların işlemlerinden işletme yöneticisi sorumludur. ` +
      `İşletmenizin müşteri verilerini hukuka uygun girmek sizin sorumluluğunuzdadır.\n\n` +
      `3. Belgeler\nYazılımın ürettiği satış fişi, teklif ve benzeri belgeler bilgi amaçlıdır; mali değeri yoktur ve e-Fatura/e-Arşiv yerine geçmez.\n\n` +
      `4. Ücret ve süre\n[ÜCRET, KİRALAMA SÜRESİ VE YENİLEME KOŞULLARI].\n\n` +
      `5. Veriler ve sona erme\nSözleşme sona erdiğinde verilerinizi dışa aktarabilirsiniz; [SÜRE] gün sonra veriler silinir/anonimleştirilir.\n\n` +
      `6. Sorumluluğun sınırı, uygulanacak hukuk\n[DÜZENLEYİN]. Uyuşmazlıklarda Türk hukuku uygulanır, [ŞEHİR] mahkemeleri yetkilidir.`,
  },
  {
    kind: 'consent',
    title: 'Açık Rıza Metni',
    required: false,
    body:
      NOT +
      `Yalnız kanunda açıkça öngörülmeyen, rızaya dayanan işlemler için kullanın (örn. işletme ağında borç/müşteri bilgisi paylaşımı, yurt dışı aktarım). ` +
      `Hizmetin kendisi bu rızaya bağlanamaz.\n\n` +
      `[İŞLEME AMACI] amacıyla, [VERİ KATEGORİLERİ] kişisel verilerimin [ALICI GRUBU] ile paylaşılmasına, ` +
      `Aydınlatma Metni'ni okuyup anladığımı beyan ederek, açık rıza veriyorum. Rızamı istediğim zaman geri alabileceğimi biliyorum.`,
  },
  {
    kind: 'cookie',
    title: 'Çerez Politikası',
    required: false,
    body:
      NOT +
      `Uygulama oturumun sürdürülmesi için zorunlu çerez/yerel depolama kullanır (oturum jetonu, dil ve görünüm tercihi); bunlar için onay gerekmez. ` +
      `Analiz veya reklam amaçlı çerez kullanırsanız burada türünü, süresini ve nasıl reddedileceğini belirtin ve ayrıca onay alın: [DÜZENLEYİN].`,
  },
  {
    kind: 'marketing',
    title: 'Ticari Elektronik İleti İzni',
    required: false,
    body:
      NOT +
      `Tarafıma [ŞİRKET ÜNVANI] tarafından ürün, kampanya ve duyurulara ilişkin ticari elektronik ileti (e-posta/SMS) gönderilmesine izin veriyorum. ` +
      `Bu izni dilediğim zaman, Hesap ayarlarından ya da iletideki bağlantıdan ücretsiz geri alabilirim. Bu izin hizmet kullanımının şartı değildir.`,
  },
];
