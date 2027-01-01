# Stok defteri, sayım, toplu içe aktarma ve kurulum sihirbazı

Kod: `backend/src/modules/stock/` · arayüz: `frontend/src/features/stock/`, `frontend/src/features/setup/`.
Kullanıcı anlatımı: [REHBER.md](REHBER.md) §4.5 ve §3.10.

## 1. Stok hareket defteri (`stock_movements`)

Stok seviyesini (`stock_levels`) değiştiren **her** işlem aynı transaction'da bir satır bırakır. Tek yazma noktası
`PlatesService.adjustStock` (+ tabaka tükenme/geri alma yolları); satır `stock/stock-ledger.ts › recordMovement` ile yazılır.
Değişmez kural: bir (kalem, depo, sahip) seviyesinin bakiyesi = o üçlünün hareketlerinin toplamı
(`stock-ledger.spec.ts`, canlı denemede SQL ile de doğrulanır).

| `type` | Nereden |
| --- | --- |
| `initial` | Kalem açılırken verilen miktar, toplu içe aktarma, defter öncesi stok için açılış devri |
| `purchase` | Satın alma (`refType=purchase`) |
| `sale` | Satış (`refType=sale`); tabaka kesiminde miktarı 0 olan bilgi satırı ("Kesim: boy 500 mm düştü") |
| `processing` | İş tamamlama/oluşturma düşümü (`refType=processing_job`) |
| `transfer_in` / `transfer_out` | İşletmeler arası satış: alan tarafta giriş, satan tarafta çıkış (`refType=shop_transfer`) |
| `ownership` | Konsinye sahiplik devri (çıkış + giriş çifti) |
| `count` | Onaylanmış sayım farkı (`refType=stock_count`) |
| `return` | Satış/iş iptali ve silmede geri ekleme |
| `adjustment` | Neden verilmeyen diğer değişimler |
| `depletion` | "Tamamını sat" ya da tabakanın tükenmesi (seviyelerin kalanı çıkış olarak yazılır) |

- `quantity` işaretlidir (giriş +, çıkış −); `balance_after` o seviyenin hareket sonrası bakiyesidir.
- Kaynak belge sonradan oluşuyorsa (satış, alış, işletmeler arası belge) satırlar önce `ref_id` boş yazılır, belge kaydedilince
  `linkMovements` ile bağlanır.
- Tabakada seviye 1 adettir; kısmi kesim adedi değiştirmez (0 miktarlı bilgi satırı), tükenince −1, iptalde +1 yazılır.
- **Açılış devri:** `main.ts` açılışta `backfillStockOpening` çalıştırır (yalnız merkez/tek sunucu); bakiye ile hareket toplamı
  arasındaki farkı `initial` satırı olarak yazar. Fark yoksa hiçbir şey yazmaz (tekrarı zararsızdır).
- Okuma: `GET /stock/movements` (sayfalı, filtreli), `GET /stock/movements/export` (CSV, en çok 50 000 satır). Kalem geçmişi
  `?plateId=`. CSV hücreleri `common/utils/csv.util.ts` ile kaçışlanır: ayraç/tırnak/satır sonu tırnağa alınır, formül
  başlatan (`= + - @`) metnin başına `'` konur.
- Eşitleme: `ShopScopedEntity`'dir, `sync-tables` tabloyu kendiliğinden tanır; satırlar işlemle birlikte yeniden oynatılır.

## 2. Stok sayımı (`stock_counts`, `stock_count_lines`)

1. **Aç** (`POST /stock/counts`, "Stok ve depo" yazma izni): kapsam depo ve/veya kategori. Kapsamdaki işletme stoğu
   seviyelerinin o anki miktarı satırlara `expected_qty` olarak yazılır (en çok 3000 satır). Konsinye stok sayılmaz.
2. **Say** (`PUT /stock/counts/:id/lines`, toplu; `POST …/lines` listede olmayan kalemi ekler): `counted_qty` yazılır, **stok değişmez**.
   Satır sayıldığında (ya da sayı değiştiğinde) `expected_qty` o anki stokla yenilenir: sayım açıkken satılan mal sayılırken
   rafta olmadığı için ikinci kez düşülmez. Aynı sayının yeniden gönderilmesi (otomatik kayıt) beklenen miktarı değiştirmez.
3. **Onayla** (`POST …/approve`, yalnız işletme yöneticisi/sistem sahibi): sayılan her satırda `fark = sayılan − expected_qty`
   `type=count` hareketi olarak uygulanır (arada olan satış/alışlar korunur; negatife düşüşe izin verilir). Sayılmamış satırlar ve
   arada tükenen/silinen kalemler atlanır. Onay `audit_logs`'a özetle yazılır.
4. **İptal** (`POST …/cancel`): stoğa dokunmaz. Kapanmış (onaylı/iptal) sayım değiştirilemez.

## 3. Toplu içe aktarma (`/stock/import/:kind/*`, `kind` = `materials | customers | suppliers`)

- `GET …/template?format=xlsx|csv` şablon (xlsx'te ilk sayfa yalnız başlık; ikinci sayfa açıklama/örnek, okunmaz).
- `POST …/preview` ve `POST …/apply` (multipart: `file`, `mode=skip|update`). Durum sunucuda tutulmaz: uygulama aynı dosyayla
  yeniden doğrular. **Hatalı satır varsa `apply` 400 (`IMPORT_HAS_ERRORS`) döner ve hiçbir şey yazılmaz**; aksi halde tüm yazma tek
  transaction'dadır.
- Sınırlar: 2000 satır, 5 MB (multer + servis denetimi); yalnız `.xlsx`/`.csv` (`.xlsm`, `.xls` reddedilir). xlsx zip merkez
  dizininden açılmış boyut ≤ 60 MB doğrulanır (zip bombası). **Formül hücreleri yok sayılır** (yalnız düz değer okunur, uyarı verilir).
  CSV: UTF-8 (BOM'lu/BOM'suz) ya da Windows-1254; ayraç `;` `,` sekme otomatik.
- İzin: türe göre yazma izni elle denetlenir (malzeme → `stock`, cari → `customers`, tedarikçi → `purchases`). Dosya yükleyen
  uçlar `@PrimaryOnly` (yerel sunucuda merkezde yapılır); işletme başına saatte 20 istek.
- Yinelenen: müşteri/tedarikçide vergi no → normalize telefon → (ikisi de yoksa) katlanmış ad; malzemede **stok kodu** (yalnız stoktaki kalemi bulur; stokta olmayan kod hatadır, yeni kalemin kodunu sistem verir). Dosya içi
  yinelenen satır atlanır. `update` kipi yalnız dosyada dolu alanları yazar (müşteri/tedarikçi); malzemede yalnız satış fiyatı ve
  kritik seviye güncellenir, **stok miktarı değişmez** (sayımla değişir).
- Malzeme satırı `PlateIntakeService.createBatch` ile açılır (tür/marka/renk/ebat adla çözülür, yoksa açılır) ve miktar `initial`
  hareketiyle girer. Basit katalog kipinde marka/renk/kalınlık yok sayılır. Katalogda olmayan malzeme türü satır hatasıdır (sistem sahibi hariç). Ayrıntılı katalogda yeni tür onay gerektiriyorsa uygulama
  anlamlı bir hatayla durur. **Not:** katalog kayıtları (tür/marka vb.) kendi bağlantılarıyla açıldığından transaction geri
  alınırsa bu boş katalog kayıtları kalabilir; stok/cari kayıtları kalmaz.
- **Limit kancası:** `import/import-limit.hook.ts` — `IMPORT_LIMIT_HOOK` belirteci ve `assertCanAdd(shopId, kind, count)`
  arayüzü (`kind`: `plates|customers|suppliers`, `count`: eklenecek YENİ kayıt sayısı; tabakada miktar kadar). Limit paketi
  birleşince `StockModule.providers`'a `{ provide: IMPORT_LIMIT_HOOK, useExisting: LimitsService }` eklenir; o zamana dek denetim atlanır.

## 4. Kurulum sihirbazı (`shop_setups`, `/shop-setup`)

İşletme başına tek satır: `status` (`pending|completed|dismissed`), `done_steps`, `skipped_steps` (adımlar `business, catalog, stock, team`).
Satır yoksa durum türetilir: işletme ≤ 30 gün önce açılmış **ve** stok kalemi/müşterisi yoksa `pending`, aksi halde `completed`
(var olan işletmelere sihirbaz zorla gösterilmez). Okuma her üyeye açık; yazma (`steps/:step`, `finish`, `dismiss`, `reopen`) yalnız
işletme yöneticisi/sistem sahibi ve `@PrimaryOnly`. Arayüz: yönetici ilk girişte bir kez `/setup`'a yönlenir (oturum başına);
Ayarlar'dan yeniden açılır.
