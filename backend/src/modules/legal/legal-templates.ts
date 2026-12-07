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

/**
 * Sistem sahibi için örnek Türkçe şablonlar (taslak olarak eklenir; sahip düzenleyip yayımlar).
 * Bilerek yalnız ikidir: Kullanım Koşulları ve KVKK Aydınlatma Metni. Açık rıza, çerez ve ticari ileti
 * metinleri örnek olarak sunulmaz (tür kodda durur; gerekirse sahip elle ekler): hizmet bunlara bağlı değildir.
 */
export const LEGAL_TEMPLATES: LegalTemplate[] = [
  {
    kind: 'terms',
    title: 'Kullanım Koşulları',
    required: true,
    body:
      NOT +
      `1. Hizmetin niteliği\nStockTrack bir stok takip ve iş yönetimi aracıdır; hizmeti [ŞİRKET ÜNVANI] sunar. ` +
      `İşletmeler ayrıca ödeme notları ve tutarları girebilir, ancak hizmet muhasebe, fatura/e-Fatura, ödeme aracılığı, ` +
      `finansal hizmet ya da finansal/vergisel/hukuki danışmanlık DEĞİLDİR. Yazılımın ürettiği teklif, satış fişi, ekstre ve benzeri ` +
      `belgeler bilgi amaçlıdır; mali değeri yoktur ve fatura yerine geçmez.\n\n` +
      `2. Veriler ve sorumluluk\nGirilen verilerin doğruluğundan ve güncelliğinden, ayrıca işletmenin kendi müşterilerine ve üçüncü kişilere ` +
      `karşı yükümlülüklerinden (fatura, vergi, sözleşme, tüketici mevzuatı vb.) işletme sorumludur. ` +
      `Hesap bilgilerinizin gizliliği ve işletmenize eklediğiniz kullanıcıların işlemleri de işletmeye aittir.\n\n` +
      `3. Kişisel veriler\nİşletme, kendi müşterilerinin ve tedarikçilerinin verileri bakımından veri sorumlusudur; ` +
      `hizmet sağlayıcı bu veriler bakımından yalnız veri işleyendir ve verileri işletmenin talimatı doğrultusunda, hizmetin gerektirdiği ölçüde işler. ` +
      `Hesap sahiplerinin verileri Aydınlatma Metni'nde açıklanmıştır.\n\n` +
      `4. Hizmetin sunumu ve sorumluluğun sınırı\nHizmet "olduğu gibi" ve "mevcut haliyle" sunulur; kesintisiz ya da hatasız çalışacağı, ` +
      `belirli bir amaca uygun olduğu taahhüt edilmez. Hizmet sağlayıcının sorumluluğu, yasaların izin verdiği ölçüde, ` +
      `olayın gerçekleştiği dönemde ödenen kiralama bedeliyle sınırlıdır; dolaylı zararlar, kâr kaybı ve veri kaybından sorumlu değildir. ` +
      `[DÜZENLEYİN]\n\n` +
      `5. Yedekleme\nVerilerinizin düzenli olarak dışa aktarılıp yedeklenmesi önerilir; yedeklemek işletmenin sorumluluğundadır.\n\n` +
      `6. Ücret ve süre\n[ÜCRET, KİRALAMA SÜRESİ VE YENİLEME KOŞULLARI].\n\n` +
      `7. Hesabın kapatılması ve veri dışa aktarma\nHesabınızı dilediğiniz zaman kapatabilirsiniz. Sona ermeden önce verilerinizi uygulama içinden dışa aktarabilirsiniz; ` +
      `[SÜRE] gün sonra veriler silinir ya da anonimleştirilir. Hizmet sağlayıcı, koşullara aykırı kullanımda hesabı askıya alabilir.\n\n` +
      `8. Uygulanacak hukuk\nUyuşmazlıklarda Türk hukuku uygulanır, [ŞEHİR] mahkemeleri ve icra daireleri yetkilidir.`,
  },
  {
    kind: 'privacy',
    title: 'KVKK Aydınlatma Metni',
    required: true,
    body:
      NOT +
      `Bu metin yalnız hizmeti kullanan hesap sahiplerinin (işletme yöneticisi ve çalışanları) kişisel verilerini kapsar. ` +
      `İşletmenin kendi müşterilerine ait veriler için veri sorumlusu işletmedir.\n\n` +
      `1. Veri sorumlusu\n[ŞİRKET ÜNVANI], [ADRES], [E-POSTA].\n\n` +
      `2. İşlenen veriler\nAd soyad, e-posta, telefon; oturum açma ve işlem kayıtları (IP adresi, cihaz/oturum bilgisi, zaman).\n\n` +
      `3. Amaç ve hukuki sebep\nHesabın oluşturulması ve hizmetin sunulması (sözleşmenin ifası), güvenliğin sağlanması ve kötüye kullanımın önlenmesi, ` +
      `yasal yükümlülükler ve meşru menfaat. Ticari ileti yalnız ayrıca vereceğiniz izinle gönderilir.\n\n` +
      `4. Aktarım\nVeriler yasal zorunluluk dışında üçüncü kişilere satılmaz; barındırma, e-posta/SMS gibi hizmet sağlayıcılarla yalnız hizmetin gerektirdiği ölçüde paylaşılır. ` +
      `Yurt dışına aktarım varsa KVKK m.9 şartlarına uyulur: [AÇIKLAYIN].\n\n` +
      `5. Saklama\nVeriler hesabınız açık olduğu sürece ve yasal saklama süreleri boyunca tutulur; oturum ve denetim kayıtları [SÜRE] saklanır.\n\n` +
      `6. Haklarınız (KVKK m.11)\nVerilerinizin işlenip işlenmediğini öğrenme, bilgi isteme, düzeltme, silme/yok etme, aktarılan kişileri öğrenme, ` +
      `itiraz etme ve zararın giderilmesini isteme haklarına sahipsiniz. Başvuru: [E-POSTA]. Verinizi uygulama içinden dışa aktarabilirsiniz.`,
  },
];
