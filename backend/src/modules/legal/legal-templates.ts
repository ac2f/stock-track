import type { LegalKind } from './entities/legal-document.entity';

/**
 * Şablon notu: `hasUnfilledTemplate` bu cümleyi ve [BÜYÜK HARFLİ] boş alanları arar; ikisi de durdukça metin
 * yayımlanamaz (örnek metin olduğu gibi kullanıcıya sunulmasın).
 */
const NOT =
  'NOT: Bu metin genel bir örnek şablondur ve hukuki danışmanlık değildir. Yayımlamadan önce kendi durumunuza göre ' +
  'düzenleyin ve bir hukuk danışmanına kontrol ettirin. Köşeli parantezli [ALANLARI] doldurun ve bu notu silin.\n\n';

export interface LegalTemplate {
  kind: LegalKind;
  title: string;
  required: boolean;
  body: string;
}

/** Başlıklı bölümleri tek metne çevirir ("1. Başlık\nmetin"). */
const sections = (parts: [string, string][]): string => parts.map(([h, t], i) => `${i + 1}. ${h}\n${t}`).join('\n\n');

/** Hizmet sağlayıcının kimliği (tüm metinlerde aynı). */
const PROVIDER =
  '[ŞİRKET ÜNVANI] (MERSİS/VKN: [MERSİS VEYA VERGİ NO], adres: [ADRES], e-posta: [E-POSTA], KEP: [KEP ADRESİ])';

/** Sistemin ürettiği belgelerin hukuki niteliği: Kullanım Koşulları ve müşteri metninde aynı anlam. */
const DOCS_NOT_INVOICE =
  'Hizmet içinde oluşturulan, görüntülenen, yazdırılan, indirilen ya da paylaşılan teklif, satış özeti, iş emri özeti, ' +
  'cari hesap ekstresi, bakiye, tahsilat, çek/senet kaydı, rapor, etiket ve e-Fatura XML taslağı dahil tüm belge ve kayıtlar ' +
  "İşletme'nin kendi iç takip notlarıdır. Bunlar 213 sayılı Vergi Usul Kanunu kapsamında fatura, perakende satış fişi, " +
  'sevk irsaliyesi, gider pusulası, müstahsil makbuzu, tahsilat makbuzu ya da bunların yerine geçen belge değildir; ' +
  'mali değeri yoktur, muhasebe kaydı, hesap mutabakatı ya da borç ikrarı yerine geçmez. e-Fatura XML taslağı Gelir İdaresi ' +
  'Başkanlığına ya da bir entegratöre iletilmez; geçerli bir fatura değildir.';

/**
 * Sistem sahibi için örnek Türkçe şablonlar (taslak olarak eklenir; sahip doldurup yayımlar).
 * Türler: işletmelere Kullanım Koşulları + Veri İşleme Şartları + hesap sahibi Aydınlatma Metni;
 * müşteri hesaplarına ayrı Koşullar ve Aydınlatma Metni. Açık rıza, çerez ve ticari ileti örneği verilmez:
 * hizmet bunlara bağlı değildir (gerekirse sahip elle ekler).
 */
export const LEGAL_TEMPLATES: LegalTemplate[] = [
  {
    kind: 'terms',
    title: 'Kullanım Koşulları ve Hizmet Sözleşmesi',
    required: true,
    body:
      NOT +
      sections([
        [
          'Taraflar ve kabul',
          `Bu koşullar, StockTrack hizmetini sunan ${PROVIDER} ("Hizmet Sağlayıcı") ile hizmete hesap açan gerçek ya da tüzel kişi ` +
            `("İşletme") arasındadır. İşletme adına hizmeti kullanan çalışanlar ve yetkililer ("Kullanıcı") İşletme'nin hesabına işlem yapar. ` +
            `Koşullar elektronik ortamda onay kutusu işaretlenerek kabul edilir; kabul edilen sürüm, tarih ve IP adresi kayıt altına alınır.`,
        ],
        [
          'Hizmetin niteliği ve ticari kullanım',
          `StockTrack, internet üzerinden kiralanan (SaaS) bir stok takip ve iş yönetimi yazılımıdır. Hizmet yalnız ticari ya da mesleki ` +
            `amaçla sunulur; İşletme hizmeti tüketici sıfatıyla edinmediğini beyan eder.\n` +
            `Hizmet; muhasebe ya da defter tutma programı, e-Fatura/e-Arşiv/e-İrsaliye özel entegratörü, ödeme hizmeti ya da elektronik para ` +
            `kuruluşu, banka, ödeme kaydedici cihaz, mali müşavirlik, vergi, hukuk ya da finans danışmanlığı DEĞİLDİR ve bunların yerine kullanılamaz.`,
        ],
        [
          'Belgelerin ve kayıtların hukuki niteliği',
          `${DOCS_NOT_INVOICE}\n` +
            `Fatura düzenleme, vergi beyanı, defter tutma, belge saklama ve bunlara ilişkin tüm yasal yükümlülükler yalnız İşletme'ye aittir. ` +
            `İşletme, bu belgeleri müşterilerine, tedarikçilerine ya da kamu kurumlarına resmî belge gibi sunmayacağını; sunması halinde doğacak ` +
            `sonuçlardan kendisinin sorumlu olduğunu kabul eder.`,
        ],
        [
          "İşletme'nin yükümlülükleri",
          `İşletme; (a) girdiği tüm verilerin doğruluğundan, güncelliğinden ve hukuka uygunluğundan, (b) vergi, fatura, tüketicinin korunması, ` +
            `mesafeli sözleşmeler, ticari elektronik ileti, kişisel verilerin korunması ve kendi faaliyetine ilişkin diğer mevzuattan doğan ` +
            `yükümlülüklerinden, (c) müşterileri, tedarikçileri, çalışanları ve diğer üçüncü kişilerle olan tüm ilişki ve anlaşmalarından, ` +
            `(d) Kullanıcı tanımlama, yetki verme, parola ve iki adımlı doğrulama dahil hesap güvenliğinden ve Kullanıcılarının tüm işlemlerinden ` +
            `sorumludur. Yetkisiz kullanımı fark ettiğinde Hizmet Sağlayıcı'ya derhal bildirir.\n` +
            `İşletme hizmeti hukuka aykırı amaçla kullanamaz; özel nitelikli kişisel veri (sağlık, din, biyometrik vb.) giremez; yazılımı kopyalayamaz, ` +
            `tersine mühendislik yapamaz, güvenlik önlemlerini aşmaya ya da hizmeti olağan kullanımın ötesinde yüklemeye çalışamaz.`,
        ],
        [
          'Teklifler, online onay, vitrin ve İşletme–müşteri ilişkisi',
          `Teklif paylaşım bağlantısı, online teklif onayı, müşteri hesabı talepleri, vitrin ve fiyat hesaplayıcı yalnız teknik araçlardır. ` +
            `Bunlar aracılığıyla kurulan her türlü sözleşme ve ilişki İşletme ile müşterisi arasındadır; Hizmet Sağlayıcı bu ilişkide taraf, ` +
            `satıcı, sağlayıcı, aracı, temsilci ya da kefil değildir. Fiyat, teslim, ayıp, iade, cayma, ödeme ve benzeri tüm talep ve ` +
            `uyuşmazlıklar İşletme ile müşterisi arasında çözülür. Online onay kaydı teknik bir kayıttır.\n` +
            `Vitrinde ve fiyat hesaplayıcıda gösterilen fiyatlar tahminidir; Türk Borçlar Kanunu m.8 uyarınca icap değil, icaba davettir. ` +
            `Vitrine yüklenen içerik, görsel ve fiyatlardan İşletme sorumludur.`,
        ],
        [
          'Hesaplamalar ve otomatik öneriler',
          `KDV, döviz kuru, birim dönüşümü, fire ve kesim, stok, fiyat kuralı, indirim, kâr analizi, satın alma önerisi, kredi limiti ve ` +
            `benzeri tüm hesaplama ve öneriler yardımcı niteliktedir; sonuçları kontrol etmek ve karar vermek İşletme'ye aittir. ` +
            `Döviz kurları üçüncü kişi kaynaklardan alınır; gecikmeli, eksik ya da hatalı olabilir ve yalnız bilgi amaçlıdır.`,
        ],
        [
          'Üçüncü kişi hizmetleri',
          `Barındırma, e-posta, Telegram, WhatsApp, kur kaynağı, banka dosyaları ve benzeri üçüncü kişi hizmetlerinin kesinti, değişiklik, ` +
            `kapanma ya da hatalarından Hizmet Sağlayıcı sorumlu değildir. Telegram ve WhatsApp gibi isteğe bağlı kanalları açmak İşletme'nin ` +
            `kararıdır; bu kanallar üzerinden gönderilen veriler yurt dışındaki sunuculara iletilebilir. İşletme, kendi müşterileri bakımından ` +
            `bu aktarımın hukuki dayanağını sağlamaktan sorumludur (bkz. Veri İşleme Şartları).`,
        ],
        [
          'Hizmetin sunumu, bakım ve değişiklik',
          `Hizmet "olduğu gibi" ve "mevcut haliyle" sunulur. Kesintisiz, hatasız ya da belirli bir amaca uygun çalışacağı taahhüt edilmez. ` +
            `Hizmet Sağlayıcı bakım, güvenlik ya da geliştirme amacıyla hizmeti geçici olarak durdurabilir; özellik ekleyebilir, değiştirebilir ` +
            `ya da kaldırabilir. Önemli değişiklikler makul süre önce uygulama içinde ya da e-posta ile duyurulur.`,
        ],
        [
          'Veriler, yedekleme ve dışa aktarma',
          `İşletme'nin girdiği veriler İşletme'ye aittir. Hizmet Sağlayıcı makul teknik ve idari güvenlik önlemlerini alır ve şifreli yedek tutar; ` +
            `ancak verilerin düzenli olarak dışa aktarılıp ayrıca yedeklenmesi İşletme'nin sorumluluğundadır.`,
        ],
        [
          'Sorumluluğun sınırlandırılması',
          `Kanunun izin verdiği azami ölçüde: (a) Hizmet Sağlayıcı; dolaylı zararlardan, kâr ve gelir kaybından, iş kesintisinden, veri kaybından, ` +
            `itibar kaybından, vergi ziyaı, idari para cezası ve gecikme faizinden ve üçüncü kişilerin taleplerinden sorumlu değildir. ` +
            `(b) Hizmet Sağlayıcı'nın her ne sebeple olursa olsun toplam sorumluluğu, zarara yol açan olaydan önceki on iki ay içinde İşletme'nin ` +
            `fiilen ödediği hizmet bedeli ile sınırlıdır. (c) Kast ve ağır kusur halleri ile kanunen sınırlandırılamayan sorumluluklar saklıdır.`,
        ],
        [
          'Tazmin',
          `İşletme'nin bu koşulları ya da mevzuatı ihlali, girdiği veriler, müşterilerine ve üçüncü kişilere karşı yükümlülükleri ya da ` +
            `Kullanıcılarının işlemleri nedeniyle Hizmet Sağlayıcı'ya yöneltilen her türlü talep, idari para cezası, yargılama gideri ve makul ` +
            `avukatlık ücretini İşletme karşılar; Hizmet Sağlayıcı ödemek zorunda kaldığı tutarı İşletme'ye rücu eder.`,
        ],
        [
          'Ücret, süre ve yenileme',
          `Hizmet bedeli [ÜCRET VE PAKETLER] olup [KDV DAHİL / HARİÇ]. Kiralama süresi [SÜRE]; süre sonunda aynı süreyle kendiliğinden yenilenir. ` +
            `Bedel vadesinde ödenmezse hizmet [GÜN SAYISI] gün sonra askıya alınabilir. Bedel değişiklikleri en az [GÜN SAYISI] gün önceden ` +
            `bildirilir ve sonraki dönemden geçerli olur. Kanunen zorunlu haller dışında ödenen bedel iade edilmez.`,
        ],
        [
          'Askıya alma ve fesih',
          `Hizmet Sağlayıcı; bu koşulların ihlali, ödeme yapılmaması, güvenlik tehdidi ya da yetkili makam talebi halinde hesabı askıya alabilir ` +
            `ya da sözleşmeyi feshedebilir. İşletme, hesabını dilediği zaman kapatabilir. Sözleşme sona erdiğinde İşletme [GÜN SAYISI] gün içinde ` +
            `verilerini dışa aktarabilir; bu süre sonunda veriler silinir ya da anonim hale getirilir. Kanunen saklanması gereken kayıtlar saklıdır.`,
        ],
        [
          'Fikri mülkiyet',
          `Yazılım, arayüz, tasarım ve belgeler üzerindeki tüm haklar Hizmet Sağlayıcı'ya aittir. İşletme'ye sözleşme süresince, münhasır olmayan, ` +
            `devredilemez ve alt lisans verilemez bir kullanım hakkı tanınır.`,
        ],
        [
          'Gizlilik',
          `Taraflar, sözleşme nedeniyle öğrendikleri ticari bilgileri gizli tutar; kanuni zorunluluk ve yetkili makam talepleri saklıdır.`,
        ],
        [
          'Mücbir sebep',
          `Doğal afet, salgın, savaş, siber saldırı, genel elektrik ya da internet kesintisi, üçüncü kişi altyapı arızası, mevzuat değişikliği ` +
            `ve tarafların kontrolü dışındaki diğer olaylar süresince taraflar yükümlülüklerini yerine getirememekten sorumlu tutulmaz.`,
        ],
        [
          'Değişiklik ve tebligat',
          `Hizmet Sağlayıcı bu koşulları güncelleyebilir; yeni sürüm uygulama içinde onaya sunulur ve onaylanmadan hizmet kullanılamaz. ` +
            `Bildirimler hesapta kayıtlı e-posta adresine ve uygulama içine yapılır; e-posta adresini güncel tutmak İşletme'nin sorumluluğundadır.`,
        ],
        [
          'Delil sözleşmesi',
          `Taraflar, uyuşmazlıklarda Hizmet Sağlayıcı'nın elektronik kayıtlarının (kabul, işlem ve denetim kayıtları dahil) 6100 sayılı ` +
            `Hukuk Muhakemeleri Kanunu m.193 uyarınca delil olacağını kabul eder.`,
        ],
        [
          'Uygulanacak hukuk ve yetki',
          `Bu sözleşmeye Türk hukuku uygulanır. Uyuşmazlıklarda [ŞEHİR] Mahkemeleri ve İcra Daireleri yetkilidir.`,
        ],
      ]),
  },
  {
    kind: 'dpa',
    title: 'Veri İşleme Şartları',
    required: true,
    body:
      NOT +
      `Bu şartlar Kullanım Koşulları'nın ekidir ve 6698 sayılı Kişisel Verilerin Korunması Kanunu ("KVKK") uyarınca İşletme ile ` +
      `${PROVIDER} ("Hizmet Sağlayıcı") arasındaki rolleri düzenler.\n\n` +
      sections([
        [
          'Roller',
          `İşletme, hizmete girdiği müşteri, müşteri yetkilisi, tedarikçi, çalışan ve diğer kişilerin verileri bakımından VERİ SORUMLUSUDUR. ` +
            `Hizmet Sağlayıcı bu veriler bakımından yalnız VERİ İŞLEYENDİR; verileri İşletme adına, onun talimatıyla ve hizmetin gerektirdiği ` +
            `ölçüde işler, kendi amaçları için kullanmaz, satmaz.`,
        ],
        [
          'İşlenen veriler',
          `Kişi grupları: İşletme'nin müşterileri ve yetkilileri, tedarikçileri, çalışanları, saha randevusundaki kişiler.\n` +
            `Veri kategorileri: kimlik (ad soyad, unvan), iletişim (telefon, e-posta, adres, il/ilçe), müşteri işlemi (teklif, satış, bakiye, ` +
            `tahsilat, çek/senet, iade), finans (vergi numarası ve vergi dairesi; şahıslarda vergi numarası T.C. kimlik numarası olabilir), ` +
            `görsel (saha dosya ve fotoğrafları), işlem güvenliği (oturum, IP adresi, işlem kaydı).\n` +
            `Özel nitelikli kişisel veri işlenmez; İşletme bu tür veri girmemeyi kabul eder.`,
        ],
        [
          "İşletme'nin yükümlülükleri",
          `İşletme; verileri hukuki bir sebebe dayanarak işlemekten, ilgili kişileri aydınlatmaktan, gerektiğinde açık rıza almaktan, ` +
            `VERBİS kaydı dahil veri sorumlusu yükümlülüklerini yerine getirmekten, ilgili kişi başvurularını yanıtlamaktan ve isteğe bağlı ` +
            `kanalları (Telegram, WhatsApp vb.) açarken KVKK m.9'daki yurt dışına aktarım şartlarını sağlamaktan sorumludur. ` +
            `Hizmet Sağlayıcı'ya verdiği talimatların hukuka uygunluğu İşletme'ye aittir.`,
        ],
        [
          "Hizmet Sağlayıcı'nın yükümlülükleri",
          `Hizmet Sağlayıcı; verileri yalnız hizmetin sunumu için işler, gizli tutar, erişimi yetkili personelle sınırlar ve şu başlıca ` +
            `önlemleri uygular: şifreli bağlantı (HTTPS), parolaların geri döndürülemez özetle saklanması, iki adımlı doğrulama seçeneği, ` +
            `rol ve yetki denetimi, denetim (işlem) kaydı, şifreli yedekleme. Bir veri ihlalini öğrendiğinde İşletme'ye gecikmeksizin ve en geç ` +
            `[SAAT SAYISI] saat içinde bildirir ve makul ölçüde yardım eder. İlgili kişi başvurularında İşletme'ye teknik destek sağlar ` +
            `(dışa aktarma, düzeltme, silme, anonimleştirme araçları uygulamadadır).`,
        ],
        [
          'Alt veri işleyenler',
          `Hizmet Sağlayıcı şu alt işleyenlerden yararlanır: barındırma: [BARINDIRMA SAĞLAYICISI VE ÜLKESİ]; e-posta gönderimi: ` +
            `[E-POSTA SAĞLAYICISI VE ÜLKESİ]; İşletme açarsa: Telegram (yurt dışı), WhatsApp (yurt dışı). Alt işleyen değişiklikleri ` +
            `uygulama içinde duyurulur.`,
        ],
        [
          'Yurt dışına aktarım',
          `Telegram ve WhatsApp kanalları isteğe bağlıdır ve İşletme'nin kararıyla açılır. İşletme bu kanalları açarak, ilgili verilerin yurt ` +
            `dışındaki sunuculara aktarılmasının kendi kararı olduğunu ve KVKK m.9 şartlarını sağlamanın kendisine ait olduğunu kabul eder.`,
        ],
        [
          'Süre ve silme',
          `Sözleşme sona erdiğinde veriler Kullanım Koşulları'ndaki dışa aktarma süresinden sonra silinir ya da anonim hale getirilir; ` +
            `yedeklerdeki kopyalar yedek saklama süresi ([GÜN SAYISI] gün) dolunca kendiliğinden silinir.`,
        ],
        [
          'Sorumluluk',
          `İşletme'nin veri sorumlusu yükümlülüklerini ihlalinden ya da hukuka aykırı talimatından doğan idari para cezaları ve tazminatlar ` +
            `İşletme'ye aittir; Hizmet Sağlayıcı ödemek zorunda kaldığı tutarı İşletme'ye rücu eder. Diğer hallerde Kullanım Koşulları'ndaki ` +
            `sorumluluk sınırları uygulanır.`,
        ],
      ]),
  },
  {
    kind: 'privacy',
    title: 'KVKK Aydınlatma Metni (İşletme Hesapları)',
    required: true,
    body:
      NOT +
      `Bu metin, StockTrack'i kullanan işletme yöneticileri ve çalışanlarının (hesap sahipleri) kişisel verilerini kapsar. ` +
      `İşletmelerin kendi müşterilerine ait veriler için veri sorumlusu ilgili işletmedir (bkz. Veri İşleme Şartları).\n\n` +
      sections([
        ['Veri sorumlusu', PROVIDER],
        [
          'İşlenen veriler',
          `Kimlik (ad soyad), iletişim (e-posta, telefon), işletme bilgileri (unvan, vergi numarası ve dairesi, adres, il/ilçe), ` +
            `hesap ve yetki bilgileri (rol, izinler, iki adımlı doğrulama durumu), işlem güvenliği (IP adresi, tarayıcı/cihaz bilgisi, oturum ` +
            `zamanları, işlem/denetim kayıtları), yasal metin kabul kayıtları, destek yazışmaları ve bağlanırsa Telegram sohbet kimliği.`,
        ],
        [
          'Amaçlar ve hukuki sebepler',
          `Hesabın açılması ve hizmetin sunulması, ücretlendirme ve lisans yönetimi (KVKK m.5/2-c: sözleşmenin kurulması ve ifası); ` +
            `yasal yükümlülükler ve yetkili makam talepleri (m.5/2-ç); hukuki taleplerin ve uyuşmazlıkların yönetimi (m.5/2-e); hizmet ` +
            `güvenliği, kötüye kullanımın önlenmesi ve hizmetin geliştirilmesi (m.5/2-f: meşru menfaat). Ticari elektronik ileti yalnız ayrıca ` +
            `vereceğiniz izinle gönderilir.`,
        ],
        [
          'Toplama yöntemi',
          `Veriler kayıt formu, uygulamanın kullanımı ve destek kanalları aracılığıyla elektronik ortamda toplanır. Tarayıcıda yalnız oturum ` +
            `ve tercihler için zorunlu yerel depolama kullanılır.`,
        ],
        [
          'Aktarım',
          `Veriler satılmaz. Hizmetin gerektirdiği ölçüde barındırma ve e-posta hizmet sağlayıcılarına, kanunen yetkili kamu kurum ve ` +
            `kuruluşlarına aktarılabilir. Telegram ya da WhatsApp bağlantısını siz açarsanız, bu kanallardan iletilen veriler yurt dışındaki ` +
            `sunuculara aktarılır; bu aktarım KVKK m.9'a uygun olarak [AKTARIM DAYANAĞINI AÇIKLAYIN].`,
        ],
        [
          'Saklama süresi',
          `Veriler hesap açık olduğu sürece ve sonrasında yasal zamanaşımı süreleri boyunca saklanır; oturum ve denetim kayıtları ` +
            `[SAKLAMA SÜRESİ] tutulur. Süre dolunca silinir, yok edilir ya da anonim hale getirilir.`,
        ],
        [
          'Haklarınız',
          `KVKK m.11 uyarınca verilerinizin işlenip işlenmediğini öğrenme, bilgi isteme, amacını öğrenme, aktarıldığı kişileri bilme, ` +
            `düzeltilmesini ya da silinmesini isteme, bu işlemlerin aktarılan kişilere bildirilmesini isteme, otomatik analiz sonucuna itiraz ` +
            `etme ve zararın giderilmesini isteme haklarına sahipsiniz. Başvurularınızı [E-POSTA] adresine kayıtlı e-postanızdan, KEP ile ` +
            `[KEP ADRESİ] adresine ya da yazılı olarak [ADRES] adresine iletebilirsiniz; en geç 30 gün içinde yanıtlanır. Hesap verinizi ` +
            `uygulama içinden dışa aktarabilirsiniz.`,
        ],
      ]),
  },
  {
    kind: 'customer',
    title: 'Müşteri Hesabı Koşulları ve Aydınlatma Metni',
    required: true,
    body:
      NOT +
      `A) KOŞULLAR\n\n` +
      sections([
        [
          'Hizmetin niteliği',
          `StockTrack, ${PROVIDER} ("Hizmet Sağlayıcı") tarafından işletmelere kiralanan bir yazılımdır. Müşteri hesabı; seçtiğiniz işletmelere ` +
            `talep iletmenizi, tekliflerini görüp yanıtlamanızı ve kayıtlarınızı izlemenizi sağlayan teknik bir araçtır.`,
        ],
        [
          'Taraf olmama',
          `Hizmet Sağlayıcı; işletmelerin sunduğu ürün ve hizmetlerin satıcısı ya da sağlayıcısı değildir, işletme ile aranızdaki sözleşmede ` +
            `taraf, aracı ya da kefil değildir. Teklifin onaylanması dahil her türlü anlaşma siz ve ilgili işletme arasında kurulur. Fiyat, ` +
            `teslim, ayıp, iade, cayma ve ödeme dahil tüm talep ve haklarınızı ilgili işletmeye karşı kullanırsınız.`,
        ],
        ['Belgeler', `${DOCS_NOT_INVOICE} Faturanızı ilgili işletmeden isteyiniz.`],
        [
          'Hesabınız',
          `Verdiğiniz bilgilerin doğru olmasından ve parolanızın gizliliğinden siz sorumlusunuz. Hizmet "olduğu gibi" sunulur; kesintisiz ya da ` +
            `hatasız çalışacağı taahhüt edilmez. Koşullara aykırı kullanımda hesap askıya alınabilir. Hesabınızı dilediğiniz zaman kapatabilirsiniz.`,
        ],
      ]) +
      `\n\nB) KVKK AYDINLATMA METNİ\n\n` +
      sections([
        [
          'Veri sorumluları',
          `Hesabınıza ait veriler için veri sorumlusu Hizmet Sağlayıcı'dır. Talep gönderdiğiniz ya da teklif aldığınız işletme, kendisine ` +
            `iletilen talep ve iletişim bilgileriniz bakımından ayrıca veri sorumlusudur; bu veriler için o işletmenin aydınlatma metni geçerlidir.`,
        ],
        [
          'İşlenen veriler',
          `Ad soyad, e-posta, telefon, il/ilçe ve adres, hesap türü, (kurumsal hesapta) firma adı, vergi numarası ve dairesi, talep içerikleri ` +
            `ve ekleri, teklif yanıtlarınız, bildirim tercihleriniz, oturum ve işlem güvenliği kayıtları (IP adresi, tarayıcı/cihaz bilgisi, zaman).`,
        ],
        [
          'Amaçlar ve hukuki sebepler',
          `Hesabın açılması ve yönetimi, taleplerinizin seçtiğiniz işletmeye iletilmesi, teklif ve bildirimlerin size ulaştırılması ` +
            `(KVKK m.5/2-c: sözleşmenin kurulması ve ifası); yasal yükümlülükler (m.5/2-ç); hizmet güvenliği ve kötüye kullanımın önlenmesi ` +
            `(m.5/2-f: meşru menfaat).`,
        ],
        [
          'Aktarım',
          `Talep ve iletişim bilgileriniz yalnız sizin seçtiğiniz işletmeye iletilir. Hizmetin gerektirdiği ölçüde barındırma ve e-posta ` +
            `hizmet sağlayıcılarına, kanunen yetkili kamu kurum ve kuruluşlarına aktarılabilir. WhatsApp bildirimini seçerseniz ilgili veriler ` +
            `yurt dışındaki sunuculara iletilir; bu aktarım KVKK m.9'a uygun olarak [AKTARIM DAYANAĞINI AÇIKLAYIN].`,
        ],
        [
          'Saklama süresi',
          `Veriler hesabınız açık olduğu sürece ve sonrasında yasal zamanaşımı süreleri boyunca saklanır, ardından silinir ya da anonim hale ` +
            `getirilir. İşletmeye iletilen veriler o işletmenin saklama politikasına tabidir.`,
        ],
        [
          'Haklarınız',
          `KVKK m.11'deki haklarınızı (bilgi isteme, düzeltme, silme, itiraz, zararın giderilmesi vb.) [E-POSTA] adresine kayıtlı ` +
            `e-postanızdan ya da yazılı olarak [ADRES] adresine başvurarak kullanabilirsiniz; en geç 30 gün içinde yanıtlanır. Bir işletmeye ` +
            `iletilmiş veriler için doğrudan o işletmeye de başvurabilirsiniz.`,
        ],
      ]),
  },
];
