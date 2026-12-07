# İşletim: hata raporlama, hatırlatmalar, test betikleri

## Hata raporlama
- **Sunucu:** yakalanmamış her 5xx (veritabanı kapalıyken 503 hariç) tek satır JSON olarak günlüğe yazılır
  (`event: unhandled_error`; istek kimliği, kullanıcı/işletme kimliği, yöntem, ROTA ŞABLONU, durum, hata adı, temizlenmiş ileti).
  İstek gövdesi, başlıklar, parola ve jeton kaydedilmez; iletideki jeton/parola/e-posta benzeri değerler silinir.
  Her yanıta `X-Request-Id` konur, 5xx gövdesine `requestId` eklenir (destek talebinde bu kimlik istenir).
- **Birleştirme:** aynı hata (ad + ileti + rota + ilk yığın satırı) tek kayıtta sayaçla birleşir.
- **Webhook (isteğe bağlı):** `ERROR_WEBHOOK_URL` (http/https; Slack/Discord/genel) tanımlıysa aynı hata en çok 10 dakikada bir,
  toplamda dakikada en çok 10 kez gönderilir. Yeni bağımlılık yok (yerleşik `fetch`, 3 sn zaman aşımı); gönderim hatası yutulur.
- **Arayüz:** `ErrorBoundary`, `window.onerror` ve `unhandledrejection` → `POST /client-errors` (sayfa ömrü başına en çok 8, aynı ileti bir kez).
- **Görme:** Platform > "🐞 Son hatalar" (yalnız sistem sahibi; bellekte son 100, yeniden başlatmada sıfırlanır) ve sunucu günlüğü.

## Abonelik (kiralama) hatırlatması
- Zamanlayıcı her gün 09:30'da (`SUBSCRIPTION_REMINDER_CRON`, saat dilimi `SUBSCRIPTION_REMINDER_TZ`, öntanımlı Europe/Istanbul;
  `SCHEDULER_ENABLED=false` ya da yerel sunucuda çalışmaz) `subscription_until` olan işletmelere bakar.
- Bitişe 14 / 7 / 1 gün kala ve süre dolunca: işletme yöneticilerine **e-posta** (SMTP yoksa günlüğe düşer) + işletmenin **bildirim defteri**
  (etkin kanallar, ör. Telegram). Her eşik işletme + bitiş tarihi başına **tek** gönderim (`subscription_reminders`, tekil anahtar);
  zamanlayıcı günlerce çalışmazsa yalnız güncel eşik gider. Süre uzatılınca yeni dönem yeniden başlar.
- Sistem sahibine günlük **özet** e-postası: önümüzdeki 14 gün içinde bitecekler ve son 7 günde dolanlar.
- Arayüzde, süresi 14 gün ya da daha az kalan işletmenin yöneticisine sarı bant (günlük kapatılabilir); dolunca mevcut kırmızı bant.

## Test betikleri (canlı sunucuya karşı; yeni bağımlılık yok)
Önce sunucuyu başlatın (geliştirme kipi: Swagger JSON açık olmalı):
`RATE_LIMIT_USER_PER_MINUTE=0 RATE_LIMIT_IP_PER_MINUTE=0 node dist/main.js` (yalıtım betiği binlerce istek atar).

| Komut | Ne yapar |
|---|---|
| `ST_BASE=http://localhost:4112/api/v1 npm run test:isolation --prefix backend` | `scripts/e2e-isolation.mjs`: iki işletme (yönetici + çalışan) + müşteri hesabı kurar; A'da her türden kayıt açar; Swagger'daki **her** ucu B'nin kullanıcılarıyla (kendi işletmesinde ve `X-Shop-Id: A` ile, oturumsuz dahil) A'nın kimlikleriyle dener: okuma sızıntısı, A verisinde değişiklik (parmak izi), 5xx, gövde alanına yabancı kimlik enjeksiyonu. `ST_SELFTEST=1` ile dedektörün çalıştığı kanıtlanır. Sızıntıda çıkış kodu 1. |
| `ST_API=http://localhost:4112 npm run test:ui --prefix backend` | `scripts/e2e-ui.mjs`: Playwright ile sistem sahibi / yönetici / çalışan / müşteri olarak giriş, tüm ekranlar ve sekmeler (masaüstü + 390 px); konsol hatası, istisna, beklenmeyen 4xx/5xx, çökük/boş ekran yakalar; ekran görüntüleri `ST_SHOTS` (öntanımlı geçici dizin). `NODE_PATH`, global playwright'a işaret etmeli. Ön yüz derlemesi yoksa kendisi derler ve `vite preview` (5180) açar. |
| `scripts/check-license-admin.mjs` | Lisans/limit yetki matrisi (bkz. LISANSLAMA.md). |

## Müşteri bildirimleri (e-posta ve WhatsApp)
İş/teklif/randevu/ödeme/borç durumu için müşteriye **işlemsel** mesaj; kampanya/reklam göndermez (İYS kapsamı dışı; bkz. REHBER). İş akışını asla bozmaz:
gönderim hatası yalnız gönderim günlüğüne (`customer_notice_log`) yazılır.
- **E-posta:** `SMTP_*` doğruysa gönderilir; yoksa `LogMailer` günlüğe yazar (gönderilmiş sayılır, kimseye gitmez). Gönderen adı = işletme adı,
  Yanıt-Adresi (Reply-To) = işletme e-postası, her iletide imzalı vazgeç bağlantısı ve `List-Unsubscribe`/`List-Unsubscribe-Post` başlıkları.
  Gönderen alan adı için kontrol listesi: **SPF** (SMTP sağlayıcısını `include`), **DKIM** (sağlayıcının anahtarını DNS'e ekle), **DMARC** (`_dmarc` TXT; önce `p=none`, sonra `quarantine`),
  `SMTP_FROM` bu alan adından olsun. Aksi halde iletiler gereksiz posta klasörüne düşer.
- **PUBLIC_API_URL:** vazgeç bağlantısının tabanı (ör. `https://api.ornek.com/api/v1`); yoksa `APP_PUBLIC_URL` + `/api/v1`. Üretimde mutlaka tanımlayın.
- **NOTICE_ENC_KEY:** işletmenin kendi WhatsApp jetonunu AES-256-GCM ile saklayan anahtar (boşsa `TWO_FACTOR_ENC_KEY`, o da yoksa JWT sırrı). Değiştirirseniz kayıtlı jetonlar çözülemez; işletmeler yeniden girer. Jeton API'den asla dönmez.
- **WhatsApp:** sistem kimliği `WHATSAPP_TOKEN` + `WHATSAPP_PHONE_NUMBER_ID` (+ `WHATSAPP_API_VERSION`) ya da işletmenin kendi kimliği (Ayarlar › Müşteri bildirimleri). Kimlik yoksa ileti "atlandı" olur
  (neden: kimlik yok); iş ekranındaki "WhatsApp ile bildir" (wa.me) düğmesi her zaman çalışır. İletiler onaylı şablonla gider; serbest metin yalnız müşterinin son 24 saatte yazdığı oturumda
  (gelen-mesaj webhook'u henüz yok; pratikte yalnız şablon).
- **Zamanlayıcılar** (`SCHEDULER_ENABLED`, yalnız merkez/birincil): her dakika yeniden deneme kuyruğu (en çok 3 deneme; 1 dk, 4 dk bekleme), saatlik randevu hatırlatması, günlük 10:00 vade/gecikme hatırlatması. Yerel (replica) sunucu göndermez.
- **Limit:** `notificationsPerDay` (öntanım 200/gün/işletme grubu, İstanbul günü); lisans panelinden işletme bazında değiştirilir. Aşılınca ileti "atlandı (günlük limit)" olur.
- **Eşitleme kararı:** yeni üç tablo yalnız merkezdedir (`NO_CAPTURE`; jeton yerel sunucuya inmez); `customer_notice_log.customer_id` PLAIN_REFERENCES'tadır; önbellek yok sayar.
