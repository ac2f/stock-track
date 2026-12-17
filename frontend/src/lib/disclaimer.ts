/**
 * Ürün konumlandırması metinleri (tek yerde): StockTrack bir stok takip ve iş yönetimi aracıdır;
 * muhasebe, fatura, ödeme aracılığı ya da finansal hizmet değildir. Backend'deki belge altbilgisiyle
 * (documents/services/document-model.ts) aynı cümle kullanılır.
 */
export const PRODUCT_TAGLINE = 'Stok takip ve iş yönetimi aracı';

/** Uygulama altbilgisi / hakkında: kısa sorumluluk reddi. */
export const APP_DISCLAIMER =
  'StockTrack bir stok takip ve iş yönetimi aracıdır; muhasebe, fatura, ödeme aracılığı ya da finansal hizmet değildir. ' +
  'Girilen veriler, tutarlar ve üretilen belgeler işletmenin kendi takip notlarıdır; fatura yerine geçmez.';

/** Ödeme / tahsilat ekranlarının başlık altı açıklaması. */
export const PAYMENT_NOTE_HINT =
  'İşletmenizin kendi takip notlarıdır; muhasebe kaydı veya resmî belge yerine geçmez.';

/** Ekrandan basılan/indirilen belgelerin altbilgisi. */
export const DOC_DISCLAIMER =
  'Bilgi amaçlı iç kayıttır; VUK kapsamında fatura veya fatura yerine geçen belge değildir, mali değeri yoktur.';

/** Hesaplama yardımcıları (KDV, kur, birim, fire, fiyat kuralı…) için kısa not. */
export const CALC_HINT = 'Yardımcı hesaptır; sonucu kontrol etmek kullanıcıya aittir.';

/** Döviz kuru gösterimi. */
export const FX_HINT = 'Kurlar üçüncü taraf kaynaktan alınır; bilgi amaçlıdır, gecikmeli olabilir.';

/** Vitrin / fiyat hesaplayıcı: TBK m.8 — icap değil, icaba davet. */
export const ESTIMATE_HINT = 'Gösterilen fiyatlar tahminidir; bağlayıcı teklif değildir. Kesin fiyat için işletmeden teklif alın.';

/** Telegram / WhatsApp gibi isteğe bağlı kanallar açılırken. */
export const FOREIGN_CHANNEL_HINT =
  'Bu kanal üzerinden gönderilen veriler yurt dışındaki sunuculara iletilir. Açmak işletmenin kararıdır; müşterileriniz için gereken KVKK dayanağını (aydınlatma, gerekirse açık rıza) sağlamak işletmeye aittir.';

/** Paylaşılan teklif sayfası (müşteriye açık): platform taraf değildir. */
export const shareQuoteNote = (business: string) =>
  `Bu teklif ${business} tarafından düzenlenmiştir; StockTrack yalnız yazılım sağlayıcısıdır ve teklifin tarafı değildir. Fatura veya mali belge değildir.`;

/** e-Fatura XML taslağı. */
export const EINVOICE_DRAFT_HINT =
  'TASLAK: Gelir İdaresine veya bir entegratöre iletilmez, geçerli fatura değildir. Resmî faturayı yetkili e-Fatura sisteminizden düzenleyin.';
