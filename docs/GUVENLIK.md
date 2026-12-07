# Kimlik ve hesap güvenliği

Şifre sıfırlama, şifre kuralı, e-posta doğrulama, iki adımlı doğrulama (TOTP), yeni cihaz uyarısı ve bunların denetim kaydı. Oturum (cihaz) kayıtları için bkz. [LISANSLAMA.md](LISANSLAMA.md), denetim için [UYUM.md](UYUM.md), müşteri hesapları için [MUSTERI-HESABI.md](MUSTERI-HESABI.md).

Kod: `backend/src/modules/identity` (servisler, belirteçler, TOTP, e-posta), `backend/src/common/utils/password-policy.ts` (şifre kuralı), `frontend/src/features/security`.

## 1. Şifre kuralı (tek yardımcı)

`passwordProblem()` / `@IsAppPassword()`: **en az 10 karakter**, **en az bir harf ve bir rakam**, **çok yaygın parolalar reddedilir** (kısa yerleşik liste; sonuna eklenen rakam/işaret, büyük-küçük harf, `@`→`a` gibi basit değişimler ve `1234567890a` gibi dizi parçaları dahil), e-posta adresinin yerel kısmını içeremez, en çok 72 bayt (bcrypt sınırı; fazlası sessizce kesilmesin).

Aynı kural: işletme kaydı, müşteri hesabı kaydı, ekip üyesi oluşturma/parola güncelleme (`/users`, `/shops/...`), şifre sıfırlama, şifre değiştirme. **Var olan parolalar geçerli kalır**; giriş ekranı parolayı bu kurala sokmaz.

## 2. Şifremi unuttum

- `POST /auth/forgot-password {email}` → her durumda aynı yanıt (hesap var/yok ayırt edilmez; kayıtsız e-postada belirteç üretilmez, e-posta beklenmeden gönderilir, gecikme farkı yoktur). Hız sınırı: adres başına saatte 10, e-posta başına saatte 5 (429).
- Belirteç: 32 bayt rastgele, **30 dakika**, **tek kullanımlık**; veritabanında yalnız **SHA-256 özeti** (`auth_tokens.token_hash`). Yeni istek öncekini geçersiz kılar. Pasif hesaba belirteç üretilmez.
- `POST /auth/reset-password {token, newPassword}`: önce belirtece *bakılır* (kural ihlalinde belirteç yanmaz), sonra tek atomik `UPDATE ... RETURNING` ile tüketilir (iki eşzamanlı istekten yalnız biri kazanır). Başarıda parola değişir, `password_changed_at` güncellenir (eski access/refresh belgeleri düşer) ve kullanıcının **tüm `user_sessions` kayıtları** `revoked_reason='password'` ile kapanır. E-posta adresi doğrulanmış sayılır; "şifreniz değişti" bildirimi gider.
- Arayüz: giriş ekranında "Şifremi unuttum" → `/forgot-password`; e-postadaki bağlantı `/reset-password?token=…` (belirteç açılışta adres çubuğundan silinir).
- Belirteçler günlüğe/denetime yazılmaz (üretimde `LogMailer` gövdeyi hiç yazmaz).

## 3. Şifre değiştirme

`POST /auth/change-password {currentPassword, newPassword, revokeOthers=true}` (her iki hesap türü). Mevcut parola yanlışsa **400** (401 değil: istemci 401'i oturum süresi dolmuş sayıp çıkış yapardı). Varsayılan: bu cihaz dışındaki oturumlar kapanır, bu oturum açık kalır (`password_changed_at`'e dokunulmaz, yoksa bu oturumun belgeleri de düşerdi). Müşteri panelindeki `POST /customer-panel/change-password` aynı servise yönlenir. Hız sınırı: kullanıcı başına 15 dakikada 10.

## 4. E-posta doğrulama

- Kayıtta (işletme ve müşteri hesabı) doğrulama bağlantısı gönderilir (48 saat, tek kullanımlık). Doğrulanmamış hesap **çalışır**; arayüzde üstte bant ("E-posta adresinizi doğrulayın — yeniden gönder") görünür.
- `POST /auth/verify-email {token}` herkese açık; **POST'tur** (bağlantı önizleyicileri/tarayıcı ön yüklemesi belirteci tüketmesin). `POST /auth/email/resend` oturumlu, kullanıcı başına saatte 3.
- Durum: `GET /auth/me` → `emailVerified`, `twoFactorEnabled`; `GET /auth/security`. Doğrulama adres eşleşmesine bağlıdır (`user_security.verified_email` = güncel e-posta).
- Sistem sahibi **Platform › Hesap güvenliği** sekmesinde sahip hesaplarının durumunu ve doğrulanmamış hesap sayısını görür (`GET /platform/security`).

## 5. İki adımlı doğrulama (TOTP, RFC 6238)

- node `crypto` ile: HMAC-SHA1, 6 hane, 30 sn, base32 ve `otpauth://` adresi elle üretilir. **QR çizilmez**: arayüz gizli anahtarı (4'lü gruplar) ve otpauth adresini metin olarak gösterir.
- Kurulum: `POST /auth/2fa/setup {password}` (anahtar üretir, henüz etkin değil) → `POST /auth/2fa/enable {code}` (ilk kod doğrulanınca açılır, **10 kurtarma kodu bir kez** döner). Kapatma ve kod yenileme: `POST /auth/2fa/disable`, `POST /auth/2fa/recovery-codes` — ikisi de **parola + güncel kod** (ya da kurtarma kodu) ister; çalınmış oturum 2FA'yı tek başına kapatamaz.
- Saklama (`user_security`, **eşitlenmez**): gizli anahtar **AES-256-GCM ile şifreli** (anahtar `TWO_FACTOR_ENC_KEY`, yoksa `JWT_REFRESH_SECRET`'tan türetilir; değişirse kayıtlı 2FA anahtarları çözülemez — kullanıcı kurtarma koduyla girer, sistem sahibi sıfırlar); kurtarma kodları yalnız SHA-256 özeti.
- **Giriş akışı:** `POST /auth/login` parola doğruysa ve 2FA açıksa **oturum/belge VERİLMEZ**, `{twoFactorRequired:true, twoFactorToken}` döner (5 dk, tek kullanımlık, ara belirteç hiçbir API ucunda geçmez). `POST /auth/2fa/login {twoFactorToken, code, revokeOwnOthers?, revokeSessionIds?}` ikinci adımdır; **cihaz limiti ve oturum kaydı ikinci adımdan sonra** açılır. Cihaz limiti 409 çıkarsa belirteç ve kabul edilmiş kod korunur: kişi kapatılacak oturumu seçip yeniden dener, yeni kod gerekmez.
- **Kaba kuvvete karşı:** adres başına 15 dakikada 60 istek; ara belirteç başına en çok 5 yanlış kod (sonra ölür); hesap başına 15 dakikada 10 yanlış kod (429, doğru kod bile denenmez); **±1 adım** zaman kayması; **aynı kod (aynı adım) ikinci kez kabul edilmez** (`totp_last_step`, satır kilidiyle atomik); kurtarma kodu tek kullanımlık (kilitli satırda listeden çıkar).
- Sistem sahibi başka kullanıcının 2FA'sını sıfırlayabilir (`POST /platform/security/users/:id/reset-2fa`; kendi hesabını Hesabım'dan kapatır). Platform'da sahip hesabında 2FA kapalıysa öneri bandı çıkar.
- **Yerel sunucu (replika):** `user_security`/`auth_tokens` merkezde kalır, yerel sunucuya gitmez; bu yüzden yerel sunucuda 2FA zorunlu kılınamaz ve kimlik uçları (`PrimaryOnly`) yerelde 409 verir. Yerel sunucuya doğrudan erişen biri için iki adımlı doğrulama merkezdeki kadar koruma sağlamaz (bilinen sınır).

## 6. Yeni cihaz uyarısı

Girişte cihaz etiketi ("Chrome · Windows") kullanıcının **hiçbir geçmiş oturumunda** yoksa kullanıcıya e-posta gider (cihaz, IP, zaman) ve `login.new_device` denetim kaydı yazılır. Hiç oturumu olmayan kullanıcının ilk girişi sayılmaz. Etiket kaba olduğu için aynı tarayıcı/işletim sistemi yeni sayılmaz.

## 7. E-posta gönderimi

`MailService` (başarısız gönderim asıl işlemi bozmaz; hata günlüğe yazılır). İki sağlayıcı:

- **SMTP** (`SMTP_HOST` doluysa): bağımlılıksız küçük istemci (`net`/`tls`); SMTPS (`SMTP_SECURE=true`, 465) ya da STARTTLS (587), AUTH PLAIN/LOGIN. Kimlik bilgisi varsa STARTTLS zorunlu (`SMTP_REQUIRE_TLS=false` ile gevşetilir); sertifika denetimi açık (`SMTP_TLS_REJECT_UNAUTHORIZED=false` yalnız iç ağ için). Başlık enjeksiyonuna (CR/LF) karşı alıcı/konu doğrulanır; gövde UTF-8 base64.
- **LogMailer** (SMTP yoksa): geliştirmede iletiyi (bağlantı dahil) günlüğe yazar; **üretimde yalnız alıcı ve konu** yazar (bağlantılar günlüğe sızmaz) — üretimde SMTP olmadan e-posta gitmez. Platform'da "e-posta yapılandırılmamış" uyarısı görünür.

Ortam değişkenleri: `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_REQUIRE_TLS`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_TLS_REJECT_UNAUTHORIZED`, `SMTP_TIMEOUT_MS`, `APP_PUBLIC_URL` (e-postadaki bağlantıların kökü; yoksa `PORTAL_BASE_URL`'nin kökü), `TWO_FACTOR_ENC_KEY`.

## 8. Denetim olayları (`audit_logs`, entity `auth`)

`password.reset_requested`, `password.reset`, `password.changed`, `email.verified`, `2fa.setup_started`, `2fa.enabled`, `2fa.disabled`, `2fa.recovery_used`, `2fa.recovery_regenerated`, `2fa.reset` (sistem sahibi), `login.new_device`; ikinci adım hatalı kodu `login.failed`. Belirteç, kod, kurtarma kodu ve parola kayda yazılmaz.

## 9. Hesap türleri

`/auth/forgot-password`, `reset-password`, `verify-email`, `2fa/login` herkese açıktır. `/auth/security`, `change-password`, `email/resend`, `2fa/setup|enable|disable|recovery-codes` **bilinçli olarak her iki hesap türüne** (`@AnyAccountKind`) açıktır: müşteri hesabı kendi parolasını/2FA'sını yönetir. `/platform/security*` yalnız sistem sahibidir (müşteri jetonu 403). İzinli liste testi: `account-kind.guard.spec.ts`.
