# Lisanslama, paketler ve limitler

İki ayrı katman vardır (panelden yönetim için bkz. [Panelden lisans yönetimi](#panelden-lisans-yonetimi)):

1. **Kurulum lisansı** — yazılımı çalıştıran firmaya (sistem sahibi) verilen, imzalı anahtar. Kaç işletme kiralayabileceğini, süreyi ve izinli özellikleri belirler.
2. **İşletme limitleri ve paketler** — sistem sahibinin kiraladığı her işletmenin şube, çalışan ve aynı anda açık cihaz hakları.

## Limitler

Tanım tek yerde: `backend/src/common/licensing/limits.ts` (`DEFAULT_LIMITS`, `COUNT_MAIN_SHOP_AS_BRANCH`).

| Limit | Öntanımlı | Ne sayılır |
|-------|-----------|------------|
| Şube (alt işletme) | 1 | Ana dükkâna bağlı **ek** şube (`shops.parent_shop_id`). Ana dükkânın kendisi sayılmaz (sayılsaydı varsayılan 1 şube açmayı tümden kapatırdı; istenirse `COUNT_MAIN_SHOP_AS_BRANCH=true`). |
| Çalışan | 1 | Ana dükkân + şubelerindeki etkin hesaplar; **hesap sahibi hariç** (ana dükkânın ilk eklenen yöneticisi). Birden çok şubede çalışan kişi bir kez sayılır. Pasife alınan sayılmaz; yeniden açmak hak harcar. |
| Cihaz | 2 | İşletmenin bütün kullanıcılarının (hesap sahibi dahil) aynı anda açık oturumu. |
| Stok kalemi (`stockItems`) | 50 | Aktif stok kalemi = `material_plates` satırı, **silinmemiş ve `is_active`**. Tabakada her fiziksel tabaka ayrı kalemdir (5 tabaka = 5). |
| Bekleyen teklif (`pendingQuotes`) | 2 | Durumu **taslak ya da gönderildi** olan VE `valid_until` süresi geçmemiş teklif. Kabul/ret/dönüşmüş/süresi geçmiş (`expired`) sayılmaz. |
| Vitrin öne çıkarma (`showcaseFeatured`) | 1 | Vitrinde aynı anda öne çıkarılabilen öğe (profil ya da kart; süresi dolmamış, kaldırılmamış). **Şube başınadır**: diğer limitlerin tersine grup toplamına değil her dükkânın kendi sayısına uygulanır; usage'da gruptaki en çok öne çıkarılan dükkânın sayısı görünür. Dolunca 409 **`SHOWCASE_LIMIT`**. Eski imzalı işletme lisanslarında bu anahtar yoktur: eksikse geçerli sayılır, değer paketten gelir. |
| Fiyat stratejisi (`priceStrategies`) | 1 | Silinmemiş `price_strategies` satırı (kendi oluşturduğu ve paylaşılandan aldığı kopya; grup toplamı). Sütun `plans.max_price_strategies`. Dolunca 409, var olanlar düzenlenir ve uygulanır. **Sistem sahibi muaf değildir.** Eski imzalı işletme lisanslarında bu anahtar yoktur: değer paketten gelir. |
| Cari müşteri (`customers`) | 50 | Aktif cari = silinmemiş, `is_active`, **anonimleştirilmemiş** (`anonymized_at` boş). İşletmeler arası satışta açılan "dükkân carisi" de sayılır. |

Değer önceliği: **işletmeye özel değer** (`shops.limits`, yalnız sistem sahibi) → **paket** (`plans`) → `DEFAULT_LIMITS`. `null` = sınırsız. "İşletme" = ana dükkân + şubeleri; limitler grubun toplamına uygulanır, şubede ana dükkânınki geçer.

Sistem sahibi (`role=owner`) tüm limitlerden muaftır (sınırsız oturum, limiti aşan ekleme). Yerel sunucu (replika) oturumları ve Corel/runner makine istemcileri (anahtarla gelir, oturum kaydı açmaz) cihaz sayılmaz.

### Dolunca ne olur

- Çalışan/şube eklerken: **409 `LIMIT_REACHED`**, Türkçe ileti ("Çalışan hesabı limitiniz dolu (1/1) ...").
- Girişte cihaz limiti: **409 `DEVICE_LIMIT`**, gövdede `details.sessions` (kapatılabilecek oturumlar). İstemci aynı isteği `revokeSessionIds: [...]` (ya da `revokeOwnOthers: true`) ile tekrarlar; parola doğruysa seçilenler kapatılır, giriş açılır. Hatalı parola ile kapatma yapılamaz. Normal kullanıcı yalnız kendi oturumlarını, işletme yöneticisi işletmenin tüm oturumlarını kapatabilir.
- Eşzamanlı ekleme: ana dükkân satırı `SELECT ... FOR UPDATE` ile kilitlenir; sayım ve ekleme aynı işlemde yapılır (iki istek aynı son hakkı alamaz). Aynı kilit giriş (cihaz) ve şube açma için de kullanılır.
- **Var olan işletmeler kilitlenmez**: kullanım limiti zaten aşıyorsa hiçbir kayıt silinmez/pasifleşmez, yalnız yeni ekleme engellenir. Platform'da kırmızı "limit aşımı" rozeti çıkar.

### Kullanım limitleri (stok, bekleyen teklif, cari)

Üç yeni limit paketten ve işletmeye özel değerden (`shops.limits`) gelir; `null` sınırsız, **sistem sahibi muaf**. Sayım tanımları TEK yerde:
`backend/src/common/licensing/usage-sql.ts` (durumlar `PENDING_QUOTE_STATUSES`), öntanımlılar `limits.ts`. Sayım işletmenin (ana dükkân + şubeler) toplamıdır.

Dolunca **yalnız yeni ekleme** reddedilir: **409** + kod **`STOCK_LIMIT`** / **`QUOTE_LIMIT`** / **`CUSTOMER_LIMIT`** (gövde: `message` Türkçe, `details: { key, limit, used, add }`).
Mevcut kayıtlar asla silinmez/kilitlenmez; zaten aşılmışsa Platform'da "limit aşımı" rozeti çıkar. Güncelleme/silme/okuma etkilenmez.

**Limit denetim kancası (başka modüllerin kullanımı):**

```ts
// Ekleme işlemi (transaction) İÇİNDE, eklemeden hemen önce:
await this.limits.assertCanAdd(ShopContext.requireShopId(), 'stock' | 'customer' | 'quote', count = 1, manager);
```

`LimitsService.assertCanAdd(shopId, kind, count = 1, m?, actorId?)` (`modules/licensing/limits.service.ts`; LicensingModule global, enjekte etmek yeter):

- `m` (ekleme işleminin `EntityManager`'ı) verilirse **ana dükkân satırı `FOR UPDATE` kilitlenir** ve sayım kilitten sonra o işlemde yapılır: eşzamanlı iki istek aynı son hakkı alamaz. Kilit işlem bitince kalkar; bu yüzden kontrolü eklemeyle AYNI işlemde yapın.
- `m` verilmezse kilitsiz ön kontroldür (toplu girişte "ortada dolarsa yarım kalmasın" için işlem öncesi erken ret); kesin kontrolü yine yazma işleminde yapın.
- `count`: eklenecek kayıt sayısı (toplu giriş/içe aktarma/sayım düzeltmesinde tamamı birden). Limit aşılacaksa hiçbir şey yazılmadan 409 döner.
- Sistem sahibi (bağlamdaki kullanıcı ya da `actorId` `role=owner`) muaftır. Yerel sunucuda (replika) denetlenmez (aşağıda).
- Kodlar: `UsageLimitException` (HTTP 409). Yeni ekleme yolu açan HER kod çağırmalıdır.

Şu an denetlenen yollar: stok kalemi — `PlatesService.createSheets` (tekil `POST /plates`, toplu `POST /plates/batch` [ek olarak işlem öncesi toplu ön kontrol: aşırı toplu giriş hiçbir kalem yazılmadan reddedilir], satın alma tabakaları, teklif kabulünde yeni malzeme (`materializePending`), kesimden artan parça, işletmeler arası alım `ShopTransfersService.receive`); cari — `CustomersService.create` (`POST /customers`, müşteri talebinden teklife çevirme dahil) ve işletmeler arası satışta açılan dükkân carisi; bekleyen teklif — `QuotesService.create` (müşteri talebinden çevirme dahil). `ensure-template` ürün TÜRÜ açar (stok kalemi değildir), sayılmaz. Not: kesimden artan parça stoğa eklenirken limit doluysa iş tamamlanması bozulmaz, parça eklenmez (zaten loglanan "eklenemedi" yolu; elle eklenebilir).

**Yerel sunucudan yeniden oynatma (replay):** yerel sunucuda denetim yapılmaz (işletmenin yerelde işi durmasın); işlem merkeze aktarılırken merkez aynı uç üzerinden denetler. Limit doluysa merkez işlemi **reddeder**; kayıt yerelde ve giden kutusunda **"reddedildi" olarak KALIR** (kuyruk kaybı yok, `docs/SYNC.md`): limit yükseltilince/yer açılınca `POST /system/sync/outbox/:id/retry` ile yeniden denenir. Karar gerekçesi: yerelde sert ret, internet yokken yapılan gerçek işi kaybettirirdi; merkezde ret ise tek yetkili sayımı korur.

### Birden çok işletmeye üye kullanıcı

Cihaz hakkı **her işletmede ayrı** sayılır. Kullanıcı giriş yaptığında üyesi olduğu (etkin) işletmelerin **herhangi biri** doluysa giriş engellenir ve o işletmeler için kapatma listesi sunulur. Çalışan hakkı: kişi, işletmenin herhangi bir dükkânında zaten etkin üyeyse yeni hak harcamaz; ikinci işletmede çalışan sayılması o işletmenin hakkına yazılır. Askıdaki/kapalı işletmeler cihaz sayımına katılmaz (orada çalışamayan kişi diğer işletmesine girebilsin).

## Cihaz oturumları

`user_sessions`: her girişte bir kayıt (cihaz adı, IP, son görülme). Refresh token oturuma bağlıdır (`sid`); yenileme oturumu uzatır, kapatılmış oturum yenilenmez. Access token da `sid` taşır; iptal edilen oturum **önbellekli (30 sn) ama iptalde silinen** kontrolle bir sonraki istekte 401 alır. Yükseltme öncesi `sid`'siz belgeler, sürüm açıldıktan sonra yalnız access token ömrü kadar kabul edilir; refresh'te yeni oturuma çevrilir. Merkezin yerel sunucu işlemini yeniden oynatırken ürettiği iç belge `sid`'siz geçer (yalnız imzalı gizli başlıkla). `POST /auth/logout` oturumu sunucuda kapatır.

## Paketler

`plans`: kod, ad, açıklama, şube/çalışan/cihaz limiti, açık özellikler (`corel`, `network`, `directory`, `trade`), atanınca süre (gün), fiyat metni, etkin/pasif. Açılışta `deneme` ve `standard` hazır gelir; işletmelerde geçen başka `plan` adları da (kilitlenme olmasın diye) otomatik paket olarak eklenir. Atama: Platform › İşletmeler › Ayrıntı › Plan. Atanınca paketin özellikleri işletmeye uygulanır ve (tanımlıysa) kiralama bitişi paket süresi kadar ileri alınır. Kullanılan paket silinmez, pasife alınır.

## Kurulum lisansı

İmzalı anahtar: `STL1.<base64url(JSON)>.<base64url(Ed25519 imza)>`. İçerik: lisans sahibi, en çok işletme (şubeler sayılmaz), bitiş (dahil), izinli özellikler, kimlik. Sunucuda yalnız **açık anahtar** bulunur; lisansı yalnız özel anahtarı tutan lisans veren üretebilir (Node `crypto`, yeni bağımlılık yok).

### Anahtar üretme ve imzalama (lisans veren)

```bash
node scripts/license.mjs keygen --out license-keys          # özel anahtar repoya GİRMEZ (.gitignore: license-keys/)
node scripts/license.mjs sign --key license-keys/license-private.pem \
     --licensee "Firma A.Ş." --max-businesses 5 --expires 2027-12-31 --features corel,network,directory,trade
node scripts/license.mjs verify --public license-keys/license-public.pem "STL1...."
```

Lisanstaki `--features` listesi işletmelere açılabilecek özellikleri sınırlar; **gelişmiş mali özellikler** (KDV, çek/senet, kredi limiti, taksit, e-Fatura taslağı — varsayılan kapalı, bkz. [MALI.md](MALI.md)) için listeye `advancedFinance` eklenmelidir.

Açık anahtarı `backend/src/modules/licensing/license-public-key.ts` listesine gömün (üretimde gömülü anahtar varsa `LICENSE_PUBLIC_KEY` ortam değişkeni yok sayılır; kurulumu yöneten biri kendi anahtarıyla lisans üretemesin) ya da geliştirmede `LICENSE_PUBLIC_KEY` verin.

### Kipler

| Kip | Ne zaman | Davranış |
|-----|----------|----------|
| `unlicensed` | Lisans yok, `LICENSE_REQUIRED=false` (öntanımlı) | Eskisi gibi sınırsız. Geçersiz anahtar da yok sayılır (uyarı loglanır). |
| `licensed` | Geçerli imza, süre dolmadı | İşletme sayısı ve özellikler lisansa göre sınırlanır. |
| `expired` | İmza geçerli, bitiş geçti | **Salt okunur**: yazma istekleri 403 `LICENSE_READ_ONLY`, okuma sürer, veri silinmez. |
| `restricted` | `LICENSE_REQUIRED=true` ve geçerli lisans yok | Salt okunur + en çok 1 işletme. |

Salt okunurken muaf: giriş/yenileme/çıkış (herkese açık uçlar), lisans anahtarını girme, marka kaydı ve yerel sunucudan aktarılan işlemler (kuyruktaki iş kaybolmasın). Yeni geçerli anahtar girilince sistem hemen yazılabilir olur (bellekte tutulur, 5 dakikada bir ve anahtar değişince yeniden doğrulanır). Yerel sunucuda lisans denetlenmez; merkezde yapılır. Yeni işletme açma/kayıt, lisansın en çok işletme sayısına danışma kilidiyle takılır.

Anahtar kaynağı: Platform ekranı (`system_settings.license_key`) önceliklidir, yoksa `LICENSE_KEY`.

<a id="panelden-lisans-yonetimi"></a>
## Panelden lisans yönetimi (Platform › Lisans)

Yalnız **sistem sahibi** (`role=owner`): tüm uçlar `@Roles(OWNER) @NoShop @PrimaryOnly` (`/platform/licenses/**`). İşletme yöneticisi, çalışan, müşteri hesabı, başka işletme kullanıcısı, oturumsuz ve iptal edilmiş oturum 401/403 alır; `X-Shop-Id` başlığı bunu değiştirmez. İşletme tarafı uçlar (`business-profile`, `shops/:id`) `limits`, `plan`, `subscriptionUntil` gibi alanları kabul etmez/etkisizdir. Denetim: jest `licensing-authz.spec.ts` (metadata taraması) + canlı `scripts/check-license-admin.mjs`.

**İşletme lisansı** (`STB1.<yük>.<Ed25519 imza>`, `business-license-codec.ts`): lisans kodu (`LB-…`), sürüm, **işletme kimliği (shopId) anahtara gömülü** (başka işletmede `decodeBusinessLicense(…, expectShopId)` reddeder), bitiş, paket, 6 limit, açık özellikler. Kayıt defteri `issued_licenses` (kim, ne zaman, önceki sürüm, iptal; bkz. DATABASE.md).

| İşlem | Davranış |
|-------|----------|
| Oluştur (`POST /platform/licenses`) | İşletme (ana dükkân), bitiş, paket, limitler (verilmeyen = işletmenin o anki geçerli değeri), özellikler, not. İşletmenin `limits` (6 limit), `subscription_until`, (verildiyse) `plan` ve özellikleri **aynı işlemde** lisansa eşitlenir. İşletme başına tek geçerli lisans. |
| Düzenle (`PATCH /platform/licenses/:id`) | **Yeni sürüm = yeni imzalı anahtar**; eski sürüm `superseded` (iptal) olur. `extendDays` ("süre uzat", bitişten ya da bugünden) veya `expiresAt`; yalnız verilen limitler değişir ("ek limit tanımla"). |
| İptal (`POST /platform/licenses/:id/revoke`) | Kayıt `revoked` olur. Varsayılan: işletmenin limit/bitişi **değişmez**, veri silinmez (`resetLimits: true` limitleri paketine döndürür). Etkin kurulum lisansı iptal edilirse kayıtlı anahtar kaldırılır. |
| Listele (`GET /platform/licenses`) | Filtre: `status`, `shopId`, `kind`, `expiringInDays` ("30 gün içinde bitecek"), `expired`, `q`. Anahtar metni yalnız ayrıntıda (`GET /:id`); arayüzde "Anahtarı kopyala". |
| Süresi bitmek üzere (`GET /platform/licenses/expiring?days=30`) | Abonelik bitişi yaklaşan/dolmuş işletmeler + limit/kullanım; satırda tek tık **+30/+90 gün** ve **Ek limit tanımla** (lisansı yoksa "Lisans oluştur"). |
| Kurulum lisansı (`POST /platform/licenses/installation`) | `STL1` (mevcut `license-codec`), aynı imzalama anahtarıyla; `apply: true` bu kurulumda etkinleştirir (yalnız bu sunucu imzalama anahtarının açık anahtarını doğrulayıcı olarak tanıyorsa). |

**İmzalama anahtarı:** `LICENSE_SIGNING_KEY` (Ed25519 özel anahtar: PEM, `\n`'li tek satır PEM, base64 PKCS#8 ya da dosya yolu; `node scripts/license.mjs keygen` ile üretilir). Yoksa panel "imzalama anahtarı yapılandırılmamış" der ve **oluşturma/düzenleme/üretim reddedilir (409 `SIGNING_KEY_MISSING`)**; imzasız kayıt tutulmaz. Özel anahtar yalnız `LicenseSigner` içinde bellekte durur: **API yanıtına, günlüğe, denetim kaydına, veritabanına ve yedeğe girmez** (yalnız açık anahtar `GET /platform/licenses/signer` ile görülür). Kurulum lisanslarının bu sunucuda doğrulanması için açık anahtarı `LICENSE_PUBLIC_KEY`/gömülü listeye de koyun.

Denetim kaydı (`AuditService`): `license.create|revise|revoke|installation.create`; yalnız lisans kodu/sürüm/işletme kimliği/bitiş/limitler yazılır, **anahtar metni değil**. Yerel sunucuda bu uçlar çalışmaz (`@PrimaryOnly`).

## Beyaz etiket

Ürün adı, logo adresi ve destek iletişimi (`system_settings`) Platform › Lisans ve marka'dan yazılır; oturumsuz `GET /branding` ile giriş ekranı ve başlık bunu gösterir (işletme adı bilinmiyorsa ürün adı). Varsayılan ad "StockTrack". Bildirim/belge metinleri `productName()` yardımcısını kullanabilir (`modules/licensing/product-brand.ts`).

## Ortam değişkenleri

`LICENSE_REQUIRED` (false), `LICENSE_KEY`, `LICENSE_PUBLIC_KEY`, `LICENSE_SIGNING_KEY` (panelden lisans üretimi; gizli).

## Bilinen sınırlar

- Cihaz limiti oturum kaydına dayanır; tarayıcıyı kapatıp açmak (çıkış yapmadan) oturumu açık bırakır, süresi dolana (refresh ömrü, öntanımlı 30 gün) ya da kapatılana dek sayılır.
- Şube yalnız bir düzeydir (şubenin şubesi olmaz).
- Şube ana işletmenin kiralamasını izler: ana işletmenin bitişi, paketi, özellikleri değişince (Platform ya da lisans) şubelere de yazılır. Askıya alma/açma yalnız ana işletmeyle aynı durumdaki şubelere geçer. Bu düzeltmeden önce geride kalmış şube, ana işletmenin bir sonraki uzatmasında eşitlenir.
- Lisans salt okunurken herkese açık (oturumsuz) yazma uçları (ör. müşteri portalı) çalışır; yalnız oturumlu yazma engellenir.
