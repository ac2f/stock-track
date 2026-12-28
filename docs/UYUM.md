# Uyum çekirdeği: denetim kaydı, müşteri silme, yasal metinler, KVKK

Bu belge hukuki danışmanlık değildir; teknik davranışı anlatır. Metinleri yayımlamadan önce bir hukuk danışmanına kontrol ettirin.

> **Konumlandırma:** StockTrack, işletmelere kiralanan (SaaS) bir stok takip ve iş yönetimi hizmetidir. Örnek şablonlar:
> işletmelere **Kullanım Koşulları ve Hizmet Sözleşmesi** (muhasebe/fatura/finansal hizmet değildir; belgeler VUK kapsamında fatura
> değildir; ticari kullanım; teklif/online onay/vitrinde taraf olmama; hesaplamalar yardımcıdır; üçüncü kişi hizmetleri; "olduğu gibi";
> sorumluluk sınırı (kast/ağır kusur saklı, TBK m.115); tazmin; ücret; fesih; HMK m.193 delil sözleşmesi), **Veri İşleme Şartları**
> (işletme veri sorumlusu, hizmet sağlayıcı veri işleyen; alt işleyenler; Telegram/WhatsApp yurt dışı aktarımı işletmenin kararı) ve
> **KVKK Aydınlatma Metni (işletme hesapları)**; müşteri hesaplarına ayrı **Müşteri Hesabı Koşulları ve Aydınlatma Metni**.
> Metinler hesap türüne göre ayrılır (`LEGAL_AUDIENCE`): işletme müşteri metnini, müşteri işletme metinlerini görmez.
> Açık rıza, çerez ve ticari ileti şablonları EKLENMEZ. Zorunlu onay kapısı (LegalGate) ve kayıtta zorunlu kabul yalnız sistem sahibi
> bir metni **yayımladıysa** çalışır. Tüm yazdırılan/indirilen belgelerde "Bilgi amaçlı iç kayıttır; VUK kapsamında fatura veya fatura
> yerine geçen belge değildir, mali değeri yoktur." altbilgisi vardır; satış belgesinin başlığı "SATIŞ ÖZETİ", iş belgesininki
> "İŞ EMRİ ÖZETİ"dir (VUK'taki "fiş" adlarıyla karışmasın). İndirilen e-Fatura XML taslağı "geçerli fatura değildir" yorumu taşır. Mali/ek özellikler varsayılan kapalıdır ([MALI.md](MALI.md)).

## 1. Denetim kaydı (`audit_logs`)

- **Yazım:** `AuditService.record({ action, entity, entityId?, shopId?, summary?, changes? })` (modül global). Kullanıcı, rol, dükkân, IP, tarayıcı ve zaman istek bağlamından kendiliğinden gelir (`audit-request.ts`, ara katman ile). Oturumsuz akışlarda (giriş) çağıran `actor` verir.
- **Asla asıl işlemi bozmaz:** hata yutulur, günlüğe düşer. Hassas alan adları (parola, jeton, anahtar, gizli ...) `[gizli]` olur; büyük gövdeler kısaltılır (`audit.sanitize.ts`).
- **Genel kayıt:** `AuditInterceptor` (APP_INTERCEPTOR) başarılı her POST/PUT/PATCH/DELETE için, servis açık kayıt yazmadıysa rotadan (`audit-route.ts`) çıkarılan kaydı yazar: ayarlar, yetki/üyelik, fiyat kuralı, satış/tahsilat/gider silme-iptal, dükkân devri ... Oluşturmada yeni kaydın kimliği yanıttan alınır. Sorunsuz (başarısız) istek, oturumsuz uç, eşitleme ve önbellek uçları kaydolmaz.
- **Açık kayıtlar:** giriş (`login`), başarısız giriş (`login.failed`, denenen e-posta; parola yok), sınır nedeniyle engel (`login.blocked`), kimlik olayları (şifre sıfırlama/değiştirme, e-posta doğrulama, iki adımlı doğrulama, yeni cihaz; bkz. [GUVENLIK.md](GUVENLIK.md)), müşteri silme/anonimleştirme/dışa aktarma, yasal metin kabulü/rıza geri alma/yayım, işletme ve kullanıcı verisi dışa aktarımı.
- **Değiştirilemez:** `audit_logs_guard` tetikleyicisi UPDATE/DELETE/TRUNCATE'i veritabanı düzeyinde reddeder. İki bilinçli istisna `stocktrack.audit_maintenance=on` bayrağıyla (kendi transaction'ında): iki yıllık saklama temizliği (her gece 03:30) ve KVKK karartması (anonimleştirilen müşterinin eski kayıtlarındaki `changes`/`summary` silinir; "kim ne zaman yaptı" kalır).
- **Arşiv (`audit_archives`):** bir yılı geçen kayıtlar her gece işletme ve gün başına sıkıştırılmış parçaya taşınır (tek işlemde sil + yaz). Aynı tetikleyiciyle korunur; toplam saklama yine iki yıldır, KVKK karartması ve kullanıcının veri dışa aktarımı arşivi de kapsar. Ekibe ekleme kayıtları (`shops`/`members`) taşınmaz. `GET /audit-logs/archives` ayları, `/audit-logs/archives/YYYY-MM` o ayın kayıtlarını (satır başına JSON) verir; yetki listeyle aynıdır.
- **Okuma:** `GET /audit-logs`. İşletme yöneticisi yalnız kendi dükkânını, sistem sahibi tümünü (`shopId` ile süzerek) görür; çalışana 403. Arayüz: Hareket geçmişi (`/audit`).
- **Eşitleme:** `audit_logs` günlüğe girmez; kayıt yazıldığı sunucuda kalır (yerelden aktarılan işlem merkezde ayrıca kaydolur, `replica_id` dolu).

## 2. Müşteri silme

`DELETE /customers/:id`: satış, tahsilat, cari hareket, teklif, iş, emanet malzeme, çek ya da taksit kaydı (alıcı ya da sahip olarak) varsa müşteri **anonimleştirilir**, aksi halde silinir. Mali kayıtlar ve bakiye aynen kalır (vergi/ticari defter saklama yükümlülüğü); hesap pasif ve "Silinmiş müşteri #xxxxxxxx" adıyla listede durur. Telefon, e-posta, adres, vergi no, Telegram ve portal bağlantısı temizlenir. Bu cariye bağlı teklif taleplerindeki ad, telefon, e-posta ve vergi no kopyaları, müşteriye giden bildirimlerin metni, iş ve teklif randevularının adresi, prova onayındaki ad ve IP, uygulama içi bildirimlerdeki ad da temizlenir; bekleyen bildirim gönderilmez. Not: ödeme/hareket açıklamalarına elle yazılmış kişisel metinler otomatik temizlenmez.

## 3. Yasal metinler

- Türler: `privacy` (işletme hesapları aydınlatma), `terms` (kullanım koşulları), `dpa` (veri işleme şartları), `customer` (müşteri hesabı koşulları + aydınlatma), `consent` (açık rıza), `cookie`, `marketing` (ticari ileti izni). Örnek şablon `terms`, `dpa`, `privacy`, `customer` için gelir.
- **Hedef kitle:** `privacy`, `terms`, `dpa` → işletme hesapları; `customer` → müşteri hesapları; diğerleri herkes. `GET /legal/current?for=business|customer`, kapı ve kayıt bu ayrıma göre çalışır. Müşteri kaydı yayımlanmış `customer` metnini ayrıca kabul ettirir ve kabul kaydı yazar.
- **Sürümleme:** sistem sahibi Platform › Yasal metinler'den taslak açar, düzenler, yayımlar. Yayımlanan değişmez; düzeltme yeni sürümdür. Bir türün en son yayımlanan sürümü geçerlidir.
- **İlk kurulum / yeni tür:** hiç metni olmayan her tür için örnek şablon TASLAK olarak eklenir; var olan türün güncel şablonu Platform › Yasal metinler › "Şablonu taslağa yükle" ile alınır (`POST /legal/admin/templates/:kind`) ("hukuki danışmanlık değildir" notlu). Şablon notu ya da `[BÜYÜK HARFLİ]` boş alan varken yayımlanamaz.
- **Zorunlu** metinler (`required`, öntanımlı aydınlatma + kullanım şartları): kayıtta ayrı onay kutusuyla istenir (yoksa 400); yeni sürüm yayımlanınca kullanıcı girişte tam ekran onay (LegalGate) görür. **İsteğe bağlı** rızalar (pazarlama, çerez, açık rıza) ayrı kutudur, hizmetin şartı değildir; Veri ve gizlilik sayfasından geri alınır (`revoked_at`, kayıt silinmez).
- **Kabul kaydı:** kullanıcı, belge, tür, sürüm, kaynak (`register`/`gate`/`settings`), zaman, IP, tarayıcı.

## 4. KVKK

- **Müşteri (veri ilgilisi):** `GET /customers/:id/kvkk-export` (JSON: kişi, defter, ödemeler, satışlar, teklifler, işler, çekler, taksitler, teklif talepleri, randevular, provalar, bildirimler) ve `POST /customers/:id/anonymize` (hareketi olsa da kişisel bilgiler silinir). Yalnız işletme yöneticisi; ikisi de denetim kaydına yazılır.
- **Kullanıcı:** `GET /legal/me/export` (hesap, üyelikler, kabuller, işlem geçmişi; parola özeti yok).

## 5. İşletme verisinin dışa aktarımı

`GET /compliance/shop-export` (yönetici/sistem sahibi): işletmenin tüm tabloları tek JSON'da, **akışla** (1000'er, dosya tutan tabloda 4'er satır, anahtar sıralı; bellekte tutulmaz). Tablolar kod listesi değil `ShopScopedEntity`'den türeyen varlıklardan bulunur (yeni dükkân tablosu kendiliğinden dahil); bu sınıftan türemeyenler (işletmeler arası satışlar, vitrin, yorumlar, talepler) `EXTRA_TABLES`'ta sütun sütun sayılır; her sorguda işletme koşulu. Fotoğraf ve dosyalar JSON'da base64 metindir, CSV'de yalnız boyutları yazar. Sistem sahibinin işletme notu verilmez. Parola, jeton, anahtar gibi sütunlar dışarıda kalır. `?format=csv&table=<ad>` ile Excel'de açılan tek tablo CSV (formül enjeksiyonuna karşı önekli). Arayüz: Veri ve gizlilik.

## Bilinen sınırlar

- `data_subject_requests` (talep takip tablosu) ve işletme kapatma/`closing` akışı yok; talepler denetim kaydında izlenir.
- Dışa aktarım anlıktır (arka plan işi/ZIP değil); çok büyük işletmede tarayıcı indirmesi uzun sürebilir.
- Yerel sunucuda (replika) kabul kayıtları o sunucuda kalır.
- Çerez onayı arayüzü yok (yalnız metin türü ve rıza kaydı hazır); uygulama yalnız zorunlu depolama kullanır.
