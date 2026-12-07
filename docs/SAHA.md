# Saha ve üretim

Tabela/reklam atölyesinin teklif onayından teslime kadar işi: ek dosyalar, müşteri prova onayı, iş emri aşamaları + pano, keşif/montaj takvimi.
Mevcut yapıyı genişletir: iş = `processing_jobs` (iş kuyruğu), müşteri tarafı = müşteri paneli ([MUSTERI-HESABI.md](MUSTERI-HESABI.md)) ve portal.
Paralel ikinci bir iş sistemi yoktur. Kod: `backend/src/modules/field/`, arayüz: `frontend/src/features/field/`.

## Yetki modeli
| İşlem | Gereken |
|-------|---------|
| Teklif eki / provası (okuma, yazma) | `quotes` alanı (okuma / yazma) |
| İş eki / provası | `processing` (iş kuyruğu) alanı |
| Aşamaları gör, pano, işi ilerlet | `processing` okuma / yazma |
| Aşama listesini düzenle | `settings` yazma |
| Randevu listele / oluştur | `processing` okuma / yazma |
| Randevu düzenle | yönetici/sistem sahibi, ya da atanan çalışan (yalnız zaman, süre, not, durum) |
| Randevu sil, atamayı/bağlı kaydı değiştir | yalnız yönetici/sistem sahibi |

Ek ve prova uçları bağlı kaydın türüne göre alan izni arar (`AnyShopMember` + hizmet katmanında denetim). Hepsi dükkâna bağlıdır (shop scope);
başka dükkânın kaydı 404 döner. Her işlem `AuditService` ile denetim kaydına yazılır (`field_attachments`, `field_proofs`, `field_appointments`,
`job_stages`, `processing_jobs` aşama değişimi). Konumlandırma gereği mali çağrışım yoktur: aşama ve randevu stok/cari/fatura etkilemez.

## Ek dosyalar
- Doğrulama ortak yardımcıdadır: `common/files/upload-check.util.ts` (müşteri talep ekleri de bunu kullanır). Tür **imza baytlarından**
  belirlenir (PNG, JPEG, WebP, PDF); SVG/HTML/XML reddedilir. Dosya başına en çok 5 MB; kayıt başına en çok 20 ek / 30 prova sürümü ve her biri için toplam 40 MB.
  İndirme her zaman `attachment` + `nosniff` + sandbox'lı CSP ile sunulur.
- İçerik `bytea` olarak saklanır ve **yerel sunucuya eşitlenmez**: `field_attachments` ve `field_proofs` `NO_CAPTURE_TABLES`'tadır; uçlar `@PrimaryOnly` (yerel sunucuda 409).
- `customerVisible` (yalnız işlerde, varsayılan **false**): işaretli iş ekleri müşteri panelinde (`/customer-panel/job-files`) ve portalda (`/portal/:token/files`) görünür.

## Prova onayı
- İşletme teklif ya da işe **prova** yükler; sürüm kayıt başına 1'den artar (Prova 1, 2 …). Yeni sürüm önceki `pending` sürümü `withdrawn` yapar.
- Müşteri **güncel bekleyen** provayı onaylar (`approved`) ya da not yazarak düzeltme ister (`revision`, not zorunlu). Yanıt tek `UPDATE … WHERE status='pending'`
  ile yazılır (çift tıklama/yarış ikinci kez işlemez). Kaydedilenler: zaman, IP (`req.ip`), kanal (`panel` | `portal`), yanıtlayan adı, not.
- Görünürlük (`field-customer.service.ts › customerVisibility`):
  - Panel: teklif provası, teklifin müşteriye görünür olmasına (gönderilmiş, kendi talebi ya da etkin bağlı cari) ve açık işletmeye bağlıdır; iş provası kendi talebinden açılmış
    teklifin işi ya da etkin bağlı cari kaydındaki iş içindir.
  - Portal: jeton müşterinin dükkânını belirler; teklif provası `buyer_customer_id` = müşteri ve taslak değil; iş provası `customer_id` = müşteri.
  - Geri çekilen (`withdrawn`) sürümler müşteriye gösterilmez ve indirilemez. Başka müşteri/hesap 404 alır.
- Bildirim: müşteri yanıtı mevcut `customer-portal.activity` olayıyla işletmenin Telegram grubuna (satış konusu) gider. Müşteri panelinde bekleyen prova
  sayısı `summary.proofsAwaiting` olarak (Siparişlerim sekmesi rozeti) görünür. Müşteriye ayrı bir bildirim kanalı yoktur (panel/portal bağlantısı).

## İş emri aşamaları ve pano
- `job_stages`: işletmenin sıralı aşamaları. Tanım yoksa ilk okumada varsayılan beşi yazılır: Tasarım, Onay, Üretim, Montaj, Teslim.
  `PUT /field/stages` listeyi toptan değiştirir (2–12 aşama, ad tekil, ≤ 40 karakter); üzerinde aktif (bekleyen/işlenen) iş olan aşama silinemez (409).
- `processing_jobs.stage_id` + `stage_changed_at`: işin aşaması. Üretim durumundan (`status`) bağımsızdır.
- `job_stage_history`: her değişim (nereden, nereye, kim, not); aşama adı o günkü haliyle saklanır.
- Pano: `GET /field/board` aktif işleri aşama sütunlarına koyar (+ "Aşamasız"); düğmeyle ilerletilir (`POST /field/jobs/:id/advance`), sürükle-bırak yoktur.
- Müşteri panelinde (`orders.jobs[].stage`) ve portalda (`documents.processing[].stage`) **yalnız aşama adı** görünür; geçmiş, not, kullanıcı, maliyet, makine görünmez.

## Takvim
- `field_appointments`: tür (`survey` keşif, `install` montaj, `delivery` teslim), başlık, `starts_at`, süre (5–720 dk), adres, `assignee_ids` (dükkân üyeleri), not, durum
  (`planned` | `done` | `cancelled`); isteğe bağlı `job_id` / `quote_id`.
- Çakışma: aynı çalışan + kesişen aralık (bitiş = başlangıç çakışma sayılmaz; iptaller sayılmaz) → yanıtta `conflicts` döner, kayıt engellenmez (`field.util.ts › findConflicts`).
- `GET /field/appointments/mine?from&to` oturumdaki çalışanın randevuları ("Bugünkü işlerim"; aralık verilmezse Türkiye gününe göre bugün).

## Tablolar
Bkz. [DATABASE.md › Saha ve üretim](DATABASE.md). Uçlar: [API.md › Saha ve üretim](API.md).

## Bilinen sınırlar
- Dosya/prova yalnız merkezde (yerel sunucuda yüklenemez). Aşama ve randevu yerelde de çalışır ve eşitlenir.
- Takvim bildirimi/hatırlatması yok; müşteriye randevu görünmez.
- Aşama değişimi müşteriye ayrıca bildirilmez (panelde/portalda adı görünür).
