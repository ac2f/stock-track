# Sektör dışı müşteri hesapları

Tabela/reklam sektörü dışından müşteriler (esnaf, şirket, kişi) kendi hesabıyla kayıt olur; işletmelerden teklif ister,
kendisine gönderilen teklifleri onaylar/reddeder/revizyon ister ve (işletme bağlarsa) cari ve sipariş durumunu görür.
Müşteri hesabı bir işletme DEĞİLDİR: dükkân açılmaz, işletme ekranlarına girmez.

## Hesap türü ve erişim
- `users.kind` = `business` (öntanımlı; personel, sistem sahibi) | `customer`. Tür sonradan değiştirilemez; JWT'de değil veritabanında (`JwtStrategy`, 5 dk önbellek) okunur.
- Müşteri hesabı için `customer_accounts` satırı (ad/unvan, bireysel/kurumsal, isteğe bağlı vergi/TC no, zorunlu telefon, il/ilçe, KVKK aydınlatma zamanı/sürümü (açık rıza istenmez; `explicit_consent_at` yalnız eski kayıtlarda dolu), durum `active|pending|suspended`).
- **Genel guard: `AccountKindGuard`** (JWT ve hız sınırından sonra, `RolesGuard`/`ShopAccessGuard`'dan önce). Müşteri jetonu YALNIZ `@CustomerAccountOnly` (müşteri paneli) ve `@AnyAccountKind` (`/auth/me`) rotalarına girer; işaretsiz her rota 403 döner (varsayılan: ret — yeni eklenen işletme ucu müşteriye kendiliğinden kapalıdır). Tersine müşteri paneline işletme hesabı (sistem sahibi dahil) giremez.
- Müşteri hiçbir dükkânın ekibine eklenemez (`ShopsService.addMember` 404), personel listesinde (`UsersService.findAll`) görünmez, yerel sunuculara eşitlenmez (`users` için `kind <> 'customer'`; diğer müşteri tabloları `NOT_REPLICATED_TABLES`).
- Test: `common/guards/account-kind.guard.spec.ts` tüm `*.controller.ts` uçlarını tarar; müşteri jetonuyla girilebilen tek uç dışı `CustomerPanelController.*` ve `AuthController.me` olmalıdır.

## Kayıt
- `/register` sayfasında "İşletmeyim / Müşteriyim". Müşteri formu: `POST /customer-registration` (herkese açık, merkezde).
- Platform ayarı `customerRegistration`: `open` (varsayılan, hemen etkin + oturum), `approval` (sistem sahibi onaylayana kadar `pending`), `closed`.
- Hız sınırı: IP başına saatte 15, e-posta başına saatte 8. Kayıtta yalnız "Aydınlatma metnini okudum" onayı zorunlu (`CONSENT_VERSION`): talebin seçilen işletmeye iletilmesi hizmetin gereğidir, ayrıca açık rıza istenmez (eski istemcinin gönderdiği `acceptConsent` yok sayılır).

## Teklif talebi (müşteri → işletme)
- `GET /customer-panel/directory`: talep alan işletmeler (rehberde görünür ve `customerRequests` özelliği açık). Yalnız rehber profilinde yayımlanan bilgiler.
- `POST /customer-panel/requests` (açıklama, ölçü, adet, malzeme tercihi, isteğe bağlı fatura bilgisi paylaşımı). Sınırlar: işletme başına 5, toplam 30 açık talep; günde 20 talep.
- Ek: `POST /customer-panel/requests/:id/attachments` — en çok 5 dosya, her biri 5 MB; tür dosya adından/başlıktan değil **imza baytlarından** belirlenir: yalnız PNG/JPEG/WebP/PDF. SVG, HTML, XML reddedilir. İndirme `attachment` + `nosniff` + `CSP sandbox` ile.
- İşletme: **Gelen talepler** (`/customer-requests`, `customerRequests` özelliği + `quotes` yetkisi). İlk açılışta "görüldü". `POST /customer-requests/:id/convert` tek tıkla teklif taslağı açar; müşteri kaydı telefonla eşleşir (ya da seçilir) ya da yeni açılır. Reddetme notu müşteriye görünür.
- Vitrinden üye olmadan gelen istek de aynı tabloya düşer (`source = showcase`, `account_id` boş, seçilen hizmet `showcase_pick`); müşteri panelinde görünmez (docs/API.md › Vitrin).
- Bildirim: yeni talep / yanıt işletmenin Telegram satış konusuna gider (`customer-portal.activity`).

## Teklif görüntüleme ve onay
- Müşteri yalnız kendi talebinden doğan ya da `active` bağlı cari kaydına yazılan, **gönderilmiş** (taslak asla) teklifleri görür. `POST /customer-panel/quotes/:id/accept|reject|revision`. Onay/ret teklif durumunu değiştirir, revizyon istemez (işletme düzenleyip yeniden gönderir). Yanıtlar `customer_quote_actions`'ta tutulur ve işletmede "Teklif yanıtları"nda görünür. Gönderilmemiş/yanıtlanmış teklife yanıt 409.

## Hesap bağlama ve cari
- Cari/ekstre YALNIZ işletme müşteri kaydını bu hesaba bağladıysa görünür (`customer_account_links.status = 'active'`).
- İki yol: (1) işletme cari kaydı için **davet kodu** üretir (8 hane, 7 gün, tek kullanımlık, yalnız özeti saklanır); müşteri `links/redeem` ile girer; (2) müşteri işletmeye **bağlanma isteği** gönderir, işletme telefon eşleşme önerilerinden bir kayıt seçip onaylar. İşletme hesabın var olup olmadığını öğrenemez.
- Kod denemesi: hesap başına 15 dakikada 10, IP başına 40. İşletme bağı istediği an kaldırır (`revoke`); müşteri de kaldırabilir.
- `GET /customer-panel/links/:id/statement` ekstre (son 100 hareket + bakiye); `GET /customer-panel/orders` iş/satış durumu.
- `GET /customer-panel/links/:id/materials` müşterinin o işletmedeki malzemesi: yalnız işletme bağda açtıysa (`show_materials`, varsayılan kapalı; `POST /customer-requests/links/:id/materials`). Tutar, başka müşterinin adı, işi ve teklif numarası gitmez (`forOwnerEyes`).

## Gizlilik
- Müşteriye giden alanlar sorgularda tek tek yazılır (`customer-access.sql.ts`, `customer-panel.service.ts`); varlık nesnesi olduğu gibi dönmez. **Maliyet, alış fiyatı, tedarikçi, kâr, iç not, personel, konsinye payı ASLA gitmez.** İşin toplamı yalnız müşteriye yazılan tutardır.
- Başka müşterinin talebi/teklifi/ekstresi "bulunamadı" (404) döner. Kapanmış/askıdaki işletmenin verisi panelde görünmez.
- İşletme müşteri hesabını görmez: yalnız kendisine gönderilen talepteki iletişim bilgisini ve bağlanan hesabın ad/telefonunu görür. Sistem sahibinin listesinde vergi/TC no ve parola özeti yoktur.
- `customer-network` (borç ağı) ve portal (`/portal/:token`) kuralları değişmedi; müşteri hesabı bu ağlara dahil değildir.

## Platform
- Platform › Müşteri hesapları: liste/arama, istatistik, onaylama, **askıya alma** (kullanıcı pasif olur, oturumları düşer), yönetici notu. `GET|PATCH /platform/customer-accounts`.
- Platform › Kayıt ve sistem: müşteri kaydı kipi.

## Arayüz
- Müşteri girişinde `App` yalnız **Müşteri paneli**ni açar: Taleplerim, Tekliflerim, Siparişlerim, Hesaplarım, Profilim (alt çubuk, mobil öncelikli).
- İşletme menüsünde **Gelen talepler** (rozet = yeni talep + bekleyen bağ isteği): talepler, teklif yanıtları, hesap bağlama.

## Bilinen sınırlar
- Telefon doğrulaması (SMS) yok; `phone_verified_at` alanı hazır. Davet kodu / onay akışı bu yüzden işletme onayına dayanır.
- Yerel sunucuda (replika) müşteri paneli yoktur; tüm uçlar `@PrimaryOnly`.
