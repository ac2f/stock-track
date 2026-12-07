# Lisanslama, paketler ve limitler

İki ayrı katman vardır:

1. **Kurulum lisansı** — yazılımı çalıştıran firmaya (sistem sahibi) verilen, imzalı anahtar. Kaç işletme kiralayabileceğini, süreyi ve izinli özellikleri belirler.
2. **İşletme limitleri ve paketler** — sistem sahibinin kiraladığı her işletmenin şube, çalışan ve aynı anda açık cihaz hakları.

## Limitler

Tanım tek yerde: `backend/src/common/licensing/limits.ts` (`DEFAULT_LIMITS`, `COUNT_MAIN_SHOP_AS_BRANCH`).

| Limit | Öntanımlı | Ne sayılır |
|-------|-----------|------------|
| Şube (alt işletme) | 1 | Ana dükkâna bağlı **ek** şube (`shops.parent_shop_id`). Ana dükkânın kendisi sayılmaz (sayılsaydı varsayılan 1 şube açmayı tümden kapatırdı; istenirse `COUNT_MAIN_SHOP_AS_BRANCH=true`). |
| Çalışan | 1 | Ana dükkân + şubelerindeki etkin hesaplar; **hesap sahibi hariç** (ana dükkânın ilk eklenen yöneticisi). Birden çok şubede çalışan kişi bir kez sayılır. Pasife alınan sayılmaz; yeniden açmak hak harcar. |
| Cihaz | 2 | İşletmenin bütün kullanıcılarının (hesap sahibi dahil) aynı anda açık oturumu. |

Değer önceliği: **işletmeye özel değer** (`shops.limits`, yalnız sistem sahibi) → **paket** (`plans`) → `DEFAULT_LIMITS`. `null` = sınırsız. "İşletme" = ana dükkân + şubeleri; limitler grubun toplamına uygulanır, şubede ana dükkânınki geçer.

Sistem sahibi (`role=owner`) tüm limitlerden muaftır (sınırsız oturum, limiti aşan ekleme). Yerel sunucu (replika) oturumları ve Corel/runner makine istemcileri (anahtarla gelir, oturum kaydı açmaz) cihaz sayılmaz.

### Dolunca ne olur

- Çalışan/şube eklerken: **409 `LIMIT_REACHED`**, Türkçe ileti ("Çalışan hesabı limitiniz dolu (1/1) ...").
- Girişte cihaz limiti: **409 `DEVICE_LIMIT`**, gövdede `details.sessions` (kapatılabilecek oturumlar). İstemci aynı isteği `revokeSessionIds: [...]` (ya da `revokeOwnOthers: true`) ile tekrarlar; parola doğruysa seçilenler kapatılır, giriş açılır. Hatalı parola ile kapatma yapılamaz. Normal kullanıcı yalnız kendi oturumlarını, işletme yöneticisi işletmenin tüm oturumlarını kapatabilir.
- Eşzamanlı ekleme: ana dükkân satırı `SELECT ... FOR UPDATE` ile kilitlenir; sayım ve ekleme aynı işlemde yapılır (iki istek aynı son hakkı alamaz). Aynı kilit giriş (cihaz) ve şube açma için de kullanılır.
- **Var olan işletmeler kilitlenmez**: kullanım limiti zaten aşıyorsa hiçbir kayıt silinmez/pasifleşmez, yalnız yeni ekleme engellenir. Platform'da kırmızı "limit aşımı" rozeti çıkar.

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

## Beyaz etiket

Ürün adı, logo adresi ve destek iletişimi (`system_settings`) Platform › Lisans ve marka'dan yazılır; oturumsuz `GET /branding` ile giriş ekranı ve başlık bunu gösterir (işletme adı bilinmiyorsa ürün adı). Varsayılan ad "StockTrack". Bildirim/belge metinleri `productName()` yardımcısını kullanabilir (`modules/licensing/product-brand.ts`).

## Ortam değişkenleri

`LICENSE_REQUIRED` (false), `LICENSE_KEY`, `LICENSE_PUBLIC_KEY`.

## Bilinen sınırlar

- Cihaz limiti oturum kaydına dayanır; tarayıcıyı kapatıp açmak (çıkış yapmadan) oturumu açık bırakır, süresi dolana (refresh ömrü, öntanımlı 7 gün) ya da kapatılana dek sayılır.
- Şube yalnız bir düzeydir (şubenin şubesi olmaz).
- Lisans salt okunurken herkese açık (oturumsuz) yazma uçları (ör. müşteri portalı) çalışır; yalnız oturumlu yazma engellenir.
