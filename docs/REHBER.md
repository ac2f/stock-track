# StockTrack Kullanım Rehberi

StockTrack bir **stok takip ve iş yönetimi aracıdır**. Bu rehber tabela ve reklam atölyeleri, malzemeciler ve baskıcılar için yazıldı. Teknik bilgi gerektirmez: her bölüm
"hangi menüye girilir, hangi düğmeye basılır, ekranda ne olur" sırasıyla anlatır. En ayrıntılı bölüm
[İş teklifi](#teklif) bölümüdür; orada bir dükkân tabelasının teklifinden tahsilatına kadar bütün yol rakamlarla
gösterilir.

> **Neyi yapar, neyi yapmaz?** StockTrack stok, teklif, satış ve iş takibi içindir. Ödeme tutarlarını ve notlarını da
> girebilirsiniz; bunlar **işletmenizin kendi takip notlarıdır**. Sistem muhasebe programı, fatura/e-Fatura düzenleyicisi,
> ödeme aracısı ya da finansal hizmet **değildir**; ürettiği belgelerin mali değeri yoktur. KDV, çek/senet, taksit gibi
> gelişmiş mali özellikler **isteğe bağlıdır**, varsayılan olarak kapalıdır ([Gelişmiş mali özellikler](#gelismis-mali)).
> Girdiğiniz verilerin doğruluğundan ve kendi müşterilerinize karşı yükümlülüklerinizden siz sorumlusunuz; verilerinizi
> düzenli aralıklarla dışa aktarıp yedeklemenizi öneririz.

> **Rehbere nereden ulaşılır?** Uygulamada sol menüde (telefonda **Menü**'de) **❓ Yardım**. Ekranların başlığındaki
> **?** düğmesi rehberin o ekranla ilgili bölümünü açar. Rehberin üstündeki arama kutusuna "kapora", "fire", "m²"
> gibi bir sözcük yazarak ilgili bölümleri bulabilirsiniz.

> **Görmediğiniz bir menü ya da düğme mi var?** Ekranlar kişiye verilen izinlere göre görünür. Bazı özellikler
> (işletmeler arası satış, işletme rehberi, müşteri ağı …) sistem sahibi tarafından işletme işletme açılır. Rehberde
> anlatılan bir ekranı göremiyorsanız işletme yöneticinize ya da sistem sahibine sorun.

## İçindekiler

1. [Hızlı başlangıç (1 sayfa)](#hizli-baslangic)
2. [Kim ne yapar? Rol bazlı özet](#roller)
3. [Başlarken: kayıt ve ilk kurulum](#baslarken)
4. [Stok](#stok)
5. [İş teklifi: hazırlamaktan tahsilata](#teklif)
6. [Satışlar, tahsilat ve cari hesap](#cari)
7. [Giderler, satın alma, banka mutabakatı, raporlar](#finans)
8. [İşletmeler arası satış, işletme rehberi, müşteri ağı](#isletmeler-agi)
9. [İnternet kesilince: çevrimdışı çalışma ve yerel sunucu](#cevrimdisi)
10. [Telegram bildirimleri](#telegram)
11. [Yeni özellikler ve yakında gelecekler](#yeni)
12. [Sık sorulan sorular ve sorun giderme](#sss)

---

<a id="hizli-baslangic"></a>
## 1. Hızlı başlangıç (1 sayfa)

İlk gün yapılacaklar, sırasıyla. Her adımın ayrıntısı rehberin ilgili bölümündedir.

1. **Giriş yapın.** İşletmeniz yeni kaydolduysa sistem sahibinin onayını bekleyebilir ([Kayıt](#kayit)).
2. **İşletme bilgilerinizi yazın:** **Ayarlar › İşletme bilgileri** — ad, adres, telefon, vergi no. Bu bilgiler teklif,
   fatura ve ekstre belgelerinin başında çıkar ([İşletme bilgileri](#isletme-ayarlari)).
3. **Katalog kipini seçin:** **Katalog** ekranının üstünde **Basit** (yalnız malzeme türü: "Alüminyum Kompozit") ya da
   **Ayrıntılı** (marka, renk, kalınlık, ebat ile) ([Katalog](#katalog)).
4. **Malzeme türlerinizi ve ürün türlerinizi açın:** **Katalog** — Pleksi, Dekota, Kompozit, Folyo …
5. **Fiyatlarınızı girin:** **Ayarlar › Fiyatlandırma** (m², metre, saat, adet ücreti; genel kâr yüzdesi) ve
   isterseniz **Fiyat Çatıları** (malzemecilerin fiyatları) ([Fiyatlandırma](#fiyatlandirma)).
6. **Hizmet listenizi kurun:** **Hizmetler** — folyo kaplama, montaj, harf büküm … ([Hizmetler](#hizmetler)).
7. **Stoğunuzu girin:** **Stok › + Yeni stok kalemi** — tabaka, rulo, adetli malzeme ([Stok girişi](#stok-girisi)).
8. **Müşterilerinizi ekleyin:** **Cari › + Yeni müşteri** (eski borcu varsa *Açılış bakiyesi*) ([Müşteriler](#musteriler)).
9. **Ekibinizi ekleyin ve izinlerini verin:** **Ekip › + Kişi ekle** ([Ekip ve izinler](#ekip)).
10. **İlk teklifinizi hazırlayın:** **Teklif › + Yeni Teklif** → kalemleri ekleyin → **Teklif Oluştur** →
    **Yazdır / PDF** ile müşteriye verin → müşteri onaylayınca **Kabul** → **Satış/İşlemeye Dönüştür**
    ([Teklif](#teklif)).
11. **İşi takip edin:** **Kuyruk** ekranında **Başlat** → **Tamamla** ([İş takibi](#is-takibi)).
12. **Parayı alın:** **Tahsilat** ekranında müşteriyi seçin, tutarı ve yöntemi girin ([Tahsilat](#tahsilat)).

**Günlük kısayollar**

| Tuş | Ne yapar |
| --- | --- |
| `Ctrl+K` ya da 🔍 | Hızlı arama: ekran adı ("teklif"), işlem ("yeni teklif", "tahsilat al", "gider gir"), müşteri ya da malzeme adı |
| `N` | Açık ekranda yeni kayıt (yeni teklif, yeni müşteri, yeni stok kalemi …) |
| `/` | Sayfadaki arama kutusuna gider |
| `Alt+1…9` | Menüdeki ekranlar sırayla |
| `Esc` | Açık pencereyi kapatır |
| `?` | Bütün kısayolların listesi |

---

<a id="roller"></a>
## 2. Kim ne yapar? Rol bazlı özet

Sistemde üç tür kişi vardır. İzinler **dükkân dükkân** ve **alan alan** verilir; her alanda **okuma** (görmek) ve
**yazma** (eklemek, değiştirmek, silmek) ayrı işaretlenir.

| Kim | Ne yapar |
| --- | --- |
| **Sistem sahibi** | Sistemi işletmelere kiralayan kişidir. İşletmeleri onaylar, askıya alır, kiralama süresini uzatır; hangi işletmede hangi özelliğin açık olacağına karar verir; yedekleri ve Telegram botunu yönetir. |
| **İşletme yöneticisi** | Kendi işletmesinin (dükkânının) her şeyini yönetir: ekip, izinler, katalog kipi, ayarlar, fiyatlar. Çalışana **yalnız kendisinde olan** izinleri verebilir; kendi üyeliğini değiştiremez. |
| **Çalışan** | Yöneticinin verdiği izinler kadar çalışır. |

### Yönetici için özet

- İlk kurulum: [İşletme bilgileri](#isletme-ayarlari), [Katalog](#katalog), [Fiyatlandırma](#fiyatlandirma),
  [Hizmetler](#hizmetler), [Ekip ve izinler](#ekip).
- Para tarafı: [Cari ve ekstre](#cari), [Giderler](#giderler), [Banka mutabakatı](#banka-mutabakati),
  [Raporlar](#raporlar).
- Her sabah: **Rapor** ekranında alacaklar ve günün tahsilatı; Telegram'a gelen **sabah özeti**
  ([Telegram](#telegram)).
- Haftalık: **Cari** ekranında *Yalnızca borçlular* + *Borca göre* sıralama; **Rapor › Yaşlandırma** ile eski
  borçlar.

### Çalışan (tezgâh) için özet

Ekip ekranındaki hazır **Tezgâh (çalışan)** izin kümesi: stok, satın alma, iş kuyruğu, teklif, satış, müşteri,
ödeme ve cari alanlarında okuma + yazma. Bununla çalışan:

- Teklif hazırlar, müşteriye verir, kabul edileni işe dönüştürür ([Teklif](#teklif)).
- Kuyruktaki işi başlatır ve tamamlar, kalan parçayı stoğa yazar ([İş takibi](#is-takibi)).
- Stok girer, satın almayı kaydeder ([Stok](#stok), [Satın alma](#satin-alma)).
- Tahsilat alır: nakitte parayı **kimin aldığı** seçilir ([Tahsilat](#tahsilat)).

Rapor, gider, banka, katalog ve dükkân ayarları bu kümede yoktur; yönetici gerekirse ayrıca verir.

---

<a id="baslarken"></a>
## 3. Başlarken: kayıt ve ilk kurulum

<a id="kayit"></a>
### 3.1 Kayıt ve giriş

1. Giriş sayfasındaki kayıt bağlantısından **İşletmenizi kaydedin** formunu açın.
2. **İşletme adı**, il/ilçe (listeden), isterseniz açık adres; **İş kolu** (yaptığınız işler, en çok 8: malzemeci,
   baskıcı, atölye, montaj …).
3. **Ad Soyad**, **Telefon**, **E-posta (giriş adı)**, **Parola (en az 8 karakter)**. İsterseniz web sitesi ve
   kısa tanıtım.
4. Onay kutusunu işaretleyip **Kaydı tamamla**.

Kayıttan sonra ne olacağını sistem sahibinin ayarı belirler: hesabınız hemen açılabilir ya da **"Onay bekliyor"**
olur; o durumda giriş yaptığınızda bekleme ekranı görünür, onaylanınca sisteme girersiniz. Yeni işletme **boş** bir
sistemle başlar: kendi deposu (Merkez), örnek malzeme türleri ve ayarlarla. Başka işletmenin hiçbir verisi size
gelmez, sizin veriniz de kimseye gitmez.

> **Kiralama süresi dolarsa** hesap **salt okunur** olur: kayıtlarınızı görürsünüz ama yeni kayıt giremezsiniz.
> Veri kaybolmaz; süre uzatılınca hemen yazabilirsiniz.

<a id="arayuz"></a>
### 3.2 Ekranı tanıyın

- **Menü** solda (telefonda altta dört ana ekran + **Menü**). Stok, Teklif, Kuyruk, Tahsilat ve Cari
  hep görünür; ötekiler gruptadır: *İş takibi*, *Stok işlemleri*, *Para*, *Fiyat ve katalog*, *İşletmeler ağı*,
  *Yönetim*. Bilgisayarda grubun adına basınca açılır/kapanır ve öyle hatırlanır; kapalı grubun yanındaki mavi sayı
  orada bekleyen iş olduğunu söyler.
- Başlığın yanındaki **i** düğmesi ekranın ne işe yaradığını söyler; **?** düğmesi bu rehberin ilgili bölümünü açar.
- Listelerin süzgeçleri **Filtreler** düğmesinin arkasındadır. Tarih süzgeçlerinde tek dokunuşla *Bugün, Dün,
  Bu hafta, Bu ay, Geçen ay, Son 30 gün, Bu yıl*.
- **Mini / Detaylı** düğmesi listeyi tek satırlık ya da ayrıntılı kartlar halinde gösterir.
- **Görünüm** (sol alttaki kullanıcı kartı): açık/koyu tema, yazı boyutu (A / A+ / A++).
- Birden çok dükkâna girebiliyorsanız menüdeki dükkân düğmeleriyle ya da başlıktaki renkli dükkân rozetiyle
  geçersiniz. **Her dükkânın deposu, müşterileri, teklifleri ve ödemeleri ayrıdır.**
- **Ekran kilidi:** *Ayarlar › Ekran kilidi* — işlem yapılmayınca bu cihazda ekranı PIN ile kilitler (dükkânda
  ortak bilgisayar için). Süre, bilgisayar uyurken ya da tarayıcı kapalıyken de işler; açık bütün sekmeler birlikte
  kilitlenir ve birlikte açılır. PIN unutulursa kilit ekranındaki **PIN'i unuttum** oturumu kapatır; parolanızla girip yeni
  PIN belirlersiniz.
- Arama kutuları yazım hatasını ve Türkçe harf farkını tolere eder: "bayaz akpolimr", "plexi" yazsanız da bulur.
- Üstte kırmızı **Bazı bilgiler yüklenemedi** şeridi varsa sunucu bir bilgiyi verememiştir: boş görünen liste "kayıt yok"
  demek değildir. **Yeniden dene**'ye basın.
- **Sayı yazarken** nokta binlik, virgül ondalıktır: `1.250` bin iki yüz elli, `12,5` on iki buçuktur. `12.5` de on iki buçuk
  sayılır. Kutudan çıkınca programın anladığı sayı görünür; kaydetmeden önce bir göz atın.

<a id="isletme-ayarlari"></a>

### 3.3 İşletme bilgileri ve dükkân ayarları

**Ayarlar › İşletme bilgileri:** *İşletme / Proje adı*, *Adres*, *Telefon*, *Vergi No (VKN)*. Bunlar teklif, satış
faturası, iş fişi, cari ekstre ve raporların başında görünür. Her dükkânın ayarları ayrıdır.

**İşletme Profili** (menüde *Yönetim* altında) diğer işletmelerin sizi bulabilmesi içindir: rehberde görünen ad,
il/ilçe, iletişim, iş kolu ve makineleriniz. Neyin görüneceğini siz belirlersiniz.

**Depo:** Kayıtta bir varsayılan depo (*Merkez*) açılır; stok girerken depo seçilmezse buraya girer. Uygulamada
yeni depo açma ekranı yoktur; birden çok deponuz gerekiyorsa sistem sahibine başvurun.

> **Önemli:** işletme adı, unvan, adres, telefon, vergi no ve logo değişiklikleri hemen uygulanmaz; sistem sahibinin onayına gider ([Onay akışı](#yeni-onay)).

<a id="katalog"></a>
### 3.4 Katalog: malzeme türleri ve ürün türleri

**Katalog** ekranı tek penceredir: solda **malzeme türleri** (Pleksi, Dekota, Alüminyum Kompozit, Folyo …), sağda
seçili türün **ürün türleri**.

- **Malzeme türü** ana gruptur. Solda satır içinde eklenir, adı değiştirilir, silinir; birine dokununca sağdaki
  liste o türe süzülür.
- **Ürün türü** stokta tuttuğunuz malzemenin tarifidir: tür + (ayrıntılı kipte) marka, renk, kalınlık, ebat, alt
  tür ve **ölçü birimi** (m² / metre / adet / kg). Stok kalemleri ürün türünden açılır ve özelliklerini ondan
  alır. **＋ Ürün türü** formu seçili türle hazır açılır.
- Aynı özellikte ikinci bir ürün türü açılamaz. Farklı yazılmış kopyaları (ör. "Akpolimer" / "Akpolimer A.Ş.")
  birleştirmek için önce adlarını aynı yapın, sonra **Ayarlar › Katalog sağlığı** ile birleştirin.
- Stok kalemi olan ya da açık bir teklifte stoğa eklenmeyi bekleyen ürün türü silinmez. Kullanmayacaksanız türü
  düzenleyip **pasif** yapın ya da başka bir türle birleştirin.
- Marka, renk, kalınlık ya da ebat düzeltilince ona bağlı ürün türlerinin adı da değişir; marka, renk ve kalınlık
  stok kalemlerinde de düzelir. Bir [fiyat çatısında](#fiyat-catilari) geçen kayıt, çatı düzenlenmeden silinmez.
- Arama sonucunda ürün türü yoksa sistem aradığınız sözcüklerden **dolu bir "yeni ürün türü" formu** açar
  (tür, marka, renk, kalınlık, ebat çıkarılır); kaydedince kaldığınız yerden (stok girişi ya da teklif) devam
  edersiniz.

**Katalog kipi (Basit / Ayrıntılı)** — Katalog ekranının en üstünde. İşletmenin kipidir; yalnız işletme yöneticisi
değiştirir.

| Kip | Ne görünür | Kime uygun |
| --- | --- | --- |
| **Basit** (öntanımlı) | Yalnız malzeme türü: "Alüminyum Kompozit". Marka, renk, kalınlık girilmez; teklifte, satışta, belgede ve stokta yalnız tür yazar. Ebat yalnız m² hesabı için sorulur. | Malzemeyi tür olarak takip eden atölye |
| **Ayrıntılı** | Ürün türleri marka, renk, kalınlık ve ebatla tutulur ve her yerde bu ayrıntılarla görünür. | Malzemeci, çok çeşit stoklayan dükkân |

Kip değişince **veri silinmez**: ayrıntılıya dönünce marka, renk, kalınlık olduğu gibi görünür.

> **Önemli:** malzeme türü ekleme, adını değiştirme ve silme iki kipte de sistem sahibinin onayına gider; katalogda olmayan tür onaylanmadan stokta ya da teklifte kullanılamaz. *Ayrıntılı* kipte ürün türleri de onaya gider ([Onay akışı](#yeni-onay)).

<a id="fiyatlandirma"></a>
### 3.5 Fiyatlandırma ayarları

**Ayarlar › Fiyatlandırma** tek menüdür:

- **Birim fiyatlar:** *Metre ücreti*, *m² ücreti*, *Saatlik ücret*, *Adet ücreti*. Teklifte bir **işleme
  kalemi**nin birimini seçtiğinizde buradaki ücret hazır gelir; o kalem için değiştirebilirsiniz.
- **Süreyle fiyatta: iş en az kaç dakikadan başlar** — daha kısa iş bu süreden faturalanır (teklifte de).
  Örnek: asgari 15 dk, saatlik 600 TL → 12 dakikalık iş 15 dk × 600 = **150 TL**.
- **Genel kâr yüzdesi (%)** — malzeme satışında önerilen fiyat = perakende fiyatı × (1 + kâr %). Örnek: perakende
  400 TL/m², kâr %25 → teklifte **500 TL/m²** önerilir.
- **Konsinye komisyon oranı (%)** — başkasının (müşterinin) malzemesini satarken işletmede kalan pay; teklif
  kaleminde başlangıç değeri olarak gelir ([Müşteri malı](#musteri-mali)).

<a id="fiyat-catilari"></a>
### 3.6 Fiyat çatıları (malzemeci fiyatları)

**Fiyat Çatıları** ekranı bir **grup** malzemeye (tüm pleksiler, 2,8 mm pleksiler, Akpolimer beyaz pleksi …)
malzemecilerin fiyatlarını girdiğiniz yerdir. **+ Yeni Fiyat Çatısı** ile: malzeme türü, isterseniz marka /
kalınlık / ebat / alt tür (ve *hariç* tutulacak marka, renk, ebat, kalınlıklar), **Fiyat birimi** (tabaka, m²,
metre, kg), **Malzemeci** satırları (fiyat TL ya da dövizle), isteğe bağlı kâr yüzdesi ve not ("Fiyatlar KDV
hariç" gibi).

Satırlardan biri **çatı fiyatı** seçilir (seçilmezse en ucuzu). Teklifte malzeme seçince satış fiyatı şu sırayla
önerilir:

1. **Kalemin kendi perakende fiyatı** (*Stok › kalem › Düzenle › Perakende fiyatı* ya da teklifte **💰 Fiyat ekle**).
2. Yoksa kaleme uyan **en özel fiyat çatısı** (bir kaleme birden çok çatı uyarsa en dar tanımlı olan geçerlidir).
   Dövizli fiyat son kurla TL'ye çevrilir; tabaka fiyatı standart tabaka alanına bölünerek m² fiyatına çevrilir.

Öneriye kâr yüzdesi eklenir: kalemin kendi kâr yüzdesi → çatınınki → *Ayarlar › Fiyatlandırma*'daki genel oran.

<a id="hizmetler"></a>
### 3.7 Hizmet listesi

**Hizmetler** ekranında malzemesiz işlerin fiyatları tutulur: folyo kaplama, montaj, harf büküm, harf yapıştırma,
nakliye …

1. **+ Grup** ile bir grup açın (ör. "Harf İşleri", "Kaplama ve montaj").
2. Grubun **+ Hizmet** düğmesiyle hizmeti ekleyin: ad, **Fiyat birimi** (metre / adet / m² / saat / kg başına),
   isteğe bağlı **Kademe ölçüsü** (ör. "Harf boyu (cm)").
3. **Kademeler:** her kademenin adı, alt ve üst sınırı, birimi ve fiyatı. Örnek *Harf büküm*: "10 cm altı" 40 TL,
   "10–30 cm" 60 TL, "30 ve üstü" 90 TL. Alt sınır dahildir, üst sınır hariçtir (tam 30 cm → "30 ve üstü").
   Kademe ölçüsü yoksa tek kademe (tek fiyat) yeter.
4. **Teklifte seçilebilir** işareti kalkarsa hizmet teklif listesinde görünmez (eski teklifler etkilenmez).

**Kombinasyon indirimleri** (aynı ekranın altında, **+ İndirim**): birlikte alınan hizmetlere indirim. Ad, en az iki
hizmet, **İndirim türü** (yüzde ya da sabit tutar). Teklifte paketteki hizmetlerin **hepsi** varsa indirim
kendiliğinden ayrı bir satır olarak eklenir; birden çok paket uyarsa en büyük indirim seçilir. İndirim yalnız
paketteki hizmetlerin tutarına uygulanır.
Kabul edilmiş teklifte onaylanan indirim kalır: paketi sonradan değiştirmeniz ya da kapatmanız onu bozmaz.

<a id="musteriler"></a>
### 3.8 Müşteriler

**Cari › + Yeni müşteri** (`N`): *Ad Soyad* (zorunlu), *Firma*, *Telefon*, *E-posta*, *Adres*, *Vergi No* ve
**Açılış bakiyesi (varsa mevcut borç)** — sisteme geçmeden önceki borcu buraya yazın.

Teklif formunda yeni müşteri açılmaz; müşteri önce burada eklenir, teklifte adıyla aranıp seçilir.

**Artık çalışmadığınız müşteri:** *Düzenle › Pasife al*. Seçim listelerinde görünmez ve müşteri limitinizde yer açılır; kayıtları
ve bakiyesi durur. Pasifleri *Filtreler › Durum* ile görür, aynı yerden yeniden açarsınız.

<!-- göster: network -->
**Aynı telefon başka işletmede kayıtlıysa** (müşteri ağı açıksa): ad, firma, e-posta, adres önerilir (değiştirip
farklı kaydedebilirsiniz); müşteri başka işletmeye borçluysa kırmızı uyarı çıkar — işletme adı ve borcun yaşı
görünür, **tutar asla görünmez** ([Müşteri ağı](#musteri-agi)).
<!-- /göster -->

<a id="ekip"></a>
### 3.9 Ekip ve izinler

**Ekip** ekranını sistem sahibi ve dükkân yöneticileri görür.

1. **+ Kişi ekle** (`N`): *Yeni hesap* (ad soyad, giriş e-postası, parola en az 10 karakter, harf ve rakam içerir,
   telefon) ya da *Var olan kullanıcı* (başka dükkânınızdaki biri ya da daha önce ekipten çıkardığınız kişi).
2. **İzinler** tablosunda her alan için **Okuma** ve **Yazma** ayrı işaretlenir. Hazır kümeler: *Hiçbiri*,
   *Hepsini görür*, *Tezgâh (çalışan)*, *Tam yetki*.
3. **🛡️ Yönetici** işareti kişiyi o dükkânın yöneticisi yapar.
4. **Telegram kullanıcı kimliği** yazılırsa Telegram botu bu kişiye yalnız üye olduğu dükkânları, izinleriyle
   gösterir ([Telegram](#telegram)).

İzin alanları: Stok ve depo · Katalog, tarifeler, makineler · Satın alma ve tedarikçiler · İş kuyruğu · Teklifler ·
Satışlar · Müşteriler · Ödemeler ve cari · Giderler · Banka ve mutabakat · Raporlar · Fiyat stratejileri ·
Dükkân ayarları.

> Okuma ve yazma ayrıdır: yalnız yazma izni olan kayıt ekler ama listeyi göremez. Depo, banka hesabı, makine gibi
> formlarda seçilen kısa listeler dükkânın her üyesine açıktır; tedarikçinin telefonu, bankanın IBAN'ı ve kâr oranı yetki ister.

<!-- göster: sahip -->
**Sistem sahibi** ekip ekranında **+ Yeni dükkân** ile şube açar ("Hazır bilgileri şu dükkândan al" ile ayarları
kopyalayabilir) ve **Platform** ekranında işletmeleri onaylar, askıya alır, kiralama süresini uzatır, özellikleri
(Corel, müşteri ağı, işletme rehberi, işletmeler arası satış) işletme işletme açıp kapatır.
<!-- /göster -->

> **Paket ve limitler:** çalışan, cihaz ve şube sayınız paketinize bağlıdır; kalan haklar bu ekranda görünür ([Paketler ve limitler](#yeni-paketler)).

<a id="kurulum-sihirbazi"></a>
### 3.10 Kurulum sihirbazı

Yeni bir işletmenin yöneticisi ilk girişte **İlk kurulum** sihirbazını görür: *İşletme bilgileri → Katalog kipi →
Depo ve ilk malzemeler (Excel ile aktarma ya da tek tek) → Ekip → Bitti*. Her adım **atlanabilir**; ilerlemeniz
sunucuda saklanır, başka cihazdan da kaldığınız yerden devam edersiniz. **Şimdilik kapat** derseniz kendiliğinden
bir daha açılmaz; **Ayarlar › Kurulum sihirbazı › Sihirbazı aç** ile istediğiniz zaman yeniden açarsınız.
Zaten stoğu ya da müşterisi olan işletmelerde sihirbaz kendiliğinden gösterilmez.

<a id="fiyat-stratejileri"></a>
### 3.11 Fiyat stratejileri (kendi fiyat hesabınız)

**Fiyat Stratejileri** ekranında (Yönetim) işleme işlerinizin fiyatını hesaplayan kendi kuralınızı kurarsınız. Her
stratejiye sistem değişmeyen bir **kimlik numarası** (FS-XXXXXXXX) verir.

1. **+ Yeni strateji** ile ad ve isterseniz açıklama yazın; **Müşteri geçmişi** kaç günlük iş ve ciroya bakılacağıdır.
2. **Sabitler:** saat ücreti, açılış ücreti, katsayılar. Formülde adıyla geçer; sonradan yalnız değerini değiştirirsiniz.
3. **Teklifte sorulacak girdiler:** sistemin bilmediği, o işe özel bilgiler (sayı, seçenek listesi ya da evet/hayır). Birim,
   varsayılan değer ve zorunlu olup olmadığı seçilir. Zorunlu olmayanın varsayılanı olmalıdır.
4. **Hesap adımları:** sırayla hesaplanır, her adım öncekileri adıyla kullanır, **son adım kalemin toplam fiyatıdır**.
5. **Örnek değerlerle dene:** yazdıkça her adımın sonucu görünür. Hatalı formül hangi satırda olduğu yazılarak uyarır ve
   kaydedilmez.

**Sistemden gelenler:** m² (adet dahil toplam), en, boy (mm), adet, kalınlık (mm), malzeme (türün adı), metre (kesim metresi),
dakika (makine süresi), iş sayısı ve ciro. İş sayısı ve ciro, müşterinin son X günde **tamamlanmış** işleme işlerinden gelir.
Metre, kalem metreyle; dakika, kalem süreyle ücretlenince kendiliğinden dolar, yoksa teklifte elle sorulur. Bulunamayan değer
0 sayılmaz.

**Formül yazımı:** ondalık virgülle, işlev içindeki ayırıcı noktalı virgülle yazılır.

| Yazılışı | Ne yapar |
|---|---|
| `+ − × ÷ ( )` | dört işlem ve parantez (`*` ve `/` da olur) |
| `Yük^3`, `Yük³` | üs |
| `karekök(x)`, `küpkök(x)`, `kök(x; n)` | kök |
| `ln(x)` | doğal logaritma |
| `enküçük(a; b)`, `enbüyük(a; b)` | en küçük, en büyük |
| `eğer(Yük > 30; a; b)` | koşul doğruysa a, değilse b (`ve`, `veya`, `değil(…)` de kullanılır) |
| `eğer(malzeme = "Pleksi"; a; b)` | yazı ya da seçenek karşılaştırma |
| `yuvarla(x; 2)` | yuvarlama (basamak sayısı) |
| `yukarıyuvarla(x; 10)` | 10'un katına yukarı yuvarlama |

**Teklifte:** işleme kaleminde **🧮 Fiyat stratejisi** listesinden seçin, sorulanları doldurup **Fiyatı hesapla** deyin; fiyat
kaleme yazılır, **Hesabın dökümü** adımları gösterir. Birim ücreti yine elle değiştirebilirsiniz, "elle değiştirildi" yazar.
Hesaptan sonra ölçü ya da müşteri değişirse yeniden hesaplamanız istenir. Teklif kartındaki **🧮 FS-…** rozeti hesabı açar.
Müşterinin gördüğü teklifte yalnız kimlik numarası yazar. Teklif, hesabın o anki hâlini saklar: strateji sonradan değişse ya da
silinse de eski teklifin fiyatı değişmez. Teklif şablonu fiyatı taşır, stratejiyi taşımaz.

**Paylaşma:** strateji yalnız sizin işletmenizde görünür. **Başka işletmelerle paylaş** işaretlenince kimlik numarasını ya da
bağlantıyı bilen işletme **Paylaşılanı al** ile kendi kopyasını oluşturur (kendi hakkından bir yer kullanır). Karşı taraf
formülleri ve sabitleri görür; müşteri, ciro ve teklif bilgisi gitmez. Kopya sizin stratejinizi etkilemez. İşareti
kaldırınca yeni kopya alınamaz, alınmış kopyalar kalır. Numara tekliflerinizde de yazdığından paylaşımı işiniz bitince kapatın.

**Kim yapar:** oluşturma, düzenleme ve paylaşma yöneticide ya da *Fiyat stratejileri* **Yazma** izni verilen kişide;
uygulama, teklif yazabilen herkestedir. Kaç strateji tutabileceğiniz [paketinize](#yeni-paketler) bağlıdır (öntanımlı 1).

---

<a id="doviz"></a>
### 3.12 Döviz (birden çok para birimi)

**Ayarlar › Döviz** bölümünde:

- **Ana para birimi:** yeni teklif bu birimle açılır, raporlar bu birimde gelir. Değiştirmek eski hiçbir kaydı çevirmez:
  ₺ ile girilen ₺, dolarla girilen dolar kalır.
- **Kullandığınız birimler:** ₺, $, €, £. Tek birim açıksa formlarda birim seçimi görünmez.
- **Kurlar:** her gün kendiliğinden güncellenir. Kendi kurunuzu yazarsanız siz **Otomatiğe dön** diyene kadar o geçerlidir;
  geçmiş kayıtların kurunu değiştirmez.
- **Müşteri belgelerinde karşılığını yaz:** dövizli teklif, ekstre ve bağlantıda tutarın altına bilgi için karşılığı ve kuru
  yazılır ("≈ ₺4.200,00 (1 $ = ₺42,00)"). İstemezseniz kapatın.

**₺ / $ / € düğmesi** (bilgisayarda sol altta, telefonda üstte): tutarların yanında hangi birimde karşılık görmek istediğinizi
seçer; raporların tamamı o birime geçer. Yalnız o cihazı etkiler, kayıtlar değişmez.

**Cari:** her müşterinin her birimde ayrı bakiyesi vardır: "₺5.000,00 + $1.000,00", altında güncel kurla toplamı. Ekstrede
bütün hareketler tek listede, her satır kendi biriminde ve o birimin bakiyesiyle yazılır.

**Tahsilat:** form ₺ ile açılır, birim değiştirilebilir. Borç başka birimdeyse **Hangi borçtan düşecek** kutusu çıkar: önce aynı
birimdeki borç kapanır, kalan para o günün kuruyla diğerinden düşer. Kuru ve paylaşımı kaydetmeden önce değiştirebilirsiniz;
kayıtta verilen para, düşen borç ve kur birlikte durur.

**Örnek:** müşteri ₺5.000 ve $1.000 borçlu, kur 42. ₺30.000 verirse ₺5.000 borç kapanır, kalan ₺25.000 ile $595,24 düşer;
geriye $404,76 kalır.

Çek/senet, hizmet listesi, birim ücretler ve tekrarlayan işler ₺ ile tutulur; dövizli teklifte güncel kurla çevrilerek önerilir.

<a id="stok"></a>
## 4. Stok

**Stok** ekranı tabakaları, kesilmiş parçaları, ruloları, adetli malzemeleri ve **müşteriye ait (konsinye)**
malzemeleri bir arada gösterir.

<a id="stok-girisi"></a>
### 4.1 Stok girişi (tabaka, rulo, adet)

**Stok › + Yeni stok kalemi** (`N`):

1. **Ürün türü** seçin (yazarak arayın; yoksa aramadan yeni ürün türü açılır). Türden gelen özellikler (ölçü
   birimi, standart ebat …) okunur olarak görünür.
2. Ölçü birimine göre:
   - **Tabaka (m²):** **Kalan ebat (en × boy, mm)** — tam tabakada standart ebat; yanında m² karşılığı yazar.
     Ebat standart tabakadan büyük olamaz.
   - **Rulo / şerit (metre):** **Rulo/şerit ölçüsü** — yükseklik (mm) ve uzunluk (metre); uzunluk stok miktarıdır.
   - **Adetli malzeme:** **Adet** — stoktaki miktar; hepsi tek kalemde durur.
3. **Eklenme tarihi**, varsa **İşlenme tarihi**.
4. **Sahiplik:** *İşletmeye ait (işletme stoğu)* ya da *Müşteriye ait (konsinye)* — müşteri malıysa
   **Sahip müşteri** aranıp seçilir.
5. **Depo** (boş: Merkez).
6. **Kaç ayrı plaka oluşturulsun?** — tabakada **her kayıt tek bir tabakadır**: 12 tabaka aldıysanız 12 yazın,
   12 ayrı kayıt açılır (her biri kesildikçe kendi ebadıyla azalır). Listede aynı olanlar **×12** olarak tek kartta
   görünür.
7. İsterseniz **Perakende (liste) fiyatı** (m² / metre / adet başına; TL ya da döviz) ve **Bu malzemeye özel kâr
   yüzdesi**.
8. **Kaydet** — ya da birden çok farklı malzeme giriyorsanız her biri için **➕ Listeye ekle**, sonra
   **✅ Hepsini kaydet** (kalemlerden biri hata verirse hiçbiri kaydedilmez). Listede kaydetmeden önce ne gireceğinizi görürsünüz.

> **Malzemeciden aldığınız malı** **Satın Alma** ekranından girerseniz stok aynı anda artar, alış fiyatı ve
> tedarikçi kaydı da tutulur; teklifte kâr hesabı bu alış kaydından yapılır ([Satın alma](#satin-alma)).
> Satın almada malzeme stok listesinden seçilir; stokta hiç olmayan bir malzemeyi ilk kez bir kez **Stok** ekranından
> açın.

<a id="musteri-mali"></a>
### 4.2 Müşteri malı (konsinye)

Müşterinin getirdiği ya da sizde emanet duran malzeme **Sahiplik: Müşteriye ait (konsinye)** ile girilir.

- Bu malzeme teklifte **"Müşterinin malzemeleri"** listesinde, o müşteriye iş yaparken en üstte çıkar.
- **İşlenirse** (kesim, baskı): yalnız işçilik ücreti alınır, malzeme parası yazılmaz.
- **Başka birine satılırsa:** satış tutarı alıcının borcuna yazılır; **tutar eksi işletme komisyonu** malzemenin
  sahibinin hesabına **alacak** olarak yazılır. Komisyon işletmenin gelirdir, sahibe görünmez. Örnek: 1.000 TL
  satış, %10 komisyon → alıcı 1.000 TL borçlanır, sahibe 900 TL alacak yazılır.
- Bir teklifte yalnız **tek bir malzeme sahibi** olabilir; farklı sahiplerin malları ayrı tekliflerde satılır.
- Sahibine ödeme yapmak için **Tahsilat** ekranında **İşlem yönü**nü ödeme (para verme) seçin ([Tahsilat](#tahsilat)).
- Malzemeyi sonradan işletmeye devralırsanız stokta toplu seçimle **Sahiplik aktar** kullanılır.
- **Müşterinin malından ne kaldı?** **Cari**'de müşterinin satırındaki **📦 Malzemesi** düğmesine dokunun (stok izni
  gerekir). Üstte elinizde kalan mallar, altta hareketleri durur: ne zaman ne geldi, hangi işte ne kadar düştü,
  sonra ne kaldı. Bir mala dokununca yalnız onun hareketleri kalır. Tabakada düşen kısım "boydan 1525 mm" gibi yazar.
  İptal edilen ya da silinen iş görünmez. Tutar yazmaz.
  - **📄 Dökümü ver:** listeyi kâğıda basılacak PDF olarak açar; indirin, yazdırın ya da telefonda **📤 Paylaş** ile
    WhatsApp'tan dosya olarak gönderin. Malı başka müşteriye sattıysanız belgede yalnız "Satıldı" yazar, alıcının adı çıkmaz.
  - **WhatsApp:** kalan malı mesaj olarak yazar, siz gönderirsiniz. Müşteride telefon yazılıysa görünür.
  - **Müşteri kendi panelinde malzemesini görsün:** müşteri hesabına bağlı carilerde listenin altında çıkar, kapalı
    gelir. Açarsanız müşteri aynı listeyi kendi panelinde görür ([Müşteri hesabı](#yeni-musteri-kaydi)).

<a id="kalan-parca"></a>
### 4.3 Kalan parça (fire) ve tabaka kesimi

Sistem tabakayı **giyotin kesim** gibi düşünür: tabakadan bir parça kesilince tabakanın **eni ya da boyu** kısalır.

- Kesilen parça tabakanın bir kenarını tam kaplıyorsa diğer kenar kısalır. Örnek: 1500×3050 tabakadan 1500×1000
  kesilirse kalan **1500×2050**.
- İki kenarı da kaplamıyorsa sistem **kalan alanı daha büyük bırakan** kenarı kısaltır. Örnek: 1500×3050
  tabakadan 1000×2000 kesilirse kalan **1500×1050** olur (yanda kalan 500×2000'lik şerit ayrıca stokta görünmez).
- İşin yanından artan kullanılabilir parçayı stoğa almak için:
  - İş **Kuyruk**ta tamamlanırken **Tamamlama seçenekleri › ✂ Kalan parçayı stoğa ekle**: en ve boy yazın;
    aynı türden **kesik (parça) tabaka** olarak stoğa girer, sahipliği korunur ([İş takibi](#is-takibi)).
  - Ya da **Stok › + Yeni stok kalemi** ile kalan ebadını yazarak.
- Kesilmiş tabakalar listede ve teklif seçicisinde **✂ parça** rozetiyle, kalan ebatları vurgulu görünür.

<a id="stok-listesi"></a>
### 4.4 Stok listesi, arama ve süzgeçler

- **Arama:** "beyaz 2,8 akpolimer", "kompozit 3" — sözcük sırası, büyük/küçük harf, Türkçe harf ve küçük yazım
  hataları fark etmez.
- **Süzgeçler:** *Tür*, *Marka*, *Renk*, *Sahip* (Tüm sahipler / İşletme / bir müşteri). Tür seçince marka,
  kalınlık, ebat, renk **çipleri** çıkar. (Basit kipte marka/renk süzgeci yoktur.)
- **İstif:** birebir aynı parçalar tek kartta **×N** görünür; karta dokunmak parçaları tek tek açar.
- Miktar rozeti: **kırmızı** bitti, **sarı** az kaldı (düşük stok uyarı seviyesinde ya da altında), **yeşil** yeterli.
  Tabakada uyarı seviyesi aynı maldan duran **bütün** tabakalara alanıyla bakar (yarısı kalan tabaka 0,5 sayılır); birinde değiştirince ötekilere de
  geçer. Azalan tabakalar **Satın Alma › Azalan stok** bölümünde görünür.
- Kalemin kartında: **Düzenle** (ebat, tarih, perakende fiyatı …), son alış ve fiyat çatısı bilgisi, tedarikçi
  fiyatları (yalnız piyasa karşılaştırması içindir), **Stoktan çıkar**.
- **Toplu işlem:** kartlardaki onay kutularıyla seçin (*Bu sayfayı seç*, *Süzgece uyan N kaydın tümünü seç*, en çok
  500). Alttaki çubuktan: **Fiyat** (% artır/azalt, sabit fiyat, kendi fiyatını kaldır — uygulamadan önce örnekli
  özet gösterilir), **Tarih / uyarı seviyesi** (eklenme, işlenme, düşük stok uyarısı; **Uyarıyı kaldır** ile kapatılır), **Sahiplik aktar**,
  **Stoktan çıkar**.
- **QR etiket:** kalemleri seçip **🏷️ QR etiket** ile yazdırın. Etiketi telefonun kamerasıyla ya da **📷 QR okut** ile
  okutunca liste yalnız o kalemi gösterir. Kuyruktaki iş föyünün QR'ı da aynı yolla işi açar (**Başladım / Bitti**).
  Telefonda oturum açık değilse girişten sonra aynı sayfaya dönersiniz.

<a id="stok-hareketleri"></a>
### 4.5 Stok hareketleri, sayım ve toplu içe aktarma

**Stok › 🔢 Sayım ve aktarma** ekranında üç sekme vardır.

- **Hareketler:** stoğu değiştiren her işlem (alış, satış, işleme, işletmeler arası giriş/çıkış, sahiplik devri,
  düzeltme, sayım farkı, iade, tükenme) tek defterde kayıtlıdır; kim, ne zaman, ne kadar ve hangi belgeden
  geldiği görünür. Türe, depoya ve tarihe göre süzer, **CSV indir** ile dışa aktarırsınız. Bir kalemin geçmişi
  için stok listesinde kartın **📒** düğmesine dokunun. Defter yalnız eklenir; silinmez ya da değiştirilmez.
- **Sayım:** *Yeni sayım* ile tüm stoğu ya da bir depo/kategoriyi seçin. Raf başında (telefonda da) sayılan miktarı
  yazıp **Girişleri kaydet**'e basın. Sayım girmek **stoğu değiştirmez**; fark yalnız **işletme yöneticisi**
  *Onayla ve stoğa işle* deyince "sayım farkı" hareketi olarak yazılır. İptal edilen ya da onaylanmayan sayım
  stoğa dokunmaz. Onay ve iptal Hareket Geçmişi'nde (denetim kaydı) görünür. Tabakada her satır tek tabakadır:
  **1** (var) ya da **0** (yok) yazılır; onaylanınca 0 yazılan tabaka stoktan kalkar. Fazla tabaka stoka yeni eklenir.
- Siz bakarken sayıma yeni giriş yapıldıysa **onay**, malzemeye yeni mal eklendiyse **stoktan çıkarma** durur;
  güncel hâli görüp yeniden onaylarsınız.
- **İçe aktar:** Excel (.xlsx) ya da CSV ile **malzeme/stok**, **müşteri (cari)** ve **tedarikçi** toplu eklenir.
  Önce **şablonu indirin**, doldurun, dosyayı seçin; satır satır önizleme (yeni / güncellenecek / atlanacak / hata)
  görürsünüz. **Hata varsa hiçbir kayıt yazılmaz**; düzeltip yeniden seçin. *Kayıt zaten varsa:* **Atla** ya da
  **Güncelle** (yalnız dosyada dolu alanlar). Yinelenen kontrolü: müşteri/tedarikçide vergi no, telefon (ikisi de
  yoksa ad); malzemede stok kodu. Stok kodunu sistem verir: yeni kalemde bu sütunu boş bırakın. Katalogda olmayan malzeme
  türü aktarılamaz; önce katalogdan ekleyin. En çok 2000 satır ve 5 MB; formüller ve makrolar yok sayılır.

<a id="stok-gecmisi"></a>
### 4.6 Stok geçmişi: ne girdi, ne kestim?

Menüde **🕘 Stok geçmişi** (Stok ekranında da düğmesi var). Satırlar gün gün dizilir; **Hepsi / Girenler / Kesilenler /
Satılanlar** düğmeleri, tarih ve arama (malzeme, müşteri, teklif no) ile daraltırsınız.

- **Kesilenler:** malzeme, kesilen ölçü ve adet, müşteri, teklif no. **Girenler:** miktar, varsa tedarikçi, giren kişi.
- Satıra dokununca ilgili teklif, iş föyü ya da o günün alımı açılır. İptal edilen iş ve satış listede görünmez.
- **Girişi sil** (yalnız işletme yöneticisi): önce ne kadarının silineceğini gösterir; onaylayınca yalnız **kullanılmamış**
  mal stoktan çıkar. Mal alımla girdiyse alım ve tedarikçi borcu da düzelir. Satır üstü çizili kalır, kimin ne zaman
  sildiği yazar. İşletmeler arası gelen mal buradan silinmez.
- Kesim ve satış buradan silinmez; işin ya da satışın kendisinden iptal edilir.

---

<a id="teklif"></a>
## 5. İş teklifi: hazırlamaktan tahsilata

Teklif, sistemdeki işin **başlangıç noktasıdır**. Bir teklifte malzeme satışı, işleme (kesim, baskı …) ve hizmet
(kaplama, montaj …) kalemleri birlikte durur. Teklif kaydedildiğinde **stok ve cari değişmez**; ancak kabul edilip
**işe/satışa dönüştürülünce** satış ve iş kayıtları açılır.

<a id="teklif-akisi"></a>
### 5.1 Akış bir bakışta

| Adım | Ekran / düğme | Ne olur |
| --- | --- | --- |
| 1. Hazırla | **Teklif › + Yeni Teklif** → kalemler → **Teklif Oluştur** | Teklif **Taslak** olur, `TKF-2026-0001` gibi numara alır. Stok ve cari değişmez. |
| 2. Gönder | Teklif kartı › **Yazdır / PDF** (ya da **CSV**) | Belge yeni sekmede açılır; yazdırır ya da PDF olarak kaydedip WhatsApp/e-posta ile gönderirsiniz. |
| 3. Düzelt | **Düzenle** → **Teklifi Güncelle** | Taslak, gönderilmiş ya da reddedilmiş teklif tümüyle değiştirilebilir (numara aynı kalır). |
| 4. Karar | **Kabul** ya da **Reddet** | Kabulde, teklifte "yeni malzeme" olarak tanımlanan mallar stoğa girer. |
| 5. İşe çevir | **Satış/İşlemeye Dönüştür** | Satış kalemleri satış olur: **stok düşer, müşteriye borç yazılır**. İşleme ve hizmet kalemleri **Kuyruğa** iş olarak düşer. |
| 6. Kapora / tahsilat | **Tahsilat** ekranı | Alınan para müşterinin hesabından düşer (dönüştürmeden önce de alınabilir). |
| 7. İş takibi | **Kuyruk › Başlat › Tamamla** | İşleme işinde stok düşer; işleme ve hizmet işinin ücreti müşteriye borç yazılır. Kalan parça stoğa alınabilir. |
| 8. Teslim ve ekstre | **Kuyruk** (fişler), **Cari › Ekstre** | Satış faturası / iş fişi yazdırılır; müşteri hesabını ekstrede ya da portal bağlantısıyla görür. |

Teklif durumları ve renkleri: **Taslak** (gri), **Gönderildi** (mavi), **Kabul edildi** (yeşil), **Reddedildi**
(kırmızı), **Süresi doldu** (sarı), **Dönüştürüldü** (mor). Teklif listesinde karara bağlanmamış (taslak) teklifler
en üsttedir.

<a id="ornek-senaryo"></a>
### 5.2 Baştan sona örnek: dükkân tabelası

**İş:** "Örnek Kafe" dükkân tabelası istiyor: **3 mm alüminyum kompozit, 1×2 m (1000×2000 mm), üzerine folyo kaplama,
yerinde montaj.** Kafe 1.000 TL kapora verecek, kalanı montajdan sonra ödeyecek.

**Hazırlık (bir kez yapılır):**

| Nerede | Ne girildi |
| --- | --- |
| Ayarlar › Fiyatlandırma | Genel kâr yüzdesi **%25** |
| Stok | Alüminyum Kompozit 3 mm, **1500×3050** tam tabaka, işletme stoğu, perakende fiyatı **400 TL/m²** |
| Hizmetler | Grup "Kaplama ve montaj": **Folyo kaplama** (m² başına, 150 TL), **Montaj** (adet başına, 750 TL) |
| Hizmetler › Kombinasyon indirimi | "Kaplama + montaj": iki hizmet birlikte alınırsa **%10** |
| Cari | Müşteri **Örnek Kafe** |

**Adım 1 — Teklifi hazırlayın.** **Teklif › + Yeni Teklif**.

1. **Alıcı müşteri (ara):** "örnek" yazıp **Örnek Kafe**'yi seçin.
2. **+ Satış kalemi** → **Malzeme / plaka**: "kompozit 3" yazın, 1500×3050 tabakayı seçin. Satış fiyatı
   kendiliğinden gelir: perakende 400 × (1 + %25) = **500 TL/m²** (altında "Perakende 400 TRY + %25 kâr → önerilen
   500,00 ₺" yazar).
3. **Satılacak ebat (en × boy, mm):** **En 1000**, **Boy 2000**. Satır: *2 m² × 500,00 ₺* → **Satır tutarı 1.000,00 ₺**.
   - "Bu malzemeyi işleme (kesim/üretim) kalemi olarak da ekleyelim mi?" sorusuna bu örnekte **Hayır** deyin
     (neden: [Aynı tabaka hem satış hem işlemede](#ayni-tabaka)).
4. **+ Hizmet kalemi** → **Hizmet:** *Folyo kaplama* → **Miktar (m²): 2**, birim fiyat 150 → **300,00 ₺**.
5. **+ Hizmet kalemi** → **Hizmet:** *Montaj* → **Miktar (adet): 1**, birim fiyat 750 → **750,00 ₺**.
6. Kalemlerin altında kendiliğinden yeşil bir satır çıkar: *Kombinasyon indirimi — Kaplama + montaj (%10)*
   **−105,00 ₺** (300 + 750 = 1.050'nin %10'u). İstemezseniz **Kaldır**.
7. **Teklif notu:** "Teslim 5 iş günü. Fiyatlar KDV dahildir. Teklif 7 gün geçerlidir."
8. Altta: **Genel Toplam (tahmini) · 3 kalem: 1.945,00 ₺** → **Teklif Oluştur**.

| Kalem | Hesap | Tutar |
| --- | --- | --- |
| Satış: Alüminyum Kompozit | 1,0 m × 2,0 m = 2 m² × 500 ₺ | 1.000,00 ₺ |
| Hizmet: Folyo kaplama | 2 m² × 150 ₺ | 300,00 ₺ |
| Hizmet: Montaj | 1 adet × 750 ₺ | 750,00 ₺ |
| Ara toplam | | 2.050,00 ₺ |
| Kombinasyon indirimi (%10) | (300 + 750) × %10 | −105,00 ₺ |
| **Genel toplam** | | **1.945,00 ₺** |

**Adım 2 — Müşteriye gönderin.** Teklif kartında **Yazdır / PDF** → açılan sayfada **Yazdır / PDF** (ya da
`Ctrl+P`) → *PDF olarak kaydet*. Dosyayı WhatsApp ya da e-postayla gönderin.

**Adım 3 — Müşteri pazarlık etti, düzeltin.** Kartta **Düzenle** → montajı 800 TL yapın → **Teklifi Güncelle**.
Teklif numarası aynı kalır, toplam ve indirim yeniden hesaplanır (montaj 800 ile: ara toplam 2.100, indirim 110,
toplam 1.990). Örnekte 750'ye geri dönüldüğünü varsayıyoruz.

**Adım 4 — Kapora.** **Tahsilat** ekranı → *Örnek Kafe* → **Tutar 1.000**, yöntem (nakitte parayı alan çalışan,
havalede banka hesabı, kartta POS adı) → **Ödemeyi Kaydet**. Müşterinin bakiyesi **−1.000** olur: eksi bakiye
müşterinin size **alacağı** (avans) vardır demektir.

**Adım 5 — Onay ve işe çevirme.** Teklif kartında **Kabul** → **Satış/İşlemeye Dönüştür**. Ekranda:
*"Dönüştürüldü: satış oluşturuldu · 2 işleme kuyruğa eklendi."* ve **Kuyruğa git →** bağlantısı.

- Kompozit satışı: tabaka **1500×3050 → 1500×1050** olur (boydan 2000 mm düştü). Müşteriye **1.000 TL borç** yazılır;
  kapora sayesinde bakiye **0**.
- Folyo kaplama ve montaj **Kuyruğa** iş olarak düştü; henüz borç yazılmadı.

**Adım 6 — İşi yapın.** **Kuyruk**ta folyo kaplama işinde **Başlat**, bitince **Tamamla**; montaj için de aynısı.
Her tamamlanan hizmet işi müşteriye borç yazılır. İndirim bu iki işe tutarlarıyla orantılı paylaştırılır:

| İş | Tutar | İndirim payı | Borca yazılan |
| --- | --- | --- | --- |
| Folyo kaplama | 300 | −30 | 270,00 ₺ |
| Montaj | 750 | −75 | 675,00 ₺ |

**Adım 7 — Kalan tahsilat ve ekstre.** İşler bitince bakiye **945 TL**. Montajda kalan parayı **Tahsilat**'tan
girin (tamamını kapatmak için tutarı 945 yazın). **Cari › Örnek Kafe › Ekstre**'de hareketler:

| Hareket | Borç | Alacak | Bakiye |
| --- | --- | --- | --- |
| Tahsilat (kapora) | | 1.000,00 | −1.000,00 |
| Satış (Teklif TKF-…: …): Alüminyum Kompozit 2 m² × 500 TRY/m² | 1.000,00 | | 0,00 |
| Hizmet: Folyo kaplama 2 m² — … indirim payı −30,00 | 270,00 | | 270,00 |
| Hizmet: Montaj 1 adet — … indirim payı −75,00 | 675,00 | | 945,00 |
| Tahsilat | | 945,00 | 0,00 |

Ekstreyi **📄 PDF** ile müşteriye verebilir ya da **🔗 Portal** bağlantısını gönderebilirsiniz ([Portal](#portal)).

> Bu rakamlar uygulamada denenerek doğrulanmıştır. Kendi fiyatlarınızla aynı adımları izleyin.

<a id="teklif-musteri"></a>
### 5.3 Müşteri seçme ve teklif tarihi

- **Alıcı müşteri (ara):** ad, firma ya da telefonla arayın; ↑/↓ ve Enter ile seçin. Müşteri kayıtlı değilse önce
  **Cari › + Yeni müşteri** ile ekleyin ([Müşteriler](#musteriler)).
- **Teklif tarihi:** öntanımlı bugündür. *Dün, 1 hafta önce, 1 ay önce* düğmeleri ya da takvimle geçmiş bir tarih
  seçilirse teklif **geriye dönük kayıt** olur ([Geriye dönük kayıt](#geriye-donuk)).
- **📅 Söz verilen gün:** işi müşteriye ne gün teslim edeceğinizi seçin; boş da bırakabilirsiniz. Teklif işe
  dönünce bütün işlerine geçer, kuyrukta iş iş değiştirebilirsiniz. Müşteri bu günü teklif belgesinde, bağlantıda
  ve panelinde görmez. Teklifin makinesinin günlük saati yazılıysa ve teklifte işleme ya da hizmet kalemi varsa altında
  **💡 Önerilen: perşembe** çıkar: kuyruktaki işlerin ardından bu işin biteceği güne bir gün pay eklenmiştir.
  Dokununca yazılır; kendi gününüzü de seçebilirsiniz.
- Müşteri seçilince formda **📦 Stoktan işleme ekle — parça + tam** kutusu çıkar: müşterinin malzemeleri ya da
  işletme stoğu listelenir, işaretleyip **Seçilenleri işleme kalemi ekle** (ya da **⚡ Tümünü işleme ekle**)
  dersiniz. Müşterinin getirdiği malları tek seferde işleme kalemi yapmak için idealdir.

<a id="teklif-kalem-turleri"></a>
### 5.4 Kalem türleri

Formun altındaki düğmelerle kalem eklenir. Sistemde üç kalem türü vardır: **Satış**, **İşleme**, **Hizmet**.
Diğer seçenekler bunların çeşitleridir.

| Düğme | Ne için | Stok | Müşteriye borç |
| --- | --- | --- | --- |
| **+ Satış kalemi** (stoktan) | Stoktaki malzemeyi satmak (tabaka parçası, rulo metresi, adet) | Dönüştürünce düşer | Dönüştürünce |
| **+ Satış kalemi › Stoksuz (serbest) kalem** | Stokta tutmadığınız malzemeyi satmak (ör. dışarıdan getirttiğiniz) | Hiç değişmez | Dönüştürünce |
| **+ Satış kalemi › Müşterinin malı, stokta kayıtlı değil** | Başka müşterinin dükkânda duran ama stoğa yazılmamış malını satmak | Hiç değişmez | Dönüştürünce; sahibinin payı da onun carisine |
| **+ İşleme kalemi** | Kesim, baskı, freze … bir malzeme üzerinde yapılan iş | İş tamamlanınca düşer | İş tamamlanınca |
| **+ Yeni malzemeli işleme** / **➕ Stokta yok mu? Yeni malzeme ekle** | Stokta olmayan ya da müşterinin yeni getireceği malzeme üzerinde iş | Malzeme **teklif kabul edilince** stoğa girer, iş tamamlanınca düşer | İş tamamlanınca |
| **+ Hizmet kalemi** | Hizmet listesindeki malzemesiz iş: kaplama, montaj, harf büküm | Yok | İş tamamlanınca |

**Kalemlerin görünümü:** kalemler önce türe (Satış, İşleme, Hizmet), sonra aynı malzemeye göre toplanır; her
başlıkta kalem sayısı ve ara toplam yazar. Her kalem tek satırdır: ölçü, adet, hesap ve tutar. Satıra dokununca
alanları açılır; yeni eklenen kalem açık gelir. Eksik ya da kontrol isteyen kalem kapalıyken de uyarısını
gösterir (*malzeme seçin*, *birim fiyat yok*, *asgari 30 dk* …).

- Açık kalemin altındaki küçük düğmeler: **Not ekle**, **Tarih**, **Fiyat: m² ile**, **Fire**, **Alış ve kâr**,
  **Asgari**, **Malzeme kaynağı**, **Fiyatı sabitle**, **Kopyala**, **Sil**. Telefonda çoğu **Diğer ayarlar** içindedir.
- **Tümünü aç / kapat** bütün satırlara uygulanır. Tür başlığına dokununca o bölüm kapanır.
- ⠿ tutamağından sürükleyince kalem kendi malzemesinin içinde yer değiştirir. **Gruplama: kapalı** yapınca
  kalemler teklifteki sırasıyla durur ve serbestçe sürüklenir. Gruplama yalnız ekran içindir: müşterinin gördüğü
  teklif ve PDF değişmez.
- Teklif listesindeki kartta **Kalemleri göster** aynı düzeni açar.

Ayrıntılar:

- **Satış kalemi (stoktan):** **Malzeme kaynağı** — *Tümü*, *İşletme stoğu* ya da *Müşteri malzemesi (aratın)*.
  Sonra **Malzeme / plaka** seçilir; seçili malzeme kart olarak görünür, değiştirmek için karta dokunun. Seçici
  türe göre gruplu listeler; her satırda kalan ebat, sahibi ve fiyatı yazar. Başka bir kaleme eklenmiş tabaka
  farklı renkte görünür; kuyrukta bekleyen bir tabaka seçilirse sarı uyarı çıkar (engellemez).
- **Müşterinin malını başkasına satmak:** seçilen malzeme müşteriye aitse kalem kendiliğinden **konsinye** olur;
  **İşletme komisyonu %** alanı çıkar ve altında *Komisyon geliriniz* yazar ([Müşteri malı](#musteri-mali)).
- **Başka müşterinin stokta kayıtlı olmayan malını satmak:** satış kaleminin üstündeki seçimden **Müşterinin malı,
  stokta kayıtlı değil**'e basın, **Malın sahibi**ni seçin, malzemeyi (ürün türünden ya da adıyla), ölçüyü ve fiyatı
  yazın. **Pay nasıl hesaplansın**: *İşletme payı %* (size kalan yüzde) ya da *Sahibine net tutar*. Yeşil kutu alıcının
  borcunu, sizin payınızı ve sahibinin carisinin önceki ve sonraki hâlini gösterir. Stok değişmez; cariler teklif satışa
  dönüşünce değişir, teklif silinince geri gelir. Alıcı malın kime ait olduğunu görmez. Bir teklifte tek mal sahibi olur.
- **Stoksuz (serbest) kalem:** kalemin üstündeki seçimden **Stoksuz (benim / dışarıdan)**'a basın → **Malzeme adı (serbest)** (ör. "3 mm pleksi levha"),
  **Fiyatlama birimi** (m² / metre / adet), **Adet**, m² ise **En** ve **Boy**. İsterseniz katalogdan ürün türü seçerek
  fiyat çatısından fiyat önerisi alırsınız. Bu malzeme üzerinde iş de yapılacaksa **⚙ İşleme olarak da belirt**:
  aynı malzemeyle bir işleme kalemi eklenir; malzeme teklif kabul edilince stoğa girer ve iş onu kullanır.
- **Yeni malzeme:** **➕ Yeni malzeme ekle** paneli: ürün türü, ebat (ya da rulo yüksekliği / uzunluğu),
  **Malzemenin geliş tarihi**, **Sahiplik** (*Müşterinin malı* / *İşletme stoğu*) → **Malzemeyi ekle**. Teklif
  listesinde "📦 1 yeni malzeme onayda stoğa girecek" yazar. Teklif reddedilirse bu malzeme stoğa hiç girmez.
- **Hizmet kalemi:** **Hizmet** seçin (gruplu liste). Hizmetin kademe ölçüsü varsa (ör. *Harf boyu (cm)*) yazın;
  uygun **Kademe** ve fiyatı kendiliğinden gelir, isterseniz kademeyi ve fiyatı elle değiştirin. **Miktar**
  hizmetin birimindedir (m², metre, adet, saat).

<a id="olcu-hesap"></a>
### 5.5 Ölçü girme: m², metre, adet, süre

Birim fiyat her zaman **ölçü birimi başınadır**: m² malzemede "500" girdiğinizde *tabaka başına değil m² başına*
500 TL demektir.

| Birim | Girilen | Hesap | Örnek |
| --- | --- | --- | --- |
| **m²** (tabaka) | En (mm), Boy (mm), işlemede adet | en/1000 × boy/1000 × adet | 1000×2000 = 2 m²; 600×400, 3 adet = 0,72 m² |
| **metre** (rulo, şerit, profil) | Uzunluk (metre), adet | uzunluk × adet | 2,5 m × 4 = 10 m |
| **adet** | Adet | adet | 12 adet |
| **süre** (yalnız işleme) | Süre (dk) | dk ÷ 60 saat (asgari süre uygulanır) | 45 dk × 600 ₺/saat = 450 ₺ |

- **Stoktaki tabakanın satışında adet yoktur** (stoksuz kalemde vardır)**:** tutar tamamen ebattan hesaplanır. Birden çok aynı parça için ebadı toplam
  alana göre yazın ya da her parçayı ayrı kalem yapın. **Tamamını sat (1500×3050)** düğmesi tabakanın kalan
  ebadının tamamını yazar.
- **İşleme kaleminde m²:** en, boy ve adet girilir (ör. 10 adet 300×200 harf zemini = 0,6 m²).
- **Süreyle işleme:** **Süre (dk)** girilir; **Kullanılan en / boy** yazılırsa tabakadan o kadarı düşülür, boş
  bırakılırsa tabakanın ölçüsü olduğu gibi kalır.
- Ölçü 4 haneye yuvarlanır, tutar kuruşa. m² seçili ama ebat girilmemişse tutar adet × birim fiyat olarak hesaplanır.
- Her kalemin altında canlı hesap görünür: *"2 m² × 500,00 ₺ — Satır tutarı 1.000,00 ₺"*. Ebat ya da süre eksikse
  "Tutar için ebat/fiyat girin" yazar.
- Ölçü girerken **📐** çevirici cm ↔ mm dönüşümü yapar.

<a id="teklif-fiyat"></a>
### 5.6 Fiyatlandırma

- **Satış kalemi:** fiyat [fiyat önerisinden](#fiyat-catilari) gelir: *kalemin perakende fiyatı* ya da *fiyat
  çatısı* + kâr yüzdesi. Kalemin altında öneri nereden geldiyse yazar (**Çatı** rozeti ya da "Perakende …"),
  malzemecilerin en ucuz fiyatı ve *"Piyasadan %X uygun"* / *"Piyasa fiyatının üzerinde"* rozeti. Fiyatı elle
  değiştirirseniz "(fiyat elle değiştirildi)" yazar.
- **Malzemenin fiyatı yoksa:** "Bu malzemenin fiyatı yok" uyarısı ve **💰 Fiyat ekle** düğmesi çıkar. Fiyatı (TL,
  USD ya da EUR) yazıp **Kaydet ve uygula** deyin ya da *Aynı türdeki malzemelerden seç* ile benzer malzemenin
  fiyatını alın. Bu fiyat malzemeye kaydedilir, sonraki tekliflerde de gelir.
- **Kâr görünümü:** malzemenin alış kaydı varsa satış kaleminin altında *Alış ≈ … /m²* ve **Kâr +… · %…** (ya da
  **Zarar**) yazar; teklif kartında toplam kâr görünür. Alış kaydı olmayan malzemede ve müşteri malında kâr
  gösterilmez.
- **İşleme kalemi:** **Faturalama birimi** (m² / süre / metre / adet) seçilince *Ayarlar › Fiyatlandırma*'daki
  ücret **Birim işleme ücreti**ne gelir. Kendi hesabınız varsa **🧮 Fiyat stratejisi** seçin
  ([Fiyat stratejileri](#fiyat-stratejileri)).
- **Hizmet kalemi:** fiyat seçilen kademeden gelir.
- **Toplu uygula:** en az iki kalemi işaretleyin ya da **Kalemler** başlığının yanındaki **Tümünü seç**'e basın.
  Tür ve malzeme başlığındaki kutu o bölümün hepsini seçer. Alttaki çubuk sayfayı kaydırsanız da ekranda kalır:
  *En*, *Boy*, *Adet*, fiyat (*Yeni fiyat*, *% değiştir* ya da *₺ ekle / çıkar*), *Fiyatlandırma türü*, *Fire*, *Not* ve
  *Tamamlanma tarihi* (telefonda bir kısmı **Diğer alanlar**'da). Seçililerin eski ve yeni toplamı uygulamadan önce
  yazar. **… kaleme uygula**'ya basın: yalnız doldurduğunuz alan değişir, o alanı olmayan kalem atlanır. Seçilenleri
  buradan **Kopyala**yabilir, fiyatını **Sabitle**yebilir ya da **Sil**ebilirsiniz. Yer açmak için **Küçült**'e basın.
- Birim fiyatı 0 olan kalem varsa kaydederken "Ücretsiz kalem var" diye sorulur.

**Toplam fiyat (kalemlere fiyat yazmadan):** formun başındaki **Fiyat** seçiminde **Toplam fiyat**'a basın, kalemleri
fiyatsız ekleyin ve **Toplam** alanına bütün işin fiyatını yazın.

- Müşteri teklifte, bağlantıda ve belgede yalnız içeriği ve toplamı görür. Ekstrede tek satır çıkar:
  *Teklif 1042: ışıklı tabela, montaj, söküm, 12.500 ₺*.
- Borç, teklifteki **işlerin hepsi bitince** bir kerede yazılır; o zamana kadar tutarın tamamı ekstrenin *Bekleyen işler*
  bölümünde durur. Teklifte yalnız satış varsa dönüştürünce hemen yazılır. Stok ve kuyruk her zamanki gibi işler.
- İptal ettiğiniz işin payı toplamdan düşer. Müşteri yine de aynı tutarı ödeyecekse farkı
  ekstrede **elle hareket** olarak ekleyin.
- Program toplamı kâr raporları için kalemlere kendisi dağıtır: stoktaki malzemede alış maliyetine, ötekilerde önerilen
  fiyata göre. Dağılımı teklif kartında (**Detaylı** görünüm) *Kalemlere dağılım* altında yalnız işletme sahibi ve yöneticisi görür.
- Kombinasyon indirimi, fiyat stratejisi ve asgari fiyatlandırma bu biçimde kullanılmaz. Müşteriye ait (konsinye) malın
  satışı toplam fiyatlı teklife girmez; böyle bir satıştan e-Fatura taslağı da hazırlanmaz.

<a id="indirim-kdv-doviz"></a>
### 5.7 İndirim, KDV ve döviz

- **İndirim:** teklifte otomatik indirim yalnız [kombinasyon indirimi](#hizmetler)dir (ayrı satır, **Kaldır** ile
  bu teklifte kapatılır). Malzemeye ya da işe indirim yapmak için birim fiyatı düşürün; kalem notuna nedenini
  yazabilirsiniz ("iskonto"). İş bittikten sonra pazarlıkla tutar değişirse kuyrukta **Nihai fiyat** girilir
  ([İş takibi](#is-takibi)). Hesabı yuvarlamak için **Borç kapatma** ([Ekstre](#ekstre)).
- **KDV:** varsayılan olarak sistem KDV hesaplamaz ve teklif/satış belgelerinde KDV satırı yoktur. Fiyatların KDV dahil
  mi hariç mi olduğunu **teklif notuna** yazın. İsterseniz sistem sahibi işletmenize KDV hesabını da açabilir
  ([Gelişmiş mali özellikler](#gelismis-mali)).
- **Döviz:** formun üstündeki **Para birimi** ile teklifi ₺, $, € ya da £ hazırlayabilirsiniz; teklif, işleri, satışı ve borcu o
  birimde kalır. Fiyat yazdıktan sonra birimi değiştirirseniz **Fiyatları kurla çevir** ya da **Rakamları aynı bırak** sorulur.
  Önerilen fiyatlar güncel kurla teklifin birimine çevrilir ([Döviz](#doviz)).
- **Geçerlilik tarihi:** teklif formunda geçerlilik alanı yoktur (belgede "Geçerlilik: —" yazar); süreyi teklif
  notuna yazın.

<a id="kesim-fire"></a>
### 5.8 Kesim, fire ve kalan parça

- Satış kaleminde yazdığınız ebat, dönüştürünce tabakadan [giyotin kesim kuralıyla](#kalan-parca) düşülür.
- İşleme kaleminde ebat, iş **tamamlanınca** düşülür; o anda **✂ Kalan parçayı stoğa ekle** ile artan parça stoğa
  alınır ([İş takibi](#is-takibi)).
- Fireyi fiyata katmak isterseniz ya kesim ebadını firesiyle yazın (ör. 1000×2000 yerine 1050×2050) ya da birim
  fiyatı buna göre belirleyin; sistem ayrıca fire yüzdesi eklemez.

<a id="ayni-tabaka"></a>
#### Aynı tabaka hem satış hem işleme kaleminde

> Satış kalemi stoktan seçildiğinde "işleme kalemi olarak da
> ekleyelim mi?" diye sorulur. **Evet** derseniz aynı tabaka iki kez düşer: satışta bir kez, iş tamamlanınca bir kez
> daha. Malzemeyi satıp kesim ücretini ayrıca almak istiyorsanız kesimi **Hizmet kalemi** (ör. "Kesim", m² başına)
> olarak ekleyin; tabaka yalnız satışta düşer. Müşterinin malını keserken ise yalnız **İşleme kalemi** kullanın.

<!-- göster: corel -->
**Kesim raporu ve klasörler (Corel özelliği açık işletmelerde):** teklif işe dönüştürülünce dükkân bilgisayarındaki
klasör oluşturucu gün › müşteri › iş klasörlerini açar; teklif kartında "📁 Klasörler açıldı" ya da açılmama nedeni
yazar, **Klasörleri yeniden iste** ile tekrar istenir. Kesim programından kesim raporu geldiyse kartta
"✂ Kesim raporu: …" görünür; fiyatı değiştirmez, kuyrukta tamamlama alanlarını önceden
doldurur, süresi işlerin tahmini süresi olur. Ayarlar: *Ayarlar › Corel entegrasyonu*.
<!-- /göster -->

<a id="teklif-notlar"></a>
### 5.9 Notlar ve tarihler

- **Kalem notu (ekstrede görünür, opsiyonel):** ör. "özel kesim", "iskonto sebebi". Cari ekstrede o kalemin
  açıklamasına eklenir.
- **Teklif notu (ekstrede görünür, opsiyonel):** teslim koşulu, KDV, geçerlilik süresi. Belgenin altında ve
  ekstredeki her hareketin açıklamasında ("Teklif TKF-…: not") görünür.
- **Tamamlanma / işlenme tarihi** (kalem başına): dönüşümde satışın tarihi ve işin işlenme tarihi olur. Boşsa
  teklif tarihi (o da boşsa bugün) kullanılır.

<a id="teklif-belge"></a>
### 5.10 Teklif belgesi: yazdırma, PDF, CSV

Teklif kartında (dar ekranda **⋯** menüsünde):

- **Yazdır / PDF:** teklif yeni sekmede belge olarak açılır: işletme adı, telefon, adres; *TEKLİF (PROFORMA)*, no,
  tarih, durum; müşteri; kalemler (*Cins / Malzeme, Birim, Miktar, Birim Fiyat, Tutar*), varsa indirim satırı,
  *Ara Toplam*, *Genel Toplam* ve teklif notu. Sayfadaki **Yazdır / PDF** düğmesi ya da `Ctrl+P` → *PDF olarak
  kaydet*.
- **CSV:** kalemleri tablo olarak indirir (Excel'de açılır).
- Belgenin başındaki bilgiler **Ayarlar › İşletme bilgileri**nden gelir.

<a id="teklif-gonderme"></a>
### 5.11 Müşteriye gönderme

Teklif, PDF olarak kaydedilip **WhatsApp ya da e-postayla** gönderilir. Teklifler **müşteri portalında görünmez**:
portal bağlantısı müşterinin **bakiyesini, son hesap hareketlerini ve satış/iş belgelerini** gösterir
([Portal](#portal)). Teklif onaylanıp işe dönüştükten sonra müşteri işini ve borcunu portalda izleyebilir.

> Teklif kaydedilince durumu **Taslak**tır; müşteriye gönderdikten sonra durumu değiştirmeniz gerekmez, karar
> gelince **Kabul** ya da **Reddet** demeniz yeter.

**Mesajdaki önizleme:** teklif bağlantısı WhatsApp, Telegram gibi uygulamalarda işletme adı, logo, teklif no, tarih, son
revize tarihi, ilk kalemler ve toplamla bir kart olarak görünür. Müşteri adı ve kalem fiyatı kartta yazmaz; önizlemenin
yüklenmesi "görüldü" sayılmaz. Kart mesaj gönderilirken alınır: teklifi sonra değiştirirseniz eski mesajdaki kart değişmez,
bağlantı ise hep son hâli açar; yeni kart için bağlantıyı yeniden gönderin. Önizleme, site internetten `https` ile açılıyorsa çıkar.

<a id="revizyon"></a>
### 5.12 Revizyon (teklifi değiştirme)

- **Taslak, gönderilmiş ve reddedilmiş** teklif kartındaki **Düzenle** ile tümüyle değiştirilir (müşteri, kalemler,
  fiyatlar, notlar) → **Teklifi Güncelle**. Teklif numarası aynı kalır.
- Aynı teklifi siz bakarken **başka biri düzenlediyse** kaydetme, kabul ve dönüştürme durur; düzenlemede
  "Benimkini kaydet" ile yine kendi hâlinizi yazabilirsiniz.
- **Teklif geçmişi:** müşteriye gönderdiğiniz teklifi değiştirince eski hâli kendiliğinden saklanır ve kartta
  **🕘 2. hali · geçmiş** yazar. Dokununca bütün hâller çıkar: tutarı, kalemleri, ne zaman kimin değiştirdiği ve
  müşterinin o hâle yazdıkları. **Bu hali kopyala** ile eski bir hâlden yeni teklif açılır.
  - Her hâlin altında bir öncekine göre ne değiştiği yazar: "Montaj çıkarıldı", "Toplam ₺12.000,00 → ₺9.500,00".
  - Onaylanan hâlde **✅ Müşterinin onayladığı hal** yazar (kararı siz verdiyseniz **✅ Onaylanan hal**).
  - Yalnız gönderilmiş hâller saklanır; taslakta yaptığınız denemeler ve müşterinin görmediği değişiklikler
    (makine, komisyon) yeni hâl açmaz.
  - Müşteri eski hâlleri görmez; bağlantıda ve panelinde yalnız son hâl vardır.
  - Kabul edilmiş teklifte **Fiyatları düzelt** kullanılırsa onaylanan hâl de geçmişte kalır.
  - Geçmiş bu özellikle başladı: daha önce değiştirdiğiniz tekliflerin eski hâli yoktur. Teklif silinince geçmişi de silinir.
- **Müşteri değişiklik isterse** isteği teklif kartında yazar; üç yanıttan birini seçersiniz. Müşteri yanıtı aynı
  bağlantıda ve panelinde görür, yanıttan sonra çıkan düğmeyle WhatsApp'tan haber de verebilirsiniz.
  - **İsteği kabul et:** teklif düzenlemeye açılır. Kaydedince müşteri "isteğiniz kabul edildi" yazısını ve yeni hâli
    görür, onaylayabilir. Yazıyı istemiyorsanız formdaki kutunun işaretini kaldırın.
  - **Reddet:** kısa bir neden yazarsınız. Teklif bu haliyle geçerli kalır, müşteri yine onaylayabilir.
  - **Yeni teklif ver:** teklifin kopyası **TKF-2026-0042/2** gibi bir numarayla açılır. **Müşteriye gönder** deyince
    müşterinin elindeki bağlantı yeni teklifi gösterir, eskisi **Yenilendi** olarak geçmişte kalır ve kayıp teklif
    sayılmaz. Gönderene kadar müşteri eskisini görür; bu arada eskisini onaylarsa yenisi gönderilmez.
- **Kabul edilmiş** ya da **dönüştürülmüş** teklif değiştirilemez. Kabul edilmiş ama henüz dönüştürülmemiş teklifi
  değiştirmek gerekirse **Kopyala** ile yeni teklif açın; dönüştürülmüş teklifi geri almak için [teklifi silin](#teklif-silme).
- **Kopyala** (telefonda kartın **⋯** menüsünde) her durumdaki teklifte vardır: aynı müşteri, kalemler, not ve
  fiyatlarla dolu yeni bir teklif formu açılır, istediğinizi değiştirip **Teklif Oluştur** dersiniz. Eski teklif
  değişmez. Tarih bugün olur; söz verilen gün ve kalem tarihleri gelmez.
  - Fiyatlar eski teklifteki gibi kalır. Güncel fiyat farklıysa kalemin altında yazar; **Güncel fiyatı yaz** ile geçirilir.
  - Artık stokta olmayan malzemenin (ya da kaldırılmış hizmetin) kaleminde eski adı yazar, yenisini siz seçersiniz;
    ölçüsü ve fiyatı durur.

<a id="onay-donusturme"></a>
### 5.13 Onay, ret ve işe/satışa çevirme

- **Kabul:** teklif *Kabul edildi* olur. Teklifte "yeni malzeme" olarak tanımlanan mallar bu anda stoğa girer.
- **Reddet:** teklif *Reddedildi* olur; stok ve cari değişmez. İsterseniz düzenleyip yeniden kabul ettirebilirsiniz.
- **Satış/İşlemeye Dönüştür** (yalnız kabul edilmiş teklifte):
  - Bütün **satış kalemleri tek bir satış** olur: stoktan düşer, toplam müşteriye borç yazılır. Stok yetmese bile
    satış tamamlanır (stok eksiye düşebilir).
  - Her **işleme** ve **hizmet kalemi** kuyrukta ayrı bir **bekleyen iş** olur; ücreti iş tamamlanınca borç yazılır.
  - İşleme kalemi varsa düğmenin yanında **İşlemeleri tamamlanmış olarak ekle** kutusu çıkar: işaretlerseniz işler
    hemen tamamlanmış sayılır (stok düşer, borç yazılır) — iş zaten bittiyse kullanın.
  - Teklif *Dönüştürüldü* olur ve kilitlenir.

<a id="kapora"></a>
### 5.14 Kapora ve tahsilat

Kapora için ayrı bir alan yoktur; **kapora bir tahsilattır**:

1. **Tahsilat** ekranında müşteriyi seçin, **Tutar**, **Ödeme yöntemi** (nakit: *Parayı alan çalışan*; havale:
   *Banka hesabı*; kart: *İşletme / POS adı*), **Tarih**, not → **Ödemeyi Kaydet**.
2. Teklif henüz işe dönmediyse müşterinin bakiyesi **eksiye** (alacağa) geçer. Dönüşümde ve iş tamamlandıkça
   yazılan borçlar bu alacaktan düşer.
3. Kalan parayı aynı yoldan alın. Son tahsilatta küçük bir fark kalacaksa **Borç kapa** kutusunu işaretleyin:
   kalan fark **İndirim** olarak yazılır, borç sıfırlanır ([Tahsilat](#tahsilat)).

Ekstrede kapora "Tahsilat" satırı olarak görünür; ödemenin teklifle ilişkisini kurmak için not alanına teklif
numarasını yazabilirsiniz.

<a id="stok-dusumu"></a>
### 5.15 Stoktan düşme: ne zaman, ne kadar?

| Ne | Ne zaman | Nasıl |
| --- | --- | --- |
| Satış kalemi (tabaka) | Dönüştürünce | Satılan ebat tabakadan giyotin kuralıyla düşer |
| Satış kalemi (rulo/metre, adet) | Dönüştürünce | Metre / adet stoktan düşer |
| Satış kalemi (stoksuz) | — | Stok hareketi yok |
| İşleme kalemi | İş **tamamlanınca** | Ebat, rulo/şeritte uzunluk × adet (metre), adetli malzemede adet düşer; kalan parça stoğa eklenebilir (iş iptal edilince kullanılmamış parça geri çıkar) |
| Hizmet kalemi | — | Malzeme yok |
| Yeni malzeme | Teklif **kabul edilince** stoğa **girer** | Sonra kendi kalemine göre düşer |
| Teklif silinirse | Hemen | Düşen her şey geri gelir |

Tabakanın son parçası da kullanılınca kalem stok listesinden kalkar; geçmiş tekliflerde ve alımlarda adıyla
görünmeye devam eder.

<a id="is-takibi"></a>
### 5.16 İş takibi (Kuyruk)

**Kuyruk** (Üretim Kuyruğu) dönüştürülen işleme ve hizmet işlerini gösterir. Başlıkta "N bekliyor · N işleniyor"
yazar; menüdeki rozet bekleyen iş sayısıdır.

- **Grupla:** makineye göre · müşteriye göre · ürün türüne göre · malzemeye göre · müşteri › ürün türü. Her grup
  başlığında iş sayısı ve toplam tutar.
- **Süzgeçler:** arama (malzeme, hizmet ya da müşteri adı), *Durum*, *Malzeme türü*, *Sahip (müşteri)*.
- Her işte: **Başlat** (bekliyor → işleniyor), **Tamamla**, **İptal**, iş fişi (yazdır), kaynak teklifi açma.
- **Söz verilen gün:** işin tarihinin yanındaki **📅** simgesine dokunup müşteriye söylediğiniz günü seçin, **Kaydet**.
  İşte "Bugün", "Yarın", "2 gün gecikti" ya da gün yazar. Üstte **Geciken 2 · Bugün 3** görünür; dokununca yalnız o
  işler kalır (yeniden dokununca ya da *Tüm işler* ile hepsi). Bu günü yalnız siz görürsünüz, müşteri görmez. İş
  bitince uyarı kalkar. Günü teklife yazdıysanız o tekliften çıkan işlerde hazır gelir.
- **⏱ Bu iş ne zaman biter:** **İşletme Profili › Makineler**'de makineye *Günde kaç saat çalışır?* yazarsanız kuyrukta
  (makineye göre gruplanmışken) makinenin altında "11 saat iş var, perşembe biter" görünür. Süresi bulunamayan işler
  "3 işin süresi yok" diye ayrıca yazar. Makine adedi 2 ise iki makinenin saati toplanır.
  - İşin süresi sırayla şuradan alınır: **⏱**'e dokunup sizin yazdığınız dakika, iyiCAM kesim raporu (teklifte birden çok
    iş varsa alanlarıyla orantılı bölünür), süreyle ücretlenen işin süresi, makinedeki *m² başına kaç dakika?*
  - Söz verdiğiniz güne sıraya göre yetişmeyecek işte gün geçmeden **⚠️ yetişmeyebilir** çıkar; sabah özetinde de yazar.
  - Pazartesi–cumartesi çalışılır sayılır, resmî tatiller bilinmez. Bugünün saat 9–18 arasında kalan kısmı hesaba girer.
    Sonuç tahmindir; fiyatı, sırayı ve stoğu değiştirmez, müşteri görmez. Saat yazmadığınız makinede hiçbiri görünmez.
- **Güne göre sırala:** en yakın günlü iş, dolayısıyla geciken iş en üste gelir; gruplar da en acil işine göre dizilir.
  Günü yazılmamış işler sondadır. Elle dizdiğiniz sıra kaybolmaz: **Elle dizilen sıraya dön** ile geri gelir. Güne göre
  diziliyken elle sıralama kapalıdır. Düğme, kuyrukta gün yazılmış iş varsa görünür.
- **Elle sıralama:** işi solundaki ⠿ tutamağından sürükleyin. Arama ya da süzgeç açıkken yalnız görünen işler kendi
  aralarında yer değiştirir, öbür işlerin yeri değişmez.
- **Tamamlama seçenekleri (ops.)** — **Tamamla**'dan önce açılır:
  - **Nihai fiyat:** iş bitiminde pazarlıkla değişen tutar (boş: hesaplanan ücret). Toplam fiyatlı teklifin işinde yoktur.
  - **✂ Kalan parçayı stoğa ekle:** artan parçanın eni ve boyu; aynı türden kesik tabaka olarak stoğa girer,
    sahipliği korunur.
  - **İşlenme tarihi** (boş: korunur), **Tamamlanma tarihi** (boş: şimdi).
- **Tamamla** anında: işleme işinde malzeme stoktan düşer; işin ücreti müşteriye **borç** yazılır
  (ekstrede "İşleme (Kompozit): … 2 m² — Teklif TKF-…" gibi).
- **İptal:** düşülmüş stok geri gelir, yazılmış borç geri alınır.
- **Toplu işlem:** işlerin onay kutuları, *Grubu seç*, *tümünü seç* → alttaki çubuktan **Başlat**, **Tamamla**
  (isteğe bağlı tarihle), **İptal et**, **Tarih / not**. **✓ Tümünü Tamamla** bütün kuyruğu tamamlar. Toplu
  tamamlamada nihai fiyat ve kalan parça girilmez.
- **📜 Geçmiş işler:** tamamlanan ve iptal edilen işler; tarih ve not düzeltilir (tutar ve stok değişmez), iş fişi
  yazdırılır, yanlış iş silinir (stok ve borç geri alınır).
- **🧾 Malzeme satışları (son 30 gün):** dönüştürülen satışlar, toplam ve kâr; her satışın **satış fişi** buradan
  yazdırılır.

<a id="teslim-ekstre"></a>
### 5.17 Teslim, satış fişi ve ekstre

- **Satış fişi:** *Kuyruk › Malzeme satışları* listesinde satışın yazdır düğmesi. **İş fişi:** kuyrukta ya da
  geçmiş işlerde işin yazdır düğmesi. Belgeler yeni sekmede açılır, `Ctrl+P` ile PDF alınır.
  Satış fişinde işletmenin kârı yazmaz; kâr yalnız listelerde ve raporlarda görünür.
- Bu belgeler **fatura değildir**: altlarında "Bilgi amaçlıdır; mali değeri yoktur, fatura yerine geçmez." yazar;
  sistemde e-Fatura gönderimi yoktur. Resmî faturanızı muhasebe programınızdan kesin. Teklif belgesinde "Bu bir fiyat
  teklifidir" yazar.
- **Cari ekstre:** *Cari › müşteri › Ekstre* — dönem seçilir, **📄 PDF** ya da **CSV** alınır ([Ekstre](#ekstre)).
- Müşteri hesabını kendisi izlesin isterseniz **🔗 Portal** bağlantısı gönderin ([Portal](#portal)).

<a id="teklif-silme"></a>
### 5.18 Teklifi silmek (geri almak)

Teklif kartı › **Sil**: "Teklife ait tüm kuyruk işleri ve (varsa) satış geri alınır; ilgili borçlar cari ekstreden
düşülür." Dönüştürülmüş bir teklif silinirse satış iptal edilir, stok geri gelir, işler silinir, borçlar
ekstreden kalkar. Alınmış tahsilatlar (kapora) silinmez; müşteri hesabında alacak olarak kalır.

<a id="geriye-donuk"></a>
### 5.19 Geriye dönük kayıt (geçmiş işi sonradan girmek)

1. **Teklif tarihi**ni geçmiş bir gün yapın. Form kendiliğinden **Kaydederken: Kabul et, dönüştür ve işlemeleri
   TAMAMLANMIŞ ekle** seçeneğine geçer. Diğer seçenekler: *Yalnız teklif olarak kaydet*, *Kabul et ve satış /
   işlemeye dönüştür*.
2. Her kalemde **Tamamlanma / işlenme tarihi** girin (boşsa teklif tarihi). Satış tarihi, işin tamamlanma günü ve
   ekstre bu tarihleri izler.
3. Malzeme stokta yoksa **➕ Yeni malzeme ekle** ile geliş tarihi ve sahipliğiyle tanımlayın.
4. Hatalı tarihler **Kuyruk › Geçmiş işler**de tek tek ya da toplu düzeltilir (*Tamamlanma = işlenme günü*).

Geçmiş tarihli teklif kaydedilince liste o güne odaklanır (öntanımlı liste yalnız son 1 haftayı gösterir).

### 5.20 Teklif listesi

- Süzgeç seçilmezse **son 1 haftanın** teklifleri listelenir; boşsa **Son 30 günü göster**.
- **Ara (teklif no, müşteri)**, tarih aralığı, *Durum*, *Müşteri*, *Malzeme türü*.
- Kartta: numara, durum, müşteri, kalem sayısı (satış / işleme / hizmet), tarih, toplam, varsa indirim ve kâr, not.

---

<a id="cari"></a>
## 6. Satışlar, tahsilat ve cari hesap

<a id="satislar"></a>
### 6.1 Satışlar nerede?

Satış, teklif dönüştürülünce oluşur (ayrı bir satış giriş ekranı yoktur): küçük bir tezgâh satışında da teklif
hazırlayıp **Kaydederken: Kabul et ve satış / işlemeye dönüştür** seçerek tek adımda satış yapabilirsiniz.
Satışlar **Kuyruk › 🧾 Malzeme satışları** listesinde (son 30 gün) ve müşterinin ekstresinde görünür; satış fişi
oradan yazdırılır. Satışı geri almak için kaynak teklif silinir ([Teklifi silmek](#teklif-silme)).

<a id="tahsilat"></a>
### 6.2 Tahsilat ve ödeme

**Tahsilat** ekranı: 1) müşteriyi seçin (ad / firma / telefon), 2) tutarı, yöntemi ve parayı alan çalışanı girip
kaydedin. Girdikleriniz **ödeme kaydı / nottur**: işletmenizin kendi takip notlarıdır; muhasebe kaydı veya resmî belge
yerine geçmez.

- **Ödeme yöntemi:** *Nakit* → **Parayı alan çalışan** zorunlu; *Havale/EFT* → **Banka hesabı** zorunlu (yoksa
  formdan banka adı ve IBAN ile eklenir); *Kart* → **İşletme / POS adı**.
- **İşlem yönü:** *tahsilat* (müşteriden para alınır, borcu azalır) ya da *ödeme* (müşteriye / malzeme sahibine
  para verilir, alacağı azalır).
- **Para birimi:** ₺ gelir, değiştirilebilir. Müşterinin başka birimde borcu varsa paranın hangi borçtan, hangi kurla düşeceği
  kaydetmeden önce gösterilir ([Döviz](#doviz)).
- **Borç kapa:** tahsilattan sonra kalan borç **indirim** olarak yazılır, borç sıfırlanır. Düğme **Tahsil Et ve
  Borcu Kapat** olur.
- Seçili müşterinin son ödemeleri listelenir; yanlış girilen ödeme **geri al** ile silinir (borç kapamaysa yazılan
  indirim de geri alınır). **📄 Ekstre** ile müşterinin ekstresine geçilir, **✂️ İndirim yap** ile [indirim](#ekstre) yazılır.

<a id="ekstre"></a>
### 6.3 Cari ve ekstre

**Cari** (Müşteriler / Cari) ekranında liste siz **🔍 Sorgula**'ya basana kadar boştur (ekran müşteriye dönükken
başka cariler görünmesin diye). Süzgeçler: kayıt tarihi, **Yalnızca borçlular**, **Sıralama** (borca göre / ada
göre / son hareket).

Müşteri satırından:

- **Ekstre:** **Ekstre dönemi** — *Son borç kapatmadan bugüne* (öntanımlı), *Tüm hareketler*, *Tarih aralığı
  seç…*. **📄 PDF** ekstreyi sayfada gösterir (*İndir*, *Yazdır*, *Yeni sekme*); **CSV** Excel için.
- **Detaylı / Basit (gün gün):** *Basit* her gün için tek satır gösterir: yapılan iş, tahsilat, bakiye. Son seçiminiz o
  cihazda hatırlanır.
- **Ayrıntı seçimi:** *Yalnız toplam* (ebat, adet, tutar), *Ölçü + toplam* (m² de yazar), *Tam detay* (birim fiyat da yazar).
  Öntanımlısı **Ayarlar › Görünüm › Belge detayı**'ndadır; satış ve iş özeti, müşteri portalı ve paneli de ona uyar. Müşteriye
  giden teklifin kendi seçimi vardır (öntanımlı: tam detay). Aldığınız PDF ve CSV ekrandaki görünümle çıkar.
- **Bekleyen işler:** bitmemiş, borcu iş tamamlanınca yazılacak işler ekstrenin altında ayrı bölümde çıkar. Bu tutar bakiyeye,
  tahsilata ve raporlara girmez; iş bitince normal borç satırı olur, iptal edilirse kaybolur. Toplam fiyatlı teklif burada tek satırdır. **Bekleyen işleri göster** kutusunu
  kapatırsanız PDF ve CSV'de de çıkmaz. Müşteri portalında ve panelinde de görünür.
- Uzun ekstrede aşağı inince müşterinin adı, borcu ve **Tahsilat / İndirim yap / PDF / Kapat** düğmeleri üstte sabit kalır.
- **Elle hareket:** geçmiş tarihli borç ya da alacak ekleme (*Tür*, *Tutar*, *Tarih*, *Açıklama*) — sisteme geçmeden
  önceki işler için.
- **✂️ İndirim yap:** tahsilat ya da alacak girmeden borcu düşürür. **Küsuratı sil** düğmeleri kuruşu siler ya da borcu 10'a,
  50'ye, 100'e **aşağı** indirir; ya da *Tutar*, *Yüzde* veya *Şu tutara indir* yazarsınız. Kaydedince **📄 Ekstreyi aç** ile
  müşteriye yeni borcu gösterirsiniz. Ekstrede "İndirim" satırı olarak durur, kasaya girmez, borçtan fazla olamaz.
- **Borç kapatma:** tahsil edilen tutarı ve yöntemini girin; kalan fark "İndirim" olarak yazılır. Borç
  siz ekrana bakarken değiştiyse kapatılmaz, yeni bakiye gösterilir. Hiç para almadan
  kapatmak için tutarı boş/0 bırakın.
- Yanlış hareket **Geri al** ile silinir (ödeme hareketiyse ödeme kaydı da silinir).
  Düğme görünmüyorsa *Ayarlar › Görünüm* bölümünden açın. Elle girilen hareketi yalnız işletme yöneticisi, ödemeyi çalışan da
  son 3 gün içinde geri alabilir.
- **📦 Malzemesi:** müşterinin sizdeki malı ve hareketleri ([Müşteri malı](#musteri-mali)).
- **Tahsilat** düğmesi, **🔗 Portal**, bilgileri düzenleme.

**Bakiye nasıl okunur?** Artı bakiye: müşteri size **borçlu**. Eksi bakiye: müşterinin size **alacağı** var
(kapora, fazla ödeme ya da konsinye malının satış payı).

<a id="portal"></a>
### 6.4 Müşteri portalı

Müşteri satırında **🔗 Portal** → **Link üret** → bağlantıyı kopyalayın ya da **WhatsApp**'tan gönderin. Müşteri bu
bağlantıyla giriş yapmadan **bakiyesini, son 50 hesap hareketini ve son satış / iş belgelerini** görür. Portal
salt okunurdur; müşteri bir şey değiştiremez.

- **Yeni link üret** eskisini geçersiz kılar; **İptal et** erişimi tümüyle kapatır.
- Teklifler portalda görünmez ([Müşteriye gönderme](#teklif-gonderme)).

> **Müşteri hesabı:** müşteriniz kendi hesabıyla kaydolup size **teklif talebi** gönderebilir ([Müşteri hesabı ve teklif talebi](#yeni-musteri-kaydi)).

---

<a id="finans"></a>
## 7. Giderler, satın alma, banka mutabakatı, raporlar

<a id="giderler"></a>
### 7.1 Giderler

**Gider** ekranı: kira, elektrik, yakıt, LED modül, demir profil …

- **+ Yeni gider** (`N`): *Gider türü*, *Tutar*, *Tarih*, *Açıklama*, varsa **İş / Proje** (ör. "Ahmet Tabela") —
  bir işe yapılan masrafları ayrı izlemek için. Tür ve iş listeleri aynı formdan genişletilir.
- **Sürekli gider:** gider türü *Sürekli* işaretlenip **Aylık tutar** ve **Ayın günü** girilir; sonradan
  değiştirmek için türün yanındaki sarı etikete dokunun. O ay ödenmemişse
  **⏰ Bekleyen sürekli giderler** listesinde çıkar; **Ödendi** ile tek dokunuşla gider kaydı oluşur.
- Özet *Türe göre* ve *İş/projeye göre*; tarih ve tür süzgeçleri; gider raporu yazdırılır. **CSV** süzgece uyan bütün
  giderleri içerir, yalnız ekrandaki sayfayı değil.

<a id="satin-alma"></a>
### 7.2 Satın alma ve tedarikçiler

**Satın Alma** ekranı: tedarikçiden alımı girin; kalemler kaydedilince stok aynı anda girer.

1. Önce **tedarikçi** ekleyin: *Ad / Ünvan*, isterseniz *Yetkili*, *Telefon*, *Not*.
2. **+ Yeni alım** (`N`): *Tedarikçi*, *Alım tarihi*, not (irsaliye no vb.); kalemler için malzeme seçin (ürün
   türüyle süzülür), **Adet** (rulo için **Uzunluk (metre)**) ve **Birim alış fiyatı**. **+ Kalem ekle**.
   Standart ebadı kayıtlı olmayan tabakada **Tabaka eni/boyu** da sorulur; seçtiğiniz kalemin ebadıyla dolu gelir.
   **Ödeme:** **Borç yaz** hazır seçili gelir; tutar tedarikçinin hesabına eklenir, isterseniz **Vade (gün)** yazarsınız.
   Parasını hemen verdiyseniz **Peşin ödedim** seçin, borç oluşmaz.
3. **Alış fiyatlarını tedarikçi fiyat listesine işle** işaretliyse fiyatlar piyasa karşılaştırmasına yazılır.
4. **Alımı kaydet (stok girer).** Tabaka alımında her tabaka ayrı stok kaydı olarak açılır.
5. Yanlış yazdıysanız alımın altındaki **Düzelt** ile miktarı, birim fiyatı, tedarikçiyi, tarihi ve notu değiştirin
   (yalnız işletme yöneticisi). Ödeme biçimi ve vade de buradan değişir. Miktarı değiştirirseniz stok da aradaki fark kadar artar ya da azalır; kullanılmış malın
   altına inemezsiniz, 0 yazarsanız kalem alımdan çıkar. Stok değeri ve bu maldan yapılmış satışların kârı yeni fiyata göre
   hesaplanır. **Düzeltme geçmişi** kimin neyi değiştirdiğini eski ve yeni değeriyle gösterir.
6. Hiç olmaması gereken alım için **Geri al** (yalnız işletme yöneticisi): gelen mal stoktan çıkar, alım listeden
   kalkar. Malın bir kısmı satıldıysa, kesildiyse ya da açık bir teklifteyse hangisi olduğu yazar ve yalnız kalanı geri
   alabilirsiniz; satışlara dokunulmaz. Tedarikçinin fiyat listesindeki fiyat yerinde kalır.

Alış kaydı teklifteki **kâr hesabının** kaynağıdır. Alımı yapan kişi oturumdan kaydedilir.

**Tedarikçi borcu:** Tedarikçinin satırında kalan borcunuz ve en yakın vade yazar; vadesi geçen kırmızı görünür. **Ödeme yap**
ile tutarı yazınca borç düşer, ödeme en eski vadeden başlayarak sayılır. Fazla öderseniz sonraki alımdan düşer. Alımı
düzeltir ya da geri alırsanız borç da değişir. Dövizli alımın borcu kendi para biriminde kalır. **Hesap** düğmesi
tedarikçinin alımlarını ve ödemelerini tarih sırasıyla (en yeni üstte), her satırda kalan borçla gösterir. Eski alımlardan
kalan borcunuzu buradaki **Açılış borcu yaz** ile bir kez girersiniz (para birimi başına bir tane); ödeme önce ondan düşer.
Yanlış yazılan ödemeyi ya da açılış borcunu işletme yöneticisi **Hesap** içinden siler. Hesabı kapanmamış tedarikçi silinmez;
sildiğiniz tedarikçinin eski alımını düzeltince hesap yeniden açılırsa tedarikçi listeye geri gelir. Vadesi
geçen ve 7 gün içinde gelen ödemeler sabah özetinde, toplam borç **Rapor** ekranındaki *Ödenecek* tutarında yer alır.
Tedarikçi başına borcu satın alma yetkisi olanlar görür; toplamı rapor yetkisi olanlar da görür.
Başka işletmeden **🔁 İşletmeler Arası** ile aldığınız mal da o işletmenin hesabına vadesiz borç yazılır; belge geri alınınca
borç da kalkar. Bu özellikten önce girilen alımlar ve 28 Aralık 2026'dan önceki işletmeler arası alışlar borç sayılmaz.

> **Önemli:** Alımını buradan girdiğiniz malzemenin ödemesini **Gider** olarak ayrıca yazmayın, **Ödeme yap** ile girin: malzeme satılınca alış
> maliyeti kârdan zaten düşer, gider de yazarsanız aynı para iki kez düşer ve kârınız olduğundan az görünür.

<a id="banka-mutabakati"></a>
### 7.3 Banka mutabakatı

**Mutabakat** (Banka Mutabakat) ekranı bankadaki hareketleri sistemdeki tahsilat ve giderlerle karşılaştırır.

1. **⬆️ Ekstre yükle (CSV):** banka hesabını seçin, bankadan indirdiğiniz CSV ekstreyi yükleyin. Aynı hareket iki
   kez yüklenmez.
2. Sistem her hareket için eşleşme **önerir** (güven derecesiyle). **Hiçbir eşleştirme kendiliğinden yapılmaz**:
   onayınızı bekler.
3. Hesaplar arası virman gibi karşılığı olmayan hareketleri **mutabakat dışında** bırakabilirsiniz.
4. Üstteki kutular: *Bekleyen*, *Eşleşen*, *Bekleyen giriş*, *Bekleyen çıkış*.

Mutabakat tahsilat ve giderlerinizi değiştirmez; yalnız hangi banka hareketine karşılık geldiklerini işaretler.

<a id="raporlar"></a>
### 7.4 Raporlar

Raporlar ₺ / $ / € düğmesinde seçili birimde gelir; yazdırılan ve indirilen dosyalar da. Geçmiş ciro, tahsilat ve kâr işlem
gününün kuruyla, alacaklar güncel kurla çevrilir ([Döviz](#doviz)).

**📅 Dönem karşılaştırması** sayfanın en üstündedir:

- **Bu hafta / Bu ay / Bu yıl / Tarih seç:** seçilen dönem bir öncekiyle yan yana gelir; ciro, malzeme satışı, işleme, maliyet, brüt
  kâr, gider, indirim, net kâr, tahsilat, iş sayısı ve ortalama iş tutarı ▲ ▼ yüzdesiyle yazılır.
- **‹ Kasım 2026 ›** oklarıyla aydan aya (haftadan haftaya, yıldan yıla) gezilir. Alttaki **Bütün aylar** tablosunda aya dokununca o ay açılır.
- Süren dönem, öncekinin **aynı günleriyle** karşılaştırılır: ayın 12'sindeyseniz geçen ayın ilk 12 günüyle.
- **Değişenler:** cirosu en çok artan ve azalan müşteriler, malzemeler, işlemeler.
- Bir teklif tek iş sayılır. Alış maliyeti bilinmeyen satış ciroya girer, kâra katılmaz; tutarı altta yazar.
- **Yazdır / PDF** ve **Excel** ekrandaki dönemi verir.

**Rapor** (Mali Dashboard) ekranı, seçilen döneme göre (boşsa içinde bulunulan ay; yalnız bitiş seçilirse baştan o
güne kadar):

- **Alacak ve borç:** Toplam Alacak, Ödenecek (borç + tedarikçi + sürekli gider), Bekleyen Sürekli Gider.
  Tedarikçi payı tutarın altında yazar; dövizli tedarikçi borcu toplama katılmaz, ayrıca gösterilir.
- **Tahsilat:** Bugün tahsilat, dönem tahsilatı. **Stok:** Kritik stok sayısı.
- **Ciro ve kâr:** dönem işleme cirosu, satış cirosu, satış kârı.
- **📈 Kâr analizi:** ciro, maliyet, giderler, **yapılan indirimler** ve net kâr. İndirim, ekstredeki tarihine göre (borç
  kapatırken yazılan fark dahil) net kârdan ve o müşterinin kârından düşer.
- **♻️ Fire:** dönemde kendi tabakalarınızdan stoktan düşen, satılan ya da işlenen ve boşa giden metrekare; boşa
  gidenin parası son alış fiyatınızla. Örnek: 1500×3000 tabakadan 1000×2000 kesince 3 m² düşer, 2 m² kullanılır,
  "1 m² fire" yazar. Kârdan düşülmez, ayrı gösterilir. İş bitirirken stoğa eklediğiniz kalan parça fire sayılmaz.
  Satıştan artan parçayı stoğa elle eklerseniz fire azalmaz; *Tabakanın tamamı kullanıldı* seçili kalemde artan
  kısım da firedir. Müşteri malı, metre ve adetle düşen malzeme sayılmaz. Alış fiyatı girilmemişse yalnız metrekare
  görünür. Altında **en çok fire veren malzemeler** (aynı malzemenin bütün ebatları tek satır) ve **en çok fire
  veren işler** sıralanır; işin adına basınca iş föyü açılır.
- **⚠️ Tekliften fazla yazılan tutarlar:** satış ve iş tutarlarının toplamı müşteriye verilen teklifi aşan teklifler;
  yalnız varsa görünür. Eski bir hesap hatasından ya da sizin sonradan yaptığınız fiyat değişikliğinden olabilir.
  Program hiçbirini düzeltmez, yalnız gösterir.
- **Otomatik biçim:** telefon (0532 123 45 67), e-posta, IBAN, vergi no, plaka ve web adresi kutudan çıkınca
  kendiliğinden düzelir; tutarlar yazarken binlik noktalarıyla görünür. Eski kayıtlar da çevrilmiştir. Çevrilemeyenler
  (eksik numara, yanında not olan telefon) **Veri kontrolü**nde listelenir.
- **🔎 Veri kontrolü** (yalnız yönetici): açınca eski sürümlerin hatalarından kalmış olabilecek kayıtları arar: silinmiş
  tahsilata bağlı banka hareketleri, bakiyesi ekstresini tutmayan müşteriler, depoda fazla görünen mallar, türü silinmiş
  kalemler, metresi eksik düşmüş rulo işleri. Yalnız listeler; banka hareketlerini **yeniden aç** düğmesiyle mutabakata geri
  alırsınız. Silinmiş müşterilerden kalan ad, adres ve mesaj metinlerini de sayar; **temizle** geri alınamaz.
- **Cari Yaşlandırma:** borçların kaç gündür ödenmediği (en eski borca göre).
- Dışa aktarma: **🖨 Yazdır / PDF** (mali rapor), **⬇ Yaşlandırma**, **Kâr-zarar**, **Stok değeri** (Excel).
  Mali rapor ve Kâr-zarar ekranda seçili dönemi (boşsa bu ayı) kapsar ve ekrandaki kâr analiziyle aynı hesabı kullanır:
  satış − satılan malın alış maliyeti + işleme geliri − giderler − yapılan indirimler. Dönemde aldığınız malzeme ayrıca bilgi olarak yazılır.

---

<a id="isletmeler-agi"></a>
## 8. İşletmeler arası satış, işletme rehberi, müşteri ağı

Bu özellikleri sistem sahibi işletme işletme açar; işletmenizde kapalıysa bu bölümde anlatılanlar uygulamada
görünmez.

<!-- göster: trade -->
<a id="isletmeler-arasi"></a>
### 8.1 İşletmeler arası satış ve stok paylaşımı

Menü: **🔁 İşletmeler Arası**; stok kartında **İşletmeye sat**. Ekranın dört bölümü:

| Bölüm | Ne yapar |
| --- | --- |
| **📄 Belgeler** | Sattıklarınız, aldıklarınız ve **onay bekleyenler** (menüde sayı rozeti). Karşı tarafın teklifini **Onayla / Reddet**, kendi teklifinizi **Geri çek**; tamamlanmış belge için **Geri al**. |
| **🛍️ Pazar yeri** | Diğer işletmelerin sizinle paylaştığı "bende var" stokları; kalemi talebe ekleyip alım talebi gönderirsiniz. |
| **📣 Bende var** | Kendi stoğunuzdan neyin listeleneceği: tek kalem, ürün türü ya da bir malzeme türünün tamamı; herkese açık ya da yalnız yetki verdiklerinize. **Tümünü kapat** bütün paylaşımı durdurur. |
| **🤝 Yetkiler** | İşletme başına **işlemlerini otomatik onayla**, **stoğumu görebilsin** ya da **engelle**; süreli ya da süresiz. Yalnız işletme yöneticisi değiştirir. |

- Karşı işletme onaylayana kadar belge **"onay bekliyor"** kalır; iki tarafta da stok ya da cari değişmez.
- Onaylanınca: satan işletmede alıcı işletme adına açılan cariye **satış** (stok düşer, borç yazılır); alan
  işletmede satan işletme adına açılan tedarikçiden **alış** (malzeme stoğa girer, alış fiyatı maliyet olur, tutar
  tedarikçi hesabına borç yazılır; ödeyince **Satın Alma › Tedarikçi**'de **Ödeme yap** deyin).
- Reddedilirse hiçbir kayıt oluşmaz. Kendi şubeleriniz arasındaki ve otomatik onay yetkisi verilmiş işlemler hemen
  tamamlanır. Belge `DA-YYYY-NNNN` numarası alır.
- **Gizlilik:** pazar yerinde maliyet, alış ve müşteri bilgisi yoktur; engellediğiniz işletme sizi göremez.
- **Benzer ürün türleri:** yeni ürün türü açarken başka işletmelerin kataloğundaki aynı özellikli türler önerilir
  (kim olduğu gösterilmez); **Bunu kullan** formu doldurur.
<!-- /göster -->

<!-- göster: directory -->
<a id="isletme-rehberi"></a>
### 8.2 İşletme rehberi

Menü: **🧭 Rehber**. "1300×900'ü kesebilen fiber lazer kimde?" sorusunun cevabı:

- **İşletmeler:** ad / iş kolu araması, il → ilçe, iş kolu çipleri, makine türü, *en az şu ebat*.
- **Makine ara:** ebada ve türe uyan makineler, sahibi işletmeyle.
- Kartta telefon, WhatsApp, e-posta, web sitesi, adres. Aynı il/ilçedekiler önce gelir.
- Siz de görünmek için **İşletme Profili**'nde *Diğer işletmelerin rehberinde görünsün* işaretli olmalı; iş kolunuzu
  ve makinelerinizi (tür + ebat) ekleyin.
<!-- /göster -->

<!-- göster: network -->
<a id="musteri-agi"></a>
### 8.3 Müşteri ve borç ağı

**İşletme Profili** ekranında iki ayrı anahtar:

- **Müşteri bilgi ağı:** aynı telefonla müşteri kaydeden başka işletmelere ad ve iletişim bilgisi önerilir; siz de
  onlarınkini görürsünüz. Bakiye, not ve fiyat asla paylaşılmaz.
- **Borç uyarı ağı:** borçlu müşteriniz başka işletmede aynı telefonla kaydedilirken o işletmeye "şu işletmeye borcu
  var, X gündür" uyarısı çıkar — **tutar gösterilmez**. Karşılıklıdır: kapatırsanız siz de başkalarının
  uyarılarını görmezsiniz.

Telefon numarası farklı yazılsa da (`0532 …`, `+90 532 …`) aynı numara sayılır.
<!-- /göster -->

<a id="vitrin"></a>
### 8.4 Profil ve vitrin: herkese açık işletme sayfası

Menü: **🪪 İşletme Profili › Vitrin** bölümü (yalnız **işletme yöneticisi** görür ve değiştirir; çalışan göremez).
Vitrin **herkese açık** bir sayfadır: müşteriler ve diğer işletmeler oturum açmadan **/vitrin** adresinde işletmeleri
il/ilçe/iş kolu ve arama ile bulur, sizin sayfanız **/i/kisa-adiniz** adresinde açılır.

- **Görünürlük:** *Profil herkese açık* anahtarı **kapalı** başlar; siz açana kadar kimse göremez. Her şube (alt işletme)
  kendi profilini ayrı yönetir (üstteki dükkân seçiciyle şubeyi seçin).
- **Neler görünür:** işletme adı, onaylı logo, kısa tanıtım, iş kolları (İşletme Profili'nden), il/ilçe, çalışma saatleri,
  en çok 6 fotoğraf (JPG/PNG/WebP, 3 MB'a kadar), puan ve yorumlar. **Telefon, WhatsApp ve web sitesi** için hangisinin
  görüneceğini siz işaretlersiniz; işaretlemediğiniz bilgi hiçbir yerden okunamaz. Cari, fiyat ve stok bilgisi **asla** yayımlanmaz.
- **Kısa ad:** işletme adından otomatik üretilir (Türkçe harfler dönüştürülür); isterseniz değiştirebilirsiniz.
  Başka bir işletme aynı kısa adı kullanıyorsa kabul edilmez.
- **Moderasyon:** tanıtım ve fotoğraflar yayın öncesi onaya girmez; uygunsuz içeriği sistem sahibi yayından kaldırabilir.
  Profilinizi kaldırırsa yeniden açamazsınız. Kiralama süresi biten işletme vitrinde görünmez.

**Vitrinden teklif isteği**

- *Vitrinden teklif isteği alayım* kutusu **kapalı** başlar. Açıp kaydedince sayfanızdaki fiyat hesaplayıcının altında
  **📝 Teklif iste** düğmesi çıkar (Hizmetler ekranında en az bir hizmet **Vitrine koy** ile işaretli olmalı).
- Kişi hizmeti, ölçüyü ve miktarı seçer, adını ve telefonunu yazar, isterse not ekler. Üye olması gerekmez.
- İstek **Gelen talepler** ekranına **🪪 vitrinden** etiketiyle düşer; kişinin gördüğü tahmini tutar da yazılıdır.
  **Teklif taslağına çevir** deyince müşteri, hizmet, ölçü ve miktar dolu gelir; fiyat hizmetin bugünkü kademesinden
  yazılır (ölçü yazılmadıysa boş kalır). Fiyatı kontrol edip siz gönderirsiniz, kendiliğinden teklif gitmez.
  Reddederseniz kişiye haber verilmez. Açılan teklifi silerseniz talepte **Teklifi silindi** yazar, yeniden çevirebilirsiniz.
- İstek gelince ekranda **Vitrinden teklif isteği** bildirimi çıkar (en geç bir dakika içinde; program kapalıysa açtığınızda),
  **Aç** deyince talepler açılır. Telegram bağlıysa satış konusuna da kısa bir mesaj düşer; mesajda hizmet, miktar ve
  tahmini tutar yazar, kişinin adı ve numarası yazmaz.
- Aynı numaradan en çok 3 isteğiniz yanıt bekleyebilir; aynı bağlantıdan art arda gönderilen istekler durdurulur.
  Numaranın gerçekten o kişinin olduğunu program denetleyemez; arayarak doğrulayın.

**Yorum ve puan**

- Yorum yapabilenler: **müşteri hesapları** ve **başka işletmeler** (işletme yöneticisi, işletme adına). 1-5 yıldız ve en çok
  1000 karakterlik metin. Aynı yazar aynı işletmeye **tek** yorum yazar, sonradan düzenleyebilir ya da silebilir.
  Kendi işletmenize ya da şubenize yorum yazılamaz.
- **Doğrulanmış** rozeti: yazar ile işletme arasında gerçek bir teklif, satış ya da işletmeler arası alım/satım kaydı varsa görünür.
- İki ayar sizindir: *İşletmem yorum alsın* (öntanımlı açık) ve *İşletmem başka işletmelere yorum yapabilsin* (öntanımlı açık).
  Sistem sahibi yorum özelliğini tümden kapatabilir.
- Gelen yorumlara **tek bir yanıt** yazabilirsiniz (sonradan değiştirebilirsiniz). Haksız ya da uygunsuz yorumu **Şikâyet et**
  ile bildirin: sistem sahibinin kuyruğuna düşer, o gizler ya da uygun bulursa bırakır. Yorumlar yayın öncesi onaylanmaz
  (kullanıcı içeriğidir; bildirim üzerine kaldırılır); yazarken kısa bir uyarı gösterilir.
- Kötüye kullanımı önlemek için hesabı **24 saatten yeni** olanlar yorum yazamaz ve bir hesap günde en çok 5 yeni yorum yazar.
- Listede sıralama **öne çıkanlar → puan** şeklindedir; puan, az yorumlu işletme tek 5 yıldızla tepeye çıkmasın diye
  ortalamaya yaklaştırılarak (Bayes) hesaplanır.

**Öne çıkarma**

- Her şube için aynı anda **1** öğe öne çıkarılabilir (öntanımlı; sistem sahibi paketten ya da işletmeye özel değiştirir).
  Öğe, profilinizin kendisi ya da başlık + görsel + kısa metinli bir duyuru/ürün kartıdır; isterseniz bitiş tarihi koyarsınız.
  Hak dolunca sistem "Öne çıkarma hakkınız dolu (1/1)" der; mevcut öğeyi kaldırarak yenisini ekleyebilirsiniz.
- Öne çıkan işletmeler **/vitrin** listesinin başında ve "Öne çıkanlar" şeridinde görünür. Sistem sahibi uygunsuz öğeyi kaldırabilir.
- **Müşteri hesapları** panellerindeki **Vitrin** bağlantısıyla işletmeleri gezer, yorum yazar ve düzenler.
- Vitrin yalnız **merkez** sunucuda çalışır (yerel sunucuda açılmaz).

---

<a id="cevrimdisi"></a>
## 9. İnternet kesilince: çevrimdışı çalışma ve yerel sunucu

**Tarayıcıda (her kurulumda):** sunucuya ulaşılamazken üstte sarı **"Çevrimdışı — son kaydedilen veriler
gösteriliyor"** şeridi çıkar. Ekranlar son verilerle açılır; müşteri, tahsilat, teklif, satış, iş, gider, satın
alma ve stok girişi **bu cihazda sıraya alınır**. Bağlantı gelince sırasıyla ve her biri **yalnız bir kez**
gönderilir; tahsilat, satış ya da biten iş gönderildiği değil **yapıldığı güne** yazılır. Şeride dokununca sıradaki işlemler görünür: *Sırada*, *Bekletiliyor*, *Reddedildi*. Reddedileni
düzeltip yeniden deneyebilir ya da silebilirsiniz.

> Çevrimdışıyken o tarayıcıyı ve cihazı kapatmayın / verilerini silmeyin: sıradaki işlemler o cihazda durur.

**Dükkânda yerel sunucu (isteğe bağlı):** dükkândaki bir bilgisayar merkezin kopyasını tutar. Arayüz ona bağlıyken
internet ya da merkez sunucu gitse bile **iş durmaz**: satış, stok düşümü, cari, teklif yerelde gerçek kurallarla
yapılır; bağlantı gelince merkeze aktarılır, teklif numaraları korunur.

- Üstte **🖥️ Yerel sunucu** şeridi merkez bağlantısını ve bekleyen işlem sayısını gösterir.
- **Eşitleme** ekranı: merkezin kabul etmediği işlem (ör. aynı tabaka o arada başka yerde satılmış) için
  **Yeniden dene** ya da **Vazgeç**.
- Ekip ve dükkân yönetimi, yedek, Telegram ayarı ve işletmeler arası satış yerel sunucuda yapılmaz; merkezde yapılır.

<!-- göster: sahip -->
Yerel sunucu anahtarları **Ayarlar › Yerel sunucular (çevrimdışı çalışma)** bölümünden yönetilir: her yerel sunucu
için ad, hizmet ettiği dükkânlar, son görülme ve gecikme.
<!-- /göster -->

---

<a id="telegram"></a>
## 10. Telegram bildirimleri

**Ayarlar › Telegram**:

1. Sistem botunu Telegram grubunuza ekleyin.
2. Grupta `/idx` yazın; bot grubun kimliğini söyler (ör. `-1001234567890`).
3. Kimliği **Bu dükkânın bildirim grubu (chat id)** alanına yapıştırıp kaydedin. Bot grupta mı diye kontrol edilir.

**📬 Hangi bildirim nereye gitsin?** Her konu (satışlar, tahsilat, kritik stok, borç hatırlatma, sabah özeti …)
bildirim grubuna, *Başka grup*a gidebilir ya da *Kapalı* olabilir; her satırda deneme düğmesi vardır.

**☀️ Sabah özeti** (*Ayarlar › Sabah özeti*): her sabah Telegram'a söz verdiğiniz günü geçen işler (kaç gün
geciktiğiyle), bugün yetişecek işler, vadesi geçen ve 7 gün içinde gelen
tedarikçi ödemeleri, bekleyen işler, gereken plakalar ve stok durumu, azalan stok, işe dönüşmemiş
onaylı teklifler. Uzun listeler kısaltılır ve kalanı sayıyla yazılır.

**Çalışanın botu kullanması:** *Ekip* ekranında çalışanın **Telegram kullanıcı kimliği** yazılırsa bot ona yalnız
üye olduğu dükkânları, o dükkândaki izinleriyle gösterir. Bot menüsü için grupta `/menu`.

**Bildirim geçmişi** (*Ayarlar › Bildirim geçmişi*): gönderilen son bildirimler ve sonuçları.

<!-- göster: corel -->
**Corel ve klasörler** konusu: dükkân bilgisayarı bir teklifin klasörlerini açınca, sorun bildirince ve bağlantısı
kesilip gelince haber verir.
<!-- /göster -->

---

<a id="yeni"></a>
## 11. Yeni özellikler ve yakında gelecekler

<a id="yeni-paketler"></a>
### 11.1 Paketler ve limitler

Sistem sahibi işletmenize bir **paket** atar. Paket üç hakkı belirler: **çalışan**, **cihaz** ve **şube** sayısı.
Paket ve sistem sahibinin işletmenize özel verdiği değer yoksa öntanımlı haklar: 1 şube, 1 çalışan, 2 cihazdır.

- **Çalışan:** ana dükkân ve şubelerindeki etkin hesaplar sayılır; **hesap sahibi (ilk yönetici) sayılmaz**. Pasife alınan
  hesap sayılmaz, ama yeniden açmak hak harcar.
- **Cihaz:** işletmenizin bütün kullanıcılarının **aynı anda açık** oturumları sayılır.
- **Şube:** ana dükkâna bağlı ek şubeler; ana dükkânın kendisi sayılmaz.
- Kalan haklarınızı **Ekip** ekranındaki **Haklarınız** kartında (paket adı, kullanım ve "kaç hak kaldı") görürsünüz.
  Yönetici aynı kartta **Yeni şube (alt işletme)** adını yazıp **Şube aç** der.
- **Stok, bekleyen teklif ve cari** hakları da vardır (öntanımlı: 50 aktif stok kalemi, 2 bekleyen teklif, 50 aktif cari). Haklarınız kartında
  "Stok 12/50 · Bekleyen teklif 1/2 · Cari 30/50" görünür. Bekleyen teklif = taslak ya da gönderilmiş ve süresi geçmemiş teklif
  (kabul/ret edilen sayılmaz); aktif cari = silinmemiş, anonimleştirilmemiş müşteri. Hak dolunca ilgili ekleme ekranında
  sebep ve çözüm yazar (kalemi silin, teklifi sonuçlandırın, cariyi silin ya da paket yükseltin).
- **Vitrinde öne çıkarma** hakkı **şube başınadır** (öntanımlı 1): her şube kendi hakkını kullanır, toplamı paylaşmaz.
  Kalan hakkınız *İşletme Profili › Vitrin* bölümünde görünür (bkz. 8.4).
- **Fiyat stratejisi** hakkı (öntanımlı 1) ana dükkân ve şubelerin toplamıdır; başka işletmeden aldığınız kopya da sayılır.
  Hak sonradan düşerse fazlası silinmez, yalnız yenisi oluşturulamaz.
- Bu hakları yalnız **sistem sahibi** değiştirir (Platform › Lisans); işletme yöneticisi de değiştiremez.
- Hak dolunca yeni çalışan/şube eklenmez ve sistem sebebini yazar. **Var olan kayıtlar silinmez ya da pasifleşmez**;
  yalnız yeni ekleme engellenir.

<a id="yeni-cihazlar"></a>
### 11.2 Cihaz oturumları

Her girişiniz bir **cihaz oturumu**dur. Açık oturumlarınızı kullanıcı menüsündeki **💻 Cihazlarım** ekranında görürsünüz
(cihaz adı, IP, son görülme, "bu cihaz" rozeti); bir diğer cihazı **Oturumu kapat** ile düşürebilirsiniz. Yönetici,
Ekip ekranındaki Haklarınız kartında işletmenin tüm açık oturumlarını görür ve kapatabilir.

Cihaz hakkı doluyken giriş yaparsanız sistem durmaz: giriş ekranında **Kapatılacak oturumları seçin** listesi çıkar;
bir ya da birkaç oturumu işaretleyip **Seçilenleri kapat ve giriş yap**'a basarsınız (parolanız doğru olmalıdır).
Çıkış yapmadan tarayıcıyı kapatmak oturumu açık bırakır; oturum süresi (öntanımlı 30 gün) dolana ya da siz kapatana
kadar hakkınızı harcar, o yüzden işiniz bitince **Çıkış** yapın. Birden çok işletmeye üye iseniz her işletmenin cihaz
hakkı ayrı sayılır.

<a id="yeni-onay"></a>
### 11.3 Sistem sahibi onayı gereken değişiklikler

Bazı değişiklikler **hemen uygulanmaz**; talep olarak sistem sahibine gider. Onaylanana dek **eski bilgi** görünür.

| Değişiklik | Onay gerekir mi? |
|------------|------------------|
| *İşletme Profili*: işletme adı, unvan, yetkili, telefon, e-posta, web sitesi, il, ilçe, adres, açıklama | Evet |
| *Ayarlar › İşletme bilgileri*: işletme adı, adres, telefon, vergi no | Evet |
| **Logo** yükleme ya da kaldırma (*İşletme Profili › Logo*) | Evet |
| Malzeme türü ekleme, adını değiştirme, silme (iki katalog kipinde de) | Evet |
| **Ayrıntılı** katalog kipinde ürün türü ekleme, düzenleme, pasife alma, silme, birleştirme | Evet |
| Rehberde görünme, paylaşım tercihleri, iş kolu etiketleri, katalog kipi | Hayır, anında |
| **Basit** katalog kipinde, var olan malzeme türünün altına ürün türü | Hayır, anında |

- Bekleyen değişiklik olan ekranda **Onay bekleyen değişiklik var** bandı çıkar.
- **İşletme Profili › Taleplerim** kartında taleplerin durumunu, ret nedenini/notunu görür, bekleyeni **Geri çek** ile
  iptal edersiniz (geri çekilen hiçbir şeyi değiştirmez). Yönetici hepsini, çalışan yalnız kendi açtığını görür.
- **Logo:** PNG, JPEG ya da WebP seçersiniz; uygulama onu 512×512 şeffaf PNG'ye çevirir (en çok 2 MB; SVG kabul edilmez).
  Onaylanınca teklif, satış, işleme ve ekstre belgelerinin başlığında görünür; onay bekleyen logoyu yalnız siz önizlersiniz.
- Ayrıntılı kipte tür eksik olduğu için bir stok girişi durursa kalem onaydan önce **stoksuz (adla)** sürdürülebilir;
  stok girişini onaydan sonra tekrarlarsınız.
- Bu işler merkezde yapılır; yerel sunucuda çevrimdışıyken talep açılmaz.
- Sistem sahibi **Platform › Onaylar** bölümünde farkı görür; onaylar ya da (not yazarak) reddeder. Onay
  anında veri bu arada değişmişse çakışma uyarısı çıkar ve **yine de uygula** ya da ret seçilir. Sistem sahibi kendi
  değişikliklerini onaysız, anında yapar.

<a id="yeni-musteri-kaydi"></a>
### 11.4 Müşteri hesabı ve teklif talebi

Tabela sektörü dışından bir müşteri (kafe, esnaf, şirket) **Kayıt** sayfasında **Müşteriyim**'i seçip hesap açar
(telefon ve aydınlatma metnini okuduğunu onaylaması gerekir; talebin seçtiği işletmeye iletilmesi hizmetin gereğidir,
ayrıca açık rıza istenmez). Sistem sahibi kaydı açık, onaylı ya da kapalı tutabilir.
Müşteri hesabı bir işletme değildir: dükkân açılmaz, işletme ekranlarını görmez.

**Müşteri tarafı (Müşteri paneli):** *Taleplerim* (**+ Teklif iste**: ne istediği, ölçü, adet, malzeme tercihi, en çok
5 fotoğraf/PDF), *Tekliflerim* (kendisine **gönderilmiş** teklifler; **✓ Onayla**, **✕ Reddet**, **Revizyon iste**),
*Siparişlerim*, *Hesaplarım* (davet koduyla cari hesaba bağlanma, bakiye ve ekstre; işletme açtıysa **📦 Malzemem**),
*Profilim*.

**Sizin tarafınız:**
1. Menüdeki **Gelen talepler** ekranı (rozet yeni talep sayısını gösterir). *Talepler* sekmesinde talebi açın;
   **Teklif taslağına çevir** müşteri kaydını telefonla eşleştirir (yoksa yeni açar) ve teklif taslağı oluşturur.
   İstemezseniz **Reddet**; ret notu müşteriye görünür.
2. Teklifi her zamanki gibi hazırlayıp gönderin ([Teklif](#teklif)). Müşteri onaylar, reddeder ya da revizyon ister;
   yanıtlar *Teklif yanıtları* sekmesinde görünür. Revizyonda teklifi düzenleyip yeniden gönderirsiniz.
3. Müşterinin cari/ekstresini görmesi için *Hesap bağlama* sekmesinden cari kaydı için **Davet kodu üret** (8 hane, 7 gün,
   tek kullanımlık) ya da müşterinin bağlanma isteğini onaylayın. Bağı istediğiniz an kaldırabilirsiniz.
4. Müşterinin sizde duran malzemesini de görmesini isterseniz *Hesap bağlama*'daki bağın altından ya da
   *Cari › 📦 Malzemesi*'nden **Müşteri kendi panelinde malzemesini görsün** kutusunu işaretleyin. Tutar ve başka
   müşterilerin adı görünmez; bağ kaldırılınca bu da kapanır.

Müşteri **maliyet, alış fiyatı, tedarikçi, kâr ve iç notları asla görmez**; yalnız kendisine yazdığınız tutarları görür.
Bu ekran işletmenizde *müşteri talepleri* özelliği açıksa görünür; göremiyorsanız sistem sahibine sorun.

<a id="gelismis-mali"></a>
### 11.5 Gelişmiş mali özellikler (isteğe bağlı)

KDV/tevkifat, resmî biçimli belge numarası (SAT-2026-000123, ALS-…), kredi limiti, çek/senet portföyü, taksit planı ve
e-Fatura taslağı **varsayılan olarak kapalıdır** ve ekranlarda görünmez; kapalıyken sistem eskisi gibi, yalnız stok ve
ödeme notu aracı olarak çalışır. Sistem sahibi bunları **Platform** ekranından tüm işletmeler için ya da işletme
işletme açabilir. Açılınca: *Ayarlar › Gelişmiş mali ayarlar* (KDV, varsayılan vade), müşteri kartında *Kredi limiti*,
menüde *Çek/Senet* ve belgelerde numara görünür. Kapatınca girilmiş veriler **silinmez**; yalnız görünürlük ve
kullanım kapanır, yeniden açınca kaldığı yerden sürer. Bu özellikler de muhasebe ya da fatura değildir; ayrıntı için
sistem sahibine sorun.

<a id="yeni-uyum"></a>
### 11.6 Uyum: denetim kaydı, veri dışa aktarma, müşteri anonimleştirme

- **Hareket geçmişi** (menü, yönetici): giriş, silme, ayar, yetki ve tahsilat gibi kritik işlemlerin kimin tarafından
  ne zaman yapıldığını gösterir. Yönetici, ekibindeki kişilerin programa ne zaman girdiğini de görür. *Kayıt türü* kutusuna "Müşteri", "Teklif" gibi yazıp süzebilirsiniz. Kayıtlar
  değiştirilemez, iki yıl saklanır. Bir yıldan eskiler sıkıştırılmış arşive geçer: aramada çıkmaz, sayfanın altındaki
  *Bir yıldan eski kayıtlar* bölümünden ay ay indirip Excel'de açarsınız.
- **Veri ve Gizlilik** (menü): kendi hesap verinizi dışa aktarırsınız; yöneticiler işletmenin tüm verisini JSON olarak
  (ya da tablo tablo CSV) indirir. Düzenli yedek için bunu kullanın.
- **Görseller ve yedek** (sistem sahibi): *Yedek indir* ile aldığınız dosyada görseller ve ekler de vardır. Sunucudaki gece
  yedeklerini elle kopyalıyorsanız yanlarındaki `dosyalar` klasörünü de alın.
- **Yedeğe dönmek** (sistem sahibi): *Ayarlar › Veritabanı yedekleme*'de dosya seçin ya da sunucudaki yedeğin yanındaki
  *Geri yükle*'ye basın. Önce şu anki verilerinizin yedeği alınır. Kayıtlar tek tek sayılır; yedekten bir kayıt bile
  eksikse ya da işlem yarıda kesilirse hiçbir şey değişmez. Bitince kaç kaydın geldiği yazar.
- **Yedek anahtarı** (sistem sahibi): Telegram'a giden şifreli yedekleri açar. Kopyası veritabanında ve kurulum klasöründeki
  `yedek-anahtari.pem` dosyasında durur. Sunucu tümden bozulursa diye bir kopyasını da başka bir yerde saklayın.
- **Müşteri anonimleştirme** (*Cari › müşteri › Sil*): hareketi olmayan müşteri silinir; satış, tahsilat ya da teklifi
  olan müşterinin kişisel bilgileri (telefon, e-posta, adres, vergi no) temizlenir, tutarlar ve defter kalır.
  Müşterinin kendi verisini isteyen talebi için *müşteri verisini dışa aktar* seçeneği vardır.
- **Yasal metinler:** Kullanım Koşulları ve KVKK Aydınlatma Metni'ni yalnız sistem sahibi yayımlar; yayımlanmamışsa
  kimseden onay istenmez. Metinler örnektir ve hukuki danışmanlık değildir.

<a id="yeni-saha"></a>
### 11.7 Saha ve üretim: dosyalar, prova onayı, aşamalar, takvim

Teklif ya da iş kartındaki **📎 Saha** düğmesi (telefonda teklif kartının **⋯** menüsünde) dört sekmeli bir pencere açar (ayrıntı: `docs/SAHA.md`):

- **Dosyalar:** tasarım görseli, ölçü fotoğrafı ya da PDF ekleyin (JPG, PNG, WebP, PDF; dosya başına en çok 5 MB).
  İşin ekini isterseniz **Müşteriye açık** işaretleyin; varsayılan gizlidir. Teklif ekleri her zaman iç kullanımdır.
- **Prova onayı:** tasarımı müşterinin onayına sunun. Her yükleme yeni bir sürüm olur (Prova 1, 2 …); önceki bekleyen sürüm geri çekilir.
  İş iptal edilirse bekleyen prova müşteriden gizlenir; işi yeniden sıraya alınca geri gelir.
  Müşteri provayı panelinden ya da portal bağlantısından görür; **onaylar** ya da **düzeltme notu** yazar. Onayın zamanı ve IP adresi kaydedilir;
  yanıt işletmenin Telegram grubuna da düşer.
- **Aşama** (işlerde): tasarım → onay → üretim → montaj → teslim. **İş panosu**ndan (menüde *Pano*) düğmeyle ilerletilir; aşama listesini
  *Ayarlar* yetkisi olan kişi *Aşamaları düzenle* ile değiştirir. Müşteri panelinde ve portalda yalnız aşamanın **adı** görünür.
  Aşama, üretim durumundan (bekliyor / işleniyor / tamamlandı) bağımsızdır; stok ve cariyi etkilemez.
- **Randevular:** keşif, montaj ve teslim randevusu; tarih-saat, süre, adres, atanan çalışanlar, not. **Takvim** (menüde *Takvim*) hafta ve gün
  görünümü verir; **Bugünkü işlerim** sekmesi çalışanın o günkü randevularını listeler. Aynı çalışana aynı saatte iki randevu verilirse uyarı çıkar
  (kayıt engellenmez). Çalışan yalnız kendisine atanan randevunun zamanını, notunu ve durumunu düzenler; atamayı ve silmeyi yönetici yapar.

Dosya ve prova içeriği yalnız merkez sunucudadır; yerel sunucuda (internet yokken) dosya yüklenemez, aşama ve randevu çalışır.

<a id="yeni-bildirim"></a>
### 11.8 Müşteri bildirimleri (e-posta ve WhatsApp)

**Ne işe yarar?** Müşteriye teklif, iş ve randevu aşamalarını, ödeme alındığını ve vadesi yaklaşan/geçen borcu e-posta ya da WhatsApp ile otomatik bildirir.
Bildirim türleri: teklif gönderildi/kabul edildi; iş kuyruğa alındı/başladı/aşama değişti/hazır/teslim edildi; randevu oluştu/hatırlatma/değişti/iptal (silinen ya da iptal edilen işin randevusu hatırlatılmaz); ödeme alındı (finansal değer taşımaz, yalnız bilgi); borç vadesi yaklaşıyor/geçti.

**Kurulum (yalnız işletme yöneticisi):** Ayarlar › **Müşteri bildirimleri**. Her tür × kanal için anahtar vardır; **hepsi başta kapalıdır**. Metin şablonunu değiştirebilir,
`{musteri} {isletme} {is_no} {durum} {tarih} {tutar} {takip_linki}` değişkenlerini kullanabilir ve **Örnek gönder** ile kendi adresinize deneme iletisi yollayabilirsiniz.
Çalışan (yetkisi olsa bile) bu ayarları değiştiremez. WhatsApp için sistem kimliği yoksa kendi kimliğinizi (numara kimliği + jeton) girebilirsiniz; jeton şifreli saklanır ve bir daha gösterilmez.

**Yalnız işlemsel mesajlar:** Sistem kampanya/reklam/toplu duyuru göndermez; yalnız müşterinin siparişiyle ilgili bilgi verir. Ticari ileti (İYS) kapsamına giren mesaj göndermeyin.

**Vazgeçme:** Müşteri kaydında (Düzenle) ve müşteri hesabında (Profilim) e-posta/WhatsApp ayrı ayrı kapatılabilir. Her iletide imzalı bir "bildirimleri durdur" bağlantısı vardır.

**Gönderim günlüğü:** Her ileti kayda geçer (alıcı maskeli). Başarısız olan en çok 3 kez yeniden denenir. Telefon/e-posta yoksa, müşteri vazgeçtiyse, kimlik yoksa ya da günlük limit dolduysa "atlandı" görünür.
Aynı olay için aynı müşteriye iki kez ileti gitmez.

**WhatsApp ile bildir düğmesi:** Teklif ve iş kartlarındaki düğme (telefonda teklif kartının **⋯** menüsünde), hazır metinle WhatsApp'ı açar; otomatik gönderim kapalı olsa bile çalışır, mesajı siz gönderirsiniz.

**Kurulum sihirbazı ne zaman kendiliğinden açılır?** Yalnız işletme yöneticisine, işletme hesabı **14 günden yeniyse**, kurulum tamamlanmamış/ertelenmemişse ve **"Bir daha gösterme"** seçilmemişse (hem sunucuda hem bu cihazda).
14 günden eski hesapta kendiliğinden hiç açılmaz; yalnız siz tıklarsanız (Ayarlar › Kurulum sihirbazı) açılır.

<a id="isletme-sahibi"></a>
### 11.8.1 İşletme sahibi ve birden çok işletme

- Kayıt iki adımdır: önce **sahip** (şahısta ad soyad, firmada ünvan ve yetkili kişi; telefon, e-posta), sonra **ilk işletme**. İkisi birlikte kaydedilir. Kimlik ya da vergi numarası istenmez.
- Üstteki işletme adına dokununca liste **İşletmelerim** ve **Çalıştığım işletmeler** diye ayrılır. Sistem sahibi burada yalnız kendi işletmelerini görür; diğerlerine Platform ekranından girer.
- Sahip aynı listeden **+ Yeni işletme ekle** diyebilir. Sahip onaylıysa, işletmelerinden hiçbiri askıda ya da süresi dolmuş değilse ve paketin şube hakkı yetiyorsa hemen açılır; değilse onaya gider. Yeni işletme ilk işletmenin paketini ve bitiş gününü alır.

<a id="olay-bildirimi"></a>
### 11.8.2 Bana gelen bildirimler (🔔 ve telefon)

Müşteri teklifi **açınca** (ilk açılış ve teklif değiştikten sonraki ilk açılış), **onaylayınca**, **değişiklik isteyince**, **reddedince**, **not yazınca** ya da teklif
yanıtsız kalınca üstteki **🔔** kutusuna düşer; sayı okunmamışları gösterir. Bildirime dokununca ilgili teklif açılır.

- **Telefonun bildirim çubuğu:** 🔔 kutusunda ya da *Ayarlar › Bana gelen bildirimler*'de **Bu cihazda telefon bildirimi › Aç** deyin ve izin verin. Uygulama kapalıyken de gelir.
  iPhone'da önce *Paylaş › Ana Ekrana Ekle* deyip uygulamayı oradan açmanız gerekir. Yalnız https adreste çalışır. Çıkış yapınca o cihaza bildirim gitmez.
- **Aç/kapat:** *Ayarlar › Bana gelen bildirimler*'de her olay için **Uygulama** ve **Telegram** ayrı seçilir.
- Teklif kartında **son görüntüleme** zamanı yazar; üstüne gelince kaç kez açıldığı görünür. **Önizle** ile kendi açışınız sayılmaz.
- Teklifler sayfasının üstündeki toplamın **dönemini** ve **hangi toplam** olduğunu seçebilirsiniz; seçim o cihazda kalır.

<!-- göster: sahip -->
<a id="platform-paneli"></a>
### 11.8.3 Platform paneli (sistem sahibi)

Soldaki menüde **Genel bakış, Sahipler, İşletmeler, Onaylar, Paketler** ve altında **Sistem** ayarları vardır. Telefonda önce liste gelir.

- **Genel bakış** sizi bekleyenleri, şu an çevrimiçi işletmeleri ve süresi bitmek üzere olanları gösterir. Çevrimiçi (yeşil nokta), ekibinden birinin son 20 dakikada programı kullandığı anlamına gelir.
- **Sahipler** kişi ve firmaların telefon, e-posta ve işletmelerini tutar. "Bakılmadı" yazanlar var olan işletmelerden kendiliğinden oluşturulmuştur: bilgiyi düzeltip onaylayın, aynı kişinin iki kaydı varsa birleştirin.
- **İşletmeler** listesinde sahip, paket, kalan süre, son giriş ve son işlem görünür. Bir işletmeye dokununca bilgileri, sahibi, kullanıcıları, paketi ve limitleri, özellikleri ve açık cihazları tek sayfadan düzenlenir.
- **İşletmeye gir**, programı o işletmeyle açar; stok, teklif, cari gibi bütün kayıtlarını düzeltebilirsiniz. Üstte turuncu bir şerit durur, yaptıklarınızın kaydı tutulur. İşiniz bitince **Panele dön**.
- **Pasife al**: ekibi giremez, verisi durur, tek dokunuşla geri açılır.
- **İşletmeyi sil**: işletmenin adını yazmanız istenir. İşletme ve şubeleri hemen kapanır. 30 gün boyunca **Silinen** süzgecinden **Geri al** ile dönebilirsiniz. Sonra yedek alınır ve kayıtları kalıcı silinir; yedek alınamazsa silme yapılmaz.
<!-- /göster -->

<a id="yeni-yakinda"></a>
### 11.9 Yakında gelecekler

- Henüz planlanmış ek bir özellik duyurusu yok; gelişmeler burada yazılır.

---

<a id="sss"></a>
## 12. Sık sorulan sorular ve sorun giderme

**Teklif kaydedildi ama stok düşmedi, müşteriye borç yazılmadı.**
Doğru: teklif yalnız hesaptır. Önce **Kabul**, sonra **Satış/İşlemeye Dönüştür**. İşleme ve hizmet kalemlerinin
borcu ise iş **Kuyruk**ta tamamlanınca yazılır ([Akış](#teklif-akisi)).

**"Teklif Oluştur" düğmesi pasif.**
Altında nedeni yazar: alıcı müşteri seçilmemiş, kalem yok, bir kalemde malzeme/hizmet seçilmemiş (serbest kalemde
ad yazılmamış) ya da farklı sahiplerin malları aynı teklifte.

**Teklifi değiştiremiyorum, "Düzenle" yok.**
Kabul edilmiş ya da dönüştürülmüş teklif değiştirilemez ([Revizyon](#revizyon)). Dönüştürülmüşse teklifi silip
yeniden hazırlayın; silme stok ve cariyi geri alır.

**Satış fiyatı gelmiyor ("Bu malzemenin fiyatı yok").**
Malzemenin perakende fiyatı ve uyan fiyat çatısı yok. **💰 Fiyat ekle** ya da **Fiyat Çatıları**'nda bu türe çatı
açın. Çatı dövizliyse ve kur yoksa da öneri yapılamaz ([Fiyat çatıları](#fiyat-catilari)).

**m² tutarı yanlış görünüyor.**
Birim fiyat m² başınadır, tabaka başına değil. En ve boy **milimetre** girilir (1 m = 1000 mm). Tabaka fiyatını
biliyorsanız m² fiyatına çevirin: 1500×3050 tabaka = 4,575 m²; tabaka 1.830 TL ise m² = 400 TL.

**Aynı tabakadan stok iki kez düştü.**
Tabaka hem satış hem işleme kalemine eklenmiş olabilir ([açıklama](#ayni-tabaka)). Teklifi silip kesimi hizmet
kalemiyle yeniden hazırlayın ya da tabakanın ebadını *Stok › Düzenle* ile düzeltin.

**Stokta tabaka görünmüyor.**
Süzgeçleri temizleyin; tabakanın son parçası kullanıldıysa stoktan kalkmıştır (yeniden girmek için *Stok › + Yeni
stok kalemi*). Müşteri malıysa *Sahip* süzgecinde o müşteriyi seçin.

**Müşterinin malzemeleri teklifte "Müşterinin malzemeleri" listesinde yok.**
Malzeme stoğa **Sahiplik: Müşteriye ait** seçilerek girilmeli; işletme stoğu olarak girildiyse stokta toplu seçimle
**Sahiplik aktar** kullanın.

**Kapora aldım, bakiye eksi görünüyor.**
Doğru: eksi bakiye müşterinin size alacağıdır. İş dönüştürülüp tamamlandıkça borç yazılır ve bakiye kapanır
([Kapora](#kapora)).

**Nakit tahsilatta çalışanı seçemiyorum.**
Listede yalnız bu dükkânın ekibi çıkar; kişi **Ekip** ekranından bu dükkâna eklenmeli.

**PDF açılmıyor.**
Tarayıcı açılır pencereyi engellemiş olabilir; adres çubuğundaki uyarıdan izin verin. Ekstre PDF'i alınamazsa
pencerede nedeni yazar; *Tekrar dene* ya da yazdırılabilir sayfa seçeneğini kullanın.

**"Kiralama süreniz … doldu" uyarısı.**
Hesap salt okunur: veriler duruyor, yeni kayıt girilemiyor. Sistem sahibine süre uzatması için başvurun.

**Bir menüyü göremiyorum.**
İzniniz yoktur ya da özellik işletmenizde kapalıdır. Yöneticinize **Ekip** ekranından izin vermesini söyleyin.

**İnternet gitti, girdiğim kayıtlar kaybolur mu?**
Hayır; cihazda sıraya alınır, bağlantı gelince gönderilir ([Çevrimdışı](#cevrimdisi)). Sıradaki işlemler o cihazda
durduğu için tarayıcı verilerini silmeyin.

**KDV'yi nasıl gösteririm?**
Sistem KDV hesaplamaz; fiyatların KDV dahil/hariç olduğunu teklif notuna yazın ([KDV](#indirim-kdv-doviz)).

**Teklif müşteri portalında neden yok?**
Portal bakiye, hesap hareketleri ve satış/iş belgelerini gösterir; teklifi PDF olarak gönderin
([Müşteriye gönderme](#teklif-gonderme)).

**Yanlış tahsilat girdim.**
*Tahsilat* ekranında müşterinin ödemeleri listesinde ya da *Cari › Ekstre*'de o hareketin **Geri al** düğmesi.
