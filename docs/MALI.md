# Mali belgeler

KDV ve tevkifat, belge numarası, vade ve kredi limiti, çek/senet, taksit planı ve e-Fatura hazırlığı.
Uç noktalar: [API.md § Mali belgeler](API.md), tablolar: [DATABASE.md § v10](DATABASE.md).

> **Konumlandırma (varsayılan kapalı):** Bu belgedeki her şey **gelişmiş mali özelliktir ve varsayılan KAPALIDIR**
> (`system_settings.advanced_finance=false`, işletme özelliği `advancedFinance`). StockTrack bir stok takip hizmetidir; muhasebe,
> fatura, ödeme aracılığı ya da finansal hizmet değildir. Sistem sahibi Platform'dan tüm işletmeler için ya da işletme
> işletme açabilir. Kapalıyken: KDV/tevkifat yok sayılır (`vatEnabled=false` yolu birebir sürer), kredi limiti denetlenmez ve
> alanı gizlidir, `/cheques`, `/installment-plans`, `/einvoice` uçları 403 döner, menü/sekme/alanlar görünmez, belgelerde
> resmî biçimli numara (SAT-/ALS-) basılmaz (numara arka planda üretilmeye devam eder; yeniden açınca kayıtlar hazırdır).
> Teklif numarası (TKF-) teklifi tanımlayan eski numara olduğundan listede/belgede kalır. Kapatılınca hiçbir veri silinmez.

## Temel ilke: KDV kapalıyken hiçbir şey değişmez

`app_settings.vat_enabled` **varsayılan `false`**. Kapalıyken:

- teklif, satış ve satın alma toplamları, cariye yazılan tutar, belge (HTML/PDF/CSV) çıktıları eskisi gibidir;
- istekte gelen `vatRate`, `withholdingTenths`, `vatMode` yok sayılır (kayda yazılmaz);
- belgelerde KDV/matrah/vade satırı basılmaz (şablonda yeni yer tutucular boş döner).

Bu, tek kapıdan sağlanır: `resolveDocumentVat` (`common/money/vat-doc.ts`) KDV kapalıysa `null` döndürür ve
çağıran servis eski kod yolunu aynen çalıştırır. Testler: `sales.service.spec.ts` (KDV kapalıyken toplam,
cari ve belge alanları), `quote-document.service.spec.ts` (belge çıktısında KDV izi yok). Canlı karşılaştırma:
eski sürümle aynı veritabanında aynı istekler yapıldı — teklif toplamları, satış toplamları, teklif HTML/CSV,
satış belgesi ve alış toplamı **birebir aynı**; 40 eski satış belgesi, 5 teklif (HTML ve CSV) ve 8 cari ekstresi
iki sürümde baytı baytına aynı çıktı.

## KDV ve tevkifat

- **Hesap çekirdeği**: `backend/src/common/money/vat-calc.ts`. Ön yüzdeki `frontend/src/lib/vatCalc.ts`
  bunun **birebir kopyasıdır** (bir test iki dosyayı karşılaştırır); ortak örnekler `shared/fiscal/vat-cases.json`
  (iki tarafın testi aynı örnekleri koşar).
- **Oranlar**: %0, %1, %10, %20 standart; en çok 2 ondalıklı özel oran da kabul edilir. Varsayılan oran ve fiyat biçimi ayardan.
- **Fiyat biçimi** (belge başına): `excluded` (fiyatlar KDV hariç, KDV üstüne eklenir), `included` (KDV dahil, içinden ayrılır).
- **Tevkifat**: kalem başına n/10 (2/10, 9/10 …), KDV'nin payı kadar.
- **Hesap sırası**: kalem tutarı → belge iskontosu kalemlere orantılı paylaştırılır (son kalem kalanı alır; hizmet kombinasyonu
  indirimi yalnız pakete giren hizmet kalemlerine) → matrah ve KDV (oran kalemindir) → tevkifat = KDV × n/10 →
  genel toplam = matrah + KDV; ödenecek = genel toplam − tevkifat.

### Yuvarlama kuralı (tek yerde)

- Bütün hesap **tam sayı kuruş** ile yapılır (BigInt'li bölme); kayan nokta yalnız girişte ve çıkışta.
- Bölme sonrası kuruş altı kalırsa **yarım kuruş sıfırdan uzağa** yuvarlanır (0,005 → 0,01).
- KDV, tevkifat ve iskonto payı **kalem başına** yuvarlanır; belge toplamları yuvarlanmış kalem değerlerinin toplamıdır
  (GİB e-Fatura uygulamasıyla aynı). Böylece "kalemlerin toplamı = belge toplamı" her zaman tutar.
- KDV dahil fiyatta matrah = yuvarla(brüt / (1 + oran)), KDV = brüt − matrah (matrah + KDV = brüt, kuruşu kuruşuna).

### Belgelerde ve cariye yansıma

| Belge | KDV açıkken |
|-------|-------------|
| Teklif | `total` = genel toplam; `subtotal` = kalem toplamı (girildiği biçimde); `netTotal`, `vatTotal`, `withholdingTotal`. Teklif HTML/CSV'sinde matrah, oran başına KDV, tevkifat ve ödenecek satırları |
| Satış | `saleTotal` = genel toplam. **Cariye (alıcı borcu) genel toplam − tevkifat** yazılır. Satış belgesinde KDV dökümü |
| Satın alma | `totalAmount` = genel toplam; KDV dökümü kayıtta |
| Teklif → satış | Teklifteki biçim ve oranlar satışa aynen taşınır; teklif KDV'siz açıldıysa sonradan KDV açılsa da satışa KDV eklenmez (`vatMode: none`) |

Kararlar ve sınırlar:

- **Kâr, ciro ve maliyet KDV'sizdir** (29.12.2026): raporlar kalemin matrahını (`net_amount`), alış maliyeti matrahı kullanır; KDV dahil
  belgede sahip payının KDV'si de ayrılır (`netSaleSql`, `businessMarginOf`). Cari, tahsilat ve belge toplamları KDV dahil kalır.
  Giderde KDV alanı yoktur, girilen tutar olduğu gibi düşülür. Bu tarihten önce yazılmış satışın satırındaki kâr eski hesaptır.
- **İndirim net kârdan düşer:** ekstredeki `discount` satırları (doğrudan indirim, küsurat, borç kapatma farkı) indirimin
  tarihindeki döneme yazılır (`ProfitAnalysisService`, `discounts`). İçindeki KDV payı ayrılmaz.
- İşleme ve hizmet kalemleri tamamlanınca faturalandığında (kuyruk işi) **KDV'siz** cariye yazılır; KDV yalnız
  teklif toplamında ve satış kalemlerinde görünür. Kuyruk işlerine KDV bu pakette eklenmedi.
- İşletmeler arası işlemde satış KDV'siz yazılır (`vatMode: none`): alıcının onayladığı tutar, satıcının carisi ve alıcının
  alışı aynı olur. Satıcı KDV istiyorsa birim fiyata ekler.
- Her cari hareket kendi para biriminde durur; TRY karşılığı (`base_*`) işlem gününün kuruyla saklanır ve raporda kullanılır.
- Döviz: KDV belge para biriminde hesaplanır; baz para karşılığı toplam üzerinden çevrilir (ayrı bir kur yuvarlaması yok).

## Belge numarası

| Belge | Biçim | Not |
|-------|-------|-----|
| Teklif | `TKF-2026-0001` | Var olan biçim korundu (Corel klasörleri ve eski numaralar bozulmasın); sıra artık sayaçtan |
| Satış | `SAT-2026-000123` | Yeni |
| Satın alma | `ALS-2026-000123` | Yeni |

- Sıra **işletme başına, yıllık**; `shop_counters` anahtarı `doc_<ÖN EK>_<yıl>` (stok kodu sayacıyla aynı desen).
- Atomik: tek `INSERT … ON CONFLICT DO UPDATE … GREATEST(sayaç + 1, mevcut en büyük + 1)`. Satırı güncelleyen işlem
  bitene dek diğerleri bekler → eşzamanlı iki belge aynı numarayı alamaz. Sayaç **belgenin transaction'ındadır**:
  işlem geri alınırsa numara da geri döner (boşluk kalmaz). Canlı denemede 40 eşzamanlı satış ve 25 eşzamanlı teklif
  benzersiz ve ardışık numara aldı. `(shop_id, doc_no)` benzersiz indeksi son güvencedir.
- **Eski kayıtlar numarasız kalır** (karar: boot geçişi yok — geçmiş belgelere sonradan numara vermek
  basılmış belgelerle çelişir). Belgede numara yoksa eski gösterim (`#kimlik8`) sürer. Sayaç, mevcut en büyük numaranın
  ilerisinden başladığından eski/elle girilmiş numaralarla çakışmaz.
- Yerel sunucu (replika) belge numaraları teklifteki gibi yeniden oynatmada korunur (`sales.doc_no`, `purchase_orders.doc_no`).

## Vade / ödeme koşulu

- Önceliği: belgede `paymentTermDays` → müşterinin varsayılanı (`customers.payment_term_days`) → işletme varsayılanı
  (`default_payment_term_days`). 0 = peşin/vadesiz.
- Belgeye `payment_term_days` ve `due_date` (belge günü + gün) yazılır; satış belgesinde "Vade", teklifte "Ödeme koşulu" görünür.
- Vade henüz cari ekstre/yaşlandırma raporunu değiştirmez (yalnız belge ve kayıt).

## Kredi limiti

- `customers.credit_limit` (boş = sınırsız). Satış (doğrudan ve teklif dönüşümü) borcu **mevcut bakiye + yeni borç > limit** ise
  **409 `CREDIT_LIMIT_EXCEEDED`** döner; kayıt yazılmaz.
- Yönetici/sahip `creditOverride: true` ile geçer; çalışan override isterse 403. Arayüz dönüşümde uyarıyı gösterir,
  yöneticiye "Limiti aş ve dönüştür" sorar.
- Müşteri satırı kilitlenerek denetlenir (eşzamanlı iki satış aynı boşluğu iki kez kullanamaz).
- Denetlenmeyenler (bilinçli): dükkânlar arası aktarım, geriye dönük "kaydet ve dönüştür" girişi, işleme faturalaması, elle cari hareketi.
- Limit baz para (TRY) üzerindedir.

## KDV'li tahsilat

Cari (borç/bakiye) **KDV hariç** işler. Müşteri KDV dahil öderse tahsilatta **KDV'li** seçilir ve oran girilir (varsayılan %20):

- Kasaya/bankaya giren para tam kaydedilir (`payments.amount`, `base_amount`); çalışan kasası, banka mutabakatı ve tahsilat
  toplamları bu tutarı kullanır.
- Cariden yalnız KDV hariç kısım düşer: `ledger_amount = base_amount / (1 + oran)` (kuruşa yuvarlanır, `priceWithoutVat`).
  Örnek: borç 2.000, KDV'li %20 tahsilat 1.200 → bakiye 1.000. Ekstre açıklaması: `KDV dahil 1.200,00 (KDV %20: 200,00)`.
- `vat_rate` ve `ledger_amount` boşsa (eski kayıtlar ve KDV'siz tahsilat) tutarın tamamı düşer.
- Borç kapatmada indirim KDV hariç kısma göre hesaplanır. Düzeltmede oran değişebilir; `vatRate: 0` KDV'siz yapar.
- Yalnız tahsilatta (para girişi) geçerlidir ve gelişmiş mali özellikten bağımsızdır. Satışlar cariye KDV **dahil** işleniyorsa
  (KDV açık işletme) kullanılmamalıdır; yoksa KDV borçta kalır.

## Çek / senet

- Müşteriden alınan evrak portföye girer; **alınınca müşteri alacaklanır** (borcu düşer, cari ekstrede ödeme olarak görünür).
- Durumlar: `in_portfolio` → `collected` (tahsil) | `endorsed` (ciro; kime yazılmalı) | `bounced` (karşılıksız). `endorsed` → `collected` | `bounced`.
  Tahsil ve karşılıksız son durumdur.
- `bounced` → müşteri aynı tutarla **yeniden borçlanır**. Tahsil ve ciro cariyi değiştirmez.
- Yalnız portföydeki evrak silinebilir, Çek/Senet sayfasından (cari hareketi geri alınır; ekstreden silinmez). Tutar baz para birimindedir (kur yok).
- Portföy özeti: duruma göre adet/tutar, vadesi geçen, 7 gün içinde gelen. Arayüz: **Çek/Senet** sayfası (`payments` izni).
- Bu pakette bankaya tahsile verme/hesaba işleme ve **kendi düzenlediğimiz** çek/senet yok (yalnız alınan evrak).

## Taksit planı

- `POST /installment-plans`: toplam tutar eşit taksitlere bölünür; kuruş farkı ilk taksitlere birer kuruş dağılır (toplam kuruşu
  kuruşuna tutar); vadeler aylık (ay sonunda ayın son gününe iner).
- Plan **cariyi değiştirmez** (borç satışla zaten yazılmıştır). Taksit tahsilatı gerçek bir müşteri tahsilatı (`Payment`) kaydeder ve taksite
  bağlar; kısmi ödeme olur, kalandan fazlası reddedilir; hepsi ödenince plan `completed`.
- `GET /installment-plans/due` vadesi gelmiş ödenmemiş taksitleri verir.
- Arayüz bu pakette **yok** (yalnız API); çek/senet sayfası ve ayar/teklif/müşteri alanları var.

## e-Fatura hazırlığı

- `modules/einvoice`: `InvoiceProvider` arayüzü (`buildXml`, `send`, `isConfigured`), `NullProvider` (XML üretir, **göndermez**),
  `buildUblTrInvoice` (saf fonksiyon, UBL-TR 2.1 iskeleti: Invoice, TaxTotal/TaxSubtotal (KDV 0015), WithholdingTaxTotal, LegalMonetaryTotal, InvoiceLine).
- Girdi satışta **saklanan** KDV değerleridir (yeniden hesaplanmaz). KDV'siz satıştan XML üretilmez (400).
- **Özel entegratör seçimi operatör kararıdır**; seçilince yalnız `INVOICE_PROVIDER`'ın bağlandığı sınıf değişir. İskelette olmayanlar:
  XAdES imzası, GİB zarfı, şema doğrulaması, tevkifat vergi türü kodu (genel `601`; işlem türüne göre 6xx seçilmeli), irsaliye/iade türleri,
  e-Arşiv, ticari fatura yanıtları. Birim ve miktar satış belgesindekidir (m²'de alan, asgaride faturalanan ölçü),
  birim fiyat = matrah / miktar (sekiz haneye kadar). Fatura günü ve saati Türkiye saatidir.

## Testler

| Alan | Dosya |
|------|-------|
| Hesap çekirdeği, yuvarlama, ortak örnekler, ön yüz kopyası aynı mı | `common/money/vat-calc.spec.ts`, `frontend/src/lib/vatCalc.test.ts` |
| KDV kapalıyken eski toplam / cari / belge alanları; KDV hariç, dahil, tevkifat | `modules/sales/sales.service.spec.ts` |
| Kredi limiti, vade | `fiscal/credit-limit.spec.ts`, `sales.service.spec.ts` |
| Belge numarası biçimi, sıra, yıl, sayaç geride kalması | `fiscal/doc-number.spec.ts` (eşzamanlılık canlı denemede) |
| Çek/senet, taksit | `fiscal/cheques.service.spec.ts`, `fiscal/installment-schedule.spec.ts` |
| Belge çıktısı (KDV yok/var) | `documents/services/quote-document.service.spec.ts` |
| e-Fatura XML | `einvoice/einvoice.spec.ts` |
