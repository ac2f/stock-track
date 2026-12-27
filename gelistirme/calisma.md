# Çalışma notları: StockTrack

## Proje
Reklam, tabela ve malzeme işleme atölyeleri için stok, teklif, üretim kuyruğu, cari ve tahsilat programı. Atölye sahibi ve çalışanları bilgisayardan ve telefondan kullanır; birden çok işletmeye kiralanabilir.

## Komutlar (çalıştığı görülenler)
| İş | Komut | Süre |
|---|---|---|
| Sunucu testleri | `cd backend && npx jest --maxWorkers=1 --shard=1/3` (2/3, 3/3 ile aynı anda) | toplam ~20 sn |
| Ön yüz testleri | `cd frontend && npx vitest run` | ~15 sn |
| Tür denetimi | `npx tsc --noEmit -p .` (ikisinde de) | ~10 sn |
| Derleme | `cd backend && npx nest build` | ~10 sn |
| Yerelde açma | Postgres + `.env.example` değerleri ortam değişkeniyle, `node dist/main.js`; ön yüz `npx vite --host 127.0.0.1` | 5 sn |

Docker'da sunucu saati UTC'dir: tarih işlerini `TZ=UTC` ile de dene. Yerel deneme veritabanı `stocktrack_e2e` (yalnız örnek veri).

## İzinler
- "Daima her depoda master branşını kullan": test edilmiş iş commit edilir, çalışma dalına ve master'a gönderilir.
- Zorunlu hata düzeltmesi için onay istenmez; yeni özellik ve tasarım değişikliği önce öngösterim ve onay ister.
- 27.12.2026, başka sohbetten iletilen sözü: "Mutabakat dışında özellik araması yapmasını istiyorum, tek tur değil devam eden bir geliştirme sürecine başlasın." → döngü sürer; mutabakat için yeni fikir yazılmaz (hata düzeltilir).
- 27.12.2026: "2) önerdiklerine katılıyorum 3) -3 hariç önerdiklerine katılıyorum" → fikir 2 ve 3 onaylandı (yeni sütunlar defterde yazdığı kadar).
- 27.12.2026, başka sohbetten iletilen sözü: "Her değişiklikte commit ve push yapılsın ki kullanım hakkım biterse yarıda kesilmiş kalmasın." → her düzeltme bitince ayrı commit ve push. Yarım iş yalnız çalışma dalına, testleri geçen iş master'a.
- Var olan dosyalarda prettier çalıştırılmaz. Pull request istenmeden açılmaz.
- Kalanı SKILL.md'deki gibi.

## Harita
| Parça | Ne yapar | Nerede | Test | Risk | Son tur, bakış yolu, sonuç |
|---|---|---|---|---|---|
| Cari, tahsilat, ekstre | Borç, tahsilat, borç kapatma, ekstre | `customers`, `payments` | iyi | yüksek | T1: taze değişiklik, rastgele, aynı anda → 7 hata |
| Banka mutabakatı, gider | Ekstre yükleme, eşleştirme, gider | `bank-reconciliation`, `expenses` | orta (servis testsiz) | yüksek | T1: verilen sözler → 2 hata |
| Teklif | Hazırlama, onay, dönüştürme, makine, nihai fiyat | `quotes` | iyi | yüksek | T1: yalnız çift dönüştürme denendi, sağlam |
| Stok ve malzeme | Plaka, parça, sayım, transfer | `materials`, `stock`, `warehouses` | iyi | yüksek | T2: okuma, uçlar, rastgele (269 dizi) → 5 hata; T27: sayım, içe aktarma, ikinci depo → 8 hata |
| Üretim kuyruğu | İşler, tekrar eden işler, saha | `processing`, `field` | orta | yüksek | T2: iki yanıt, sıra bozma → 3 hata; T8: süzülüyken sürükleme → 1 hata; T18: saha ve tekrar eden işler, aynı anda ve boşaltma → 7 hata |
| Mali işler | Fatura taslağı, taksit, KDV, kur | `fiscal`, `einvoice`, `currency` | orta | yüksek | T7: gece ve yılbaşı saati → 1 hata (11 kayıt türünde); T14: KDV ve kur, rastgele → 2 hata |
| Raporlar | Pano, kâr, makine kazancı | `reports` | orta | orta | T3: iki yanıt (4 rapor + cari, 450 adım) → 7 hata; stok değeri ayrıntılı bakılmadı |
| Yetki, işletmeler, lisans | Giriş, dükkân ayrımı, limit | `auth`, `shops`, `licensing`, `platform` | iyi | yüksek | T4: bütün uçlar yanlış hesapla denendi, sağlam; T19: süre ve sınırlar → 4 hata |
| İşletmeler arası, vitrin | Transfer, talep, vitrin | `shop-transfers`, `showcase` | orta | orta | T15: transfer, aynı anda ve rastgele → 4 hata; T16: vitrin ve yorumlar → 5 hata |
| Müşteri paneli ve paylaşım | Portal, hesap, teklif bağlantısı | `customer-accounts`, `portal` | orta | yüksek | T4: yetki ve gizlilik → sızıntı yok, 2 hata |
| Bildirim, Telegram | Hatırlatma, sabah özeti, bot | `notifications`, `telegram` | orta | orta | T9: sabah özeti → 2 hata; T17: borç hatırlatması ve bot → 8 hata |
| Yedek, eşitleme, kurulum | Yedek, çevrimdışı sunucu | `backups`, `sync` | orta | yüksek | T11: yedek → 8 hata; T13: eşitleme, iki tarafta rastgele iş → 8 hata; kurulum betiği bakılmadı |

## Yarım iş
Yok. Onaylı fikirler: 2 (teslim günü, kararlar 1a 2a 3a) ve 3 (fire, kararlar 1a 2a 3b; teklifte uyarı YOK). Fikir 2 bitti (T5, T6, T8, T9). Fikir 3 bitti (T12). Fikir 4, 6 ve 7 karar bekliyor, 5 iptal. Fikir 8 ve 9 karar bekliyor. Sıradaki: hata arama (19; teklif satırında müşteri malı ile karışık sahiplik; belgeler/PDF hiç bakılmadı).

## Commit bekleyenler
Yok.

## Bulgular
T1 (27.12.2026, kısaltıldı)
1-9. Aynı anda borç kapatma borcu birden çok siliyor, tahsilatı çoğaltıyordu (kilit: `lockBalance`, `requireDebt`); kapatma düzeltilince bakiye ve indirim günü kayıyordu; geri alınan indirim ödemeyi yutuyordu; ekstre sırası (`sortLedger`); ödeme gün sınırı (`tr-day.util.ts`); silinen tahsilat bankada "eşleşti" kalıyordu (`release-match.ts`); Türkçe harfsiz banka adı tanınmıyordu.
Sağlam: sıralı işlemlerde bakiye = defter = ekstre; KDV'li tahsilat düzeltme/silme; aynı teklifi iki kez dönüştürme (409).

### T2 (27.12.2026): stok ve üretim kuyruğu (kısaltıldı)
10-17. Düşmeyen işin silinmesi stoğu artırıyordu; bitmiş iş yeniden bitirilince tutar değişiyordu; iptal edilip yeniden bitirilen işe borç yazılmıyordu; başka depodaki malzemeyle iş bitmiyordu; eksi metrajda iş silinemiyordu; aynı tabaka iki satırda satılıp silinince iki katına çıkıyordu; sayım açıkken satılan mal iki kez düşüyordu; yedi listede gün sınırı kayıyordu.
Düzeltmeden önce bozulan kayıtlar kendiliğinden düzelmez; stoğu sayımla düzeltilir.

### T3 (27.12.2026): raporlar (kısaltıldı)
18-24. Dönemin son gün gideri sayılmıyordu; aynı ay ekranda kâr, dosyalarda zarardı (`profitLoss` artık `ProfitAnalysisService.analyze`); kâr-zarar dosyası seçili dönemi değil hepsini indiriyordu; geçmiş dönem yaşlandırması sonraki borçları gösteriyordu; kuyruk özeti dövizi TL gibi topluyordu; ay sınırı sunucu saatindendi; "8.0000 adet".
Sağlam: pano = kâr analizi = makine kazancı = kâr-zarar; yaşlandırma toplamı = toplam alacak.

### T4 (27.12.2026): yetki ve müşteri paneli (kısaltıldı)
25-26. Panel, portal ve takvimde malzeme adı "İş"/"Kalem" görünüyordu (`line-name.loader.ts`); teklif son gününde "süresi dolmuş" sayılıyordu (`validityPassed`).
Sağlam (canlı): oturumsuz 574 uç; müşteri hesabı işletme uçlarında 403; komşu işletme yöneticisi 4.765 deneme, veri dönmedi. İzinsiz çalışanın form listelerini görmesi bilerek açık → Sorular 2.

### T8 (27.12.2026): güne göre sıralama (kısaltıldı)
29-30. Süzgeç açıkken sürüklenen iş görünmeyenlerin önüne atlıyordu (`placeInSlots`); satış ve alım listesinde malzemenin türü eksikti.

### T9 (27.12.2026): sabah özeti (kısaltıldı)
31-32. Tükenen tabakanın işi "Hizmet" görünüyordu; uzun plaka listesi öbür bölümleri mesajdan düşürüyordu (`ROW_STEPS`).

### T10 (27.12.2026): fire raporu (kısaltıldı)
33. İptal edilen işin stoğa eklenmiş kalan parçası stokta kalıyordu (`withdrawOffcuts`). Fire: `waste.util.ts`, `waste-report.service.ts`; 473 rastgele kesimde bağımsız sayımla aynı. Aynı tabakanın satış + işlemede iki kez düşmesi belgelenmiş davranış.

### T11 (27.12.2026): yedek alma ve geri yükleme (kısaltıldı)
34-40. Yarım kesilmiş yedek "tamamlandı" diyordu (`inspectDump`); hatalı geri yükleme veritabanını yarım bırakıyordu (`--single-transaction`); eski sürüm yedeği yüklenemiyordu (`CLEAR_SCHEMA_SQL`); yükseltme öncesi yedek ilk gece siliniyordu; yarım dosya yedek gibi duruyordu (`.partial`); gizli anahtarın üzerine yazılıyordu; boş `keep` bütün yedekleri siliyordu.
41. Fare üstüne gelince renkli düğmelerin yazısı kayboluyordu (`styles/buttons.test.ts`).
Araç notu: arayüz sunucusu `vite.sh ac|kapat` ile, tek kapıda; veriyi silen deneme yalnız ayrı veritabanında. Telegram'a gerçek gönderim denenmedi.

### T12 (27.12.2026): fire sıralaması
Fikir 3 bitti. `sumWaste` + `rankWaste` (`waste.util.ts`), malzeme ebatsız adla (`MaterialPlate.kindName`) toplanır. Sağlam: 36 rastgele kesim, malzeme ve iş sırası bağımsız sayımla birebir; malzemelerin ve işlerin toplamı = genel toplam.

### T13 (27.12.2026): merkez-yerel eşitleme (kısaltıldı)
42-49. Boş yerel sunucu başlayamıyordu; yerel sayım merkezde başka ürüne yazılıyordu (`stableId`); stok kodu ve teklif bağlantısı değişiyordu; 80'den çok kayıtlı işlem ve 100 KB'ı geçen paket duruyordu; süreler merkeze varış saatiyle ölçülüyordu; belge kalemleri karışık sıradaydı (`line-order.ts`).
Kural: okunan satırlardan sırayla kayıt açılıyorsa `ShopContext.keepOrder`, "şimdi" için `ShopContext.now()`. Eşitleme ajanı bu depolarda değil: 23505 kuralı (`SYNC.md` § tur) ajana da eklenmeli, denenmedi.

### T14 (27.12.2026): KDV ve kur (kısaltıldı)
50-51. Onaylı teklifte fiyat düzeltmesi, pazarlıkla belirlenmiş başka işin tutarını bozuyordu (`repriceJob`; eski yanlış tutarlar kendiliğinden düzelmez); günle girilen dövizli kayıt o günün kurunu görmüyordu (`rateMoment`). Sağlam: 60 rastgele teklifte önizleme = sonuç = bakiye farkı.

### T15 (27.12.2026): işletmeler arası işlem (kısaltıldı)
52-55. KDV'li satıcıda onaylanan tutar ile cari farklıydı; aynı anda onayda çift cari (`lockLinked`, eskiler birleştirilmez) ve çift ürün türü (`inOrder`, yalnız tek süreçte korur); iki satırda aynı kalem stoğu aşıyordu.
Araç notu: `komsu` satıcı olmalı (sistem sahibi iki tarafı yönettiğinden teklifi kendiliğinden onaylanır).

### T16 (27.12.2026): vitrin ve yorumlar (kısaltıldı)
56-60. Yanıtla yorum "düzenlendi" görünüyordu; gizlenen yorum yeniden yazılınca yayına dönüyordu (`hiddenBefore`); hesaplayıcı sınır ölçüde alt kademeyi alıyordu; "İşletme" etiketi; süresi dolmuş öne çıkarma.

### T17 (27.12.2026): Telegram botu ve borç hatırlatma (kısaltıldı)
61-68. Oturumu düşmüş "Evet, kapat" düğmesi başka müşterinin borcunu siliyordu (TypeORM `where: { id: undefined }` tuzağı; onay artık tek kullanımlık anahtarlı); vazgeçilen seçim sonraki tahsilata taşınıyordu; grupta kişiler karışıyordu (`actAs`); belirsiz tutar; susan bot; kiralaması dolmuş işletme; Markdown; hatırlatma saati.

### T18 (27.12.2026): tekrarlayan işler, saha, boşaltılan alanlar (kısaltıldı)
69-75. Aynı anda basışta çift iş, gün kayması, anonim müşteriye iş, prova onayının ezilmesi, aşama geçmişinde çift satır, ayrılmış çalışanın randevusu, boşaltılan alanın gönderilmemesi.

### T19 (27.12.2026): lisans ve paket sınırları (kısaltıldı)
76-79. Şube ana işletmenin uzatılan süresini ve askısını almıyordu (`licensing/branch-sync.ts`); aynı anda içe aktarma cari sınırını aşıyordu; "pasife alın" yazısı olmayan seçeneği gösteriyordu. Eskiden geride kalmış şube bir sonraki uzatmada eşitlenir.

### T20 (27.12.2026): stok değeri ve malzeme maliyeti (kısaltıldı)
80-84. m² maliyeti kalan ebada ya da standart ebada bölünüyordu (`plate-cost.service.ts` alındığı ebada böler); toplu alışta öteki tabakalar türün son alışını alıyordu; işten kalan parça özelliklerini kaybediyordu; alış süzgeci. Rapor değerleri canlı hesaplanır, geçmiş kâr da değişir.

### T21 (27.12.2026): kurulum betikleri (kısaltıldı)
85-88. `--reset` yedekleri ve şifre anahtarını siliyordu; güncelleme `.env` eklerini siliyordu; 2 dakikada açılmayan güncellemeye "sıfırlayın" deniyordu; eski parola yazısı. Test: `bash scripts/test_kurulum.sh`. Gerçek Docker ve Windows'ta denenmedi.

### T22 (27.12.2026): teklif, müşterinin yanıtı (kısaltıldı)
89-92. Müşteri görmediği yeni fiyatı onaylıyordu (`quote-revision.ts` izi, 409); yeniden gönderilen teklife yanıt veremiyordu; aynı anda onay/ret tutarsız kalıyordu (yanıt teklif kilidi altında); hatırlatma sayacı sıfırlanıyordu. Müşteri panelinin ekranı canlı denenmedi.

### T23 (27.12.2026): cari
93. **Cari bilgisi düzenlenirken aynı anda hareket yazılınca bakiye defterden ayrılıyordu** (25 carinin 4'ü): okunan satırın tamamı geri kaydediliyordu. Yalnız gelen alanlar yazılır (`definedFields`). Aynı kalıp stok kalemi düzenleme ve perakende fiyatta stok adedi için vardı (orada koddan görüldü, yarış canlı üretilmedi).
94. Borca göre sıralı listede bakiyesi eşit cariler sayfalar arasında kayıyordu: 436 carinin 34'ü hiç görünmedi. İkincil sıra kimlik; satış, iş ve gider listesine de eklendi (oralarda koddan görüldü).
95. Hareketi olmayan ama emanet malzemesi duran cari silinince malzeme sahipsiz kalıyordu. Emanet, çek, taksit de kayıt sayılır → anonimleşir.
96. Ekstrede yalnız bitiş günü seçilince, o günden sonra borç kapandıysa ekstre boş ve 0 çıkıyordu.
97. Eksi açılış bakiyesi kaydediliyor, bakiyeye yansımıyordu: müşteri artık alacaklı başlar. API'den gelen grup, özel indirim ve Telegram kimliği yeni caride düşüyordu.
Çalıştırılan: sunucu testleri, tsc, eslint; 93-97 ayrı veritabanında önce/sonra. Ön yüz değişmedi, koşulmadı. Örnek veritabanında defterden ayrılmış bakiye: 0.

### T24 (27.12.2026): satın alma ve tedarikçi
98. **Tabakada "azalan stok" yanlıştı**: kayıt başına adet hep 1 olduğu için 4 tabaka dururken seviye 2 dört ayrı uyarı veriyordu (öneri, sabah özeti, pano sayısı). Aynı tabakalar birlikte sayılır (`low-stock.util.ts`).
99. Standart ebadı kayıtlı olmayan tabakanın alımı ekrandan hiç kaydedilemiyordu ("en ve boy tanımlı olmalı", soracak alan yok). Form en/boy sorar (`needsSheetSize`).
100. Metre/adet alımının stok hareketi alış belgesine bağlanmıyordu (`linkMovements` girişten önce çağrılıyordu). Eski hareketler bağsız kaldı.
101. Fiyatı boş bırakılan alım tedarikçinin liste fiyatını 0 yapıyor, teklifteki ortalama düşüyordu; "en ucuz" da kura bakmadan seçiliyordu (10 USD < 100 TL). 0 fiyat yazılmaz ve sayılmaz.
102. Tedarikçiye giden sipariş metni metre ve kg malzemede "adet" yazıyordu; alım formu ve geçmişi kg'da aynı. Stok hareketi CSV'si Türkiye saatinden 3 saat geriydi; alım geçmişi günü UTC'ye göreydi, para birimi hep TL görünüyordu (koddan).
Sağlam: başka işletmenin tedarikçisi reddediliyor (403).

### T25 (27.12.2026): müşteri paneli, düzenlemede müşteri değişimi, son tabaka
103. **Teklif düzenlenirken müşteri değiştirilince "kaydedildi" deniyor, eski müşteri kalıyordu**: eager yüklenen `buyerCustomer` nesnesi kayıtta kimliği eziyordu. Giderin türü/projesi aynı (sütun yazılır). Eski yanlış kayıtlar düzelmez. Öteki eager ilişkiler okundu, aynı hata bulunmadı.
104. Teklif başka müşteriye çevrilince talebi açan hesap teklifin no ve tutarını görmeye devam ederdi (103 yüzünden bugüne kadar oluşamıyordu). `requestQuoteSql` ve talep sorguları alıcıyı da karşılaştırır.
105. İşletme teklifi hazırlarken müşteri "Teklif hazır / Teklif null: ₺0,00" görüyordu (`requestLabel`, `requestQuoteText`). Açılamayan ayrıntı sonsuz yükleniyordu, şimdi nedeni ve geri düğmesi var (koddan).
106. Aynı anda gönderilen bağ isteği 4 kayıt açıyordu; talep sınırı da işlem içinde, hesap kilidiyle sayılır (`lockAccount`; sınır aşımı eski sürümde canlı gösterilmedi).
107. Başka hesaba bağlanmış cariye ait davet kodu "Bu kayıt zaten var" diyordu; şimdi "geçersiz". Onayda o carinin açık daveti, cari silinince/anonimleşince hesap bağı kapanır.
108. **Son tabaka da kullanılınca kalem satın alma önerisinden, panodan ve sabah özetinden düşüyordu.** Son 30 günde tükenen tabaka 0 adetle sayılır; yeni alınan tabakaya uyarı seviyesi geçer.
"İşletme gördü" yazımı iptal edilen talebi yeniden açamaz (koşullu; yarış canlıda üretilemedi).

### T26 (27.12.2026): giderler, silinip yeniden eklenen kayıtlar
109. **Gider listesinde, CSV'de ve gider raporunda tür ve iş adı hep boştu** ("—"): sorgu kurucusu eager ilişkileri getirmez. Banka hareketi listesinde banka adı da aynı. Silinen türün adı eski giderlerde artık görünür.
110. **Formdan girilen sürekli gider "bekliyor" kalıyor, "Ödendi" ile ikinci kez yazılabiliyordu** (`refreshExpenses`; "Ödendi" liste yenilenene dek kapalı).
111. Gider listesi 50 kayıttan sonrasını göstermiyordu, CSV yalnız 50 satırdı. Sayfalama ve `fetchAllExpenses`. Rapor tablosu 1.000 satırda kesiliyordu (koddan).
112. **Silinen kayıt aynı ad/kodla yeniden eklenemiyordu** ("zaten var"): gider türü, araç, depo, makine, malzeme türü, banka hesabı, tedarikçi fiyatı (son ikisi: fiyat yeni sürümde canlı, banka koddan). Merkez depo silinince bütün stok girişi duruyordu. `createOrRevive` eskiyi geri açar; malzeme türünde yeni kod.
113. Ayın 29-31'i sürekli giderde vade 28 yazılıyordu. Geçersiz para birimi 400.
114. Anonimleştirilen carinin teklif taleplerinde ad, telefon, e-posta, vergi no kalıyordu. Sabah özetindeki tekrarlayan iş sayısı anonimleri de sayıyordu.
115. Müşteri panelinde "Tüm iller" seçilince profildeki ile geri dönüyordu; başka ildeki işletmeye talep gönderilemiyordu.
Rehber tedarikçi ödemesini gider yazdırıyordu (kârdan iki kez düşer); düzeltildi, fikir 8 bundan çıktı.
Sağlam: başka işletmenin gider türüne bağlama 403.

### T27 (27.12.2026): sayım, içe aktarma, depo
116. **Excel'den içe aktarmada sayı hücresindeki üç ondalıklı değer bin katına çıkıyordu** (12,125 ₺ → 12.125 ₺; 2,125 → 2.125): `cellText` noktalı yazıyor, `parseNumber` binlik sanıyordu. Eskiden yanlış girmiş kayıtlar düzelmez.
117. Sayımda 0 yazılan tabaka listede tam ebadıyla kalıyor, yeniden satılabiliyordu (`removeMissingSheet`). Tabakaya 1'den çok yazılınca tek kayda 3 adet biniyor, birinin satışında üçü birden düşüyordu (`assertSheetCount`).
118. Tükenmiş/silinmiş kalemin stok kodu yeniden kullanılınca içe aktarma satır göstermeden toptan "zaten var" diyordu; şimdi satırı ve nedeni yazar.
119. İçe aktarmada telefonsuz satır, telefonu kayıtlı aynı adlı cariyi ikinci kez açıyordu.
120. İçinde mal olan depo silinebiliyordu (yalnız API); şimdi 409.
121. **İkinci depodaki adet/metre malı satılamıyordu** ("Mevcut: 0"); işi bitince de stoktan sessizce düşmüyordu: ekran depo sormuyor, hep `MERKEZ` seçiliyordu. `resolveDefault(…, needs)` malın durduğu depoyu seçer. Eskiden düşmeyen işler düzelmez, sayımla düzeltilir.
122. **Müşteriye devredilen tabakanın işi/satışı iptal edilince tabaka işletme stoğunda da beliriyordu** (`restoreSheet`; son tüketim hareketinin seviyesine döner).
123. Stok hareketi CSV'sinde "Kaynak" İngilizceydi (`SOURCE_LABELS`).
Sınır: tek satışta kalemler ayrı depolardaysa satış en çok kalemi karşılayan depodan düşer, öteki kalem "Yetersiz stok" der (satışın tek deposu var).

### T28 (27.12.2026): silinen carinin kalan izleri, müşteri malı
124. **Cari silinince/anonimleşince kişisel bilgisinin kopyaları kalıyordu**: giden bildirim metni ve değişkenleri, randevu adresi, prova onayındaki ad ve IP, uygulama içi bildirimdeki ad, randevu denetim izindeki adres. `customer-traces.ts`, `redactEntity`. Bekleyen bildirim gönderilmez. Kanıt yolu: benzersiz adlı cariyle her türden kayıt, sonra bütün metin sütunlarında arama (`tur28.cjs` düzeni). Eskiden silinmiş carilerin izleri kalır (soru 10).
125. Cari verisi dışa aktarımı "tüm veri" deyip çek, taksit, teklif talebi, randevu, prova ve bildirimleri vermiyordu.
126. **Müşterinin getirdiği adet/metre malı işlenince müşterinin stoğundan düşmüyordu**; hemen biten iş "Yetersiz stok" diyor, rulo işletme stoğunu eksiye indiriyordu. `stockOwnerFor` (işletmenin malı yoksa işin müşterisininki), iade `consumedOwnerOf` ile düştüğü yere. Eski işler düzelmez, sayımla düzeltilir.

## Şüpheler (kanıtlanmadı)
1. Taksitten alınan tahsilat Cari'den silinince taksit ödenmiş kalıyor olabilir. `installment.payment_id` yalnız son ödemeyi tutar, kısmi ödemeler geri izlenemez (`fiscal/installments.service.ts`). Taksitin ekranı yok, yalnız API: etkisi düşük.
2. Aynı taksite aynı anda iki ödeme: kalan, kilitten önce okunuyor.
3. Eski borç kapatmayı ödemeye çevirirken tarih değişirse saklı `balance_after` yeniden hesaplanmıyor (ekstre etkilenmez).
4. Mutabakat özeti yalnız son 300 hareketi sayıyor (`list` → `take(300)`).
5. Çalışan kasası toplamı farklı para birimlerini düz topluyor olabilir (`SUM(p.amount)`).

6. (kapandı, T5) `ProcessingService.update` artık kilitli okuyor; hata 50 denemede görülmemişti, önlem.
7. İş tamamlanırken nihai tutar dövizde bugünün kuruyla çevriliyor, tamamlanma gününkiyle değil.
8. Banka hareketi ve gider listelerinde bitiş günü (`<= :to`) saatli kayıtta dışarıda kalabilir.

9. Dövizli alış ve gider raporda kura çevrilmeden toplanıyor (`po.total_amount`, `expenses.amount`); ekrandan dövizli girilemiyor, yalnız API.
10. (kanıtlandı ve düzeltildi, T7, hata 28)
11. Mutabakat puanında gün farkı sunucu saatine göre (`daysBetween`); gece girilen tahsilatta 1 gün kayabilir, etkisi yalnız sıralama puanı.
12. Kur ve yedek zamanı dilimsiz (borç hatırlatma T17'de düzeldi): Docker'da Türkiye saatinden 3 saat geç çalışır (cron ifadesinden; canlı beklenmedi).
13. Merkez yedekten geri yüklenince yerel sunucu bunu yalnız `seq` geriyse anlar. Merkez, ajan sormadan eski `seq`'i geçerse fark edilmez; yedekten sonra gönderilmiş işlemler de yerelde "uygulandı" sayılır.

14. TypeORM boş kimlik tuzağı (hata 61): nesne alanından kimlik alan çağrılar T18'de okundu, sorunlu bulunmadı; `where: { id }` biçimindeki 160 çağrı tek tek izlenmedi.
15. Bekleyen teklif hakkı doluyken reddedilmiş teklif yeniden "gönderildi" yapılınca limit sorulmuyor (`setStatusLocked` okundu, canlı denenmedi). Belge yalnız yeni eklemeyi sınırlıyor; kuralı sıkmak davranış değişikliği olur.
16. KDV açık işletmede "KDV dahil" girilen alışın maliyeti KDV'yi de içeriyor (`unit_price`; net tutar `net_amount`'ta duruyor). `docs/MALI.md` kâr için bilinen sınır diyor; canlı denenmedi.

17. (kanıtlandı ve düzeltildi, T28, hata 124)
18. Tabaka tükenmesi anlık uyarı vermez (`reduceSheet` olay yaymıyor); sabah özeti gösterir. (Öneriden düşme: hata 108, düzeldi. Rulo/adet 0'da stokta kalıyor, sorun yok.)
19. Sonradan "Sürekli" işaretlenen gider türüne tutar girilecek yer yok.

## Sorular
1. Düzeltmeden önce silinmiş tahsilatlara bağlı eski banka hareketleri "eşleşti" kalır. Bir kez taranıp açılsın mı? (gerçek veri değişikliği)
2. Hiç izni olmayan çalışan tedarikçi telefonunu, banka IBAN'ını ve varsayılan kâr oranını okuyabiliyor (formlar için açık). Kapatılsın mı?
3. Ayın 29-31'ine kurulan aylık tekrarlayan iş Şubat'tan sonra 28'inde kalıyor (31.01 → 28.02 → 28.03 → 28.04, kanıtlı). Düzeltmek için ayın günü saklanmalı: `recurring_jobs` içine yeni sütun. Eklensin mi?
4. Yedek arayüzden en çok 20 MB yüklenebiliyor (`frontend/nginx.conf`, bütün yüklemeler için koruyucu sınır). Yalnız geri yükleme adresi için yükseltilsin mi?
5. Her yerel sunucuya bütün işletmelerin kullanıcıları (parola özetleriyle) ve dükkân kayıtları gidiyor (`scope: global`, belgelenmiş). Yalnız o dükkânların çalışanları ve sistem sahipleri gönderilsin mi? (güvenlik ayarı; koddan okundu, canlı denenmedi)
6. Kullanılmayan cari için "pasife al" seçeneği yapılsın mı? Limit sayımı bunu zaten biliyor, ekranı ve sunucu alanı yok; bugün tek yol silmek.
7. KDV açık işletmede kâr ve maliyet KDV'yi de içeriyor (`docs/MALI.md` bilinçli sınır; şüphe 16). Raporlarda KDV ayrılsın mı? Öneri: evet.
8. Elle girilen cari hareketini ve 3 günden eski tahsilatı yalnız sistem sahibi geri alabiliyor; kiralayan işletmenin yöneticisi kendi kaydını alamıyor (ekran ve sunucu aynı). İşletme yöneticisine açılsın mı? (yetki) Öneri: evet.
9. Geçmişte 93 yüzünden kaymış bakiyeler bir kez taranıp defterden düzeltilsin mi? (gerçek veri) Öneri: önce yalnız liste.
10. 124'ten önce silinmiş carilerin bildirim metni, randevu adresi ve prova onayında kalan bilgileri bir kez temizlensin mi? (gerçek veri; geri alınamaz) Öneri: evet.

## Fikirlerin teknik notları
**7. Maliyeti bilinmeyen stok:** yeri `PlateCostService.forPlates` (`source: 'manual'`, alıştan sonra gelir); `profit-analysis`, `waste-report`, `inventory-reports`, `pricing` hepsi oradan okur. Yeni sütun ya da tablo ister (tür + kalınlık/marka/varyant/renk başına fiyat). Elenen adaylar: hareketsiz stok listesi (fire raporu parçaları zaten gösteriyor), alış fiyatı artış uyarısı (dayanağı zayıf).
**1. Havaleden tahsilat:** `BankReconciliationPage.tsx` `TransactionRow` aday yoksa "tahsilatı girip tekrar arayın" diyor. `PaymentsService.create` + `BankReconciliationService.confirm` tek işlemde birleşir; aynı hareketten ikinci tahsilat için hareket satırı kilitlenmeli. Müşteri tahmini `nameOverlap` (12/12 örnek, uydurma adlarla). IBAN hatırlama yeni tablo/sütun ister: `bank_transactions.counterparty_iban` zaten dolu, eşleşmiş geçmişten de türetilebilir.
**2. Teslim günü:** `processing_jobs` içinde termin sütunu yok (`processed_at`, `completed_at`, `queue_order` var). `quote_items.item_date` işin `processed_at`'ine gidiyor, termin değil. `field_appointments` türü `delivery` ayrı kalır. Yeni sütun: işte ve teklifte `promised_date date null`. Özet: `morning-summary.service.ts`.
   Yapılan: `processing_jobs.promised_date`; `lib/promised.ts` (yazı, sayı, süzgeç), `PromisedDay.tsx`, adres çubuğunda `gun`. Müşteri yanıtları alan listesiyle yazıldığı için günü sızdırmaz (canlı bakıldı).
   Parça 2: `quotes.promised_date`, `QuotePromised.tsx`, doğrulama `common/validators/is-promised-day.decorator.ts`. `quote-reprice` işleri günceller, yeniden açmaz: elle yazılan gün kalır.
**3. Fire:** `sale_items` ve `processing_jobs` içinde `consumed_width_mm`/`consumed_height_mm` var; düşen alan = düşen eksen × tabakanın öteki kenarı (`material_plates`, tükenende yalnız düşen eksen 0'lanır), satılan alan = kalem ebadı × adet. Yaklaşık: tabaka sonradan öteki yönde kesildiyse kenar değişmiştir; kesin olsun diye yeni kayıtta düşen alan saklanabilir (yeni sütun). Kalan parça (`offcut`) işten sonra yeni plaka açar, işe bağı yok: bağ gerekir. Örnek veride: satış 4,68 → 8,21 m², iş 9 → 27 m². Maliyet `PlateCostService`.
**4. Birlikte kesme:** deneme `plan.py` (giyotin yerleştirme, 30 deneme, 150 örnek): düşen alan 3/5/8/12 işte 4,3→4,3, 6,8→6,4, 10,8→9,9, 16,4→14,8 m². `SheetDiagram.tsx` yalnız gösterim. 3. parçada `consumed_*` işlere bölünmeli ki geri alma ve fire çalışsın.
**5. Şekil çıkarma (kullanıcının fikri, 27.12.2026):** deneme `opencv` ile proje dışında (4 işaret, homografi, Otsu, 1,5 m yükseklik, 12 MP, 9 koşul × 8). Kalınlık düzeltmesi kameranın yerinden: `q += (C - q)·h/Cz`. iyicam tarafı hazır: `Controller.set_sheet_outline_from_selection`, DXF okuma `formats/dxf.py`. Tarayıcı kamerası `QrScanButton.tsx`'te var. 1. parça yalnız homografi ister (bağımlılık yok). 3. parçada görüntü işleme bağımlılığı, 2. parçada plakada şekil sütunu onay ister. Köşeye dokunma benzetimi: 1500 deneme × 7 koşul. LiDAR: iOS Safari'de WebXR derinlik yok (caniuse); iPhone 12 Pro, 10 cm'den büyük nesnede ±1 cm (Sci Rep 2021, s41598-021-01763-9).
Elenen adaylar (T3): yaşlandırmadan toplu borç hatırlatma (hatırlatma zaten var), rapor ay karşılaştırması (küçük).
Elenen adaylar (T2): taksit ekranı (reddedilen tahsilat fikrine yakın), tekrar eden işlerde otomatik malzeme siparişi (dayanağı zayıf).
Elenen adaylar: makinenin saatlik maliyeti (elektrik/işçilik verisi yok), taksit hatırlatma (hatırlatma zaten var).
- Fikir 8: `purchase_orders.due_date` ve `payment_term_days` var, ödenmiş/ödenmemiş bilgisi yok; `dashboard.totalPayable` = cari alacaklılar + sürekli gider. Yeni tablo gerekir (tedarikçi defteri).
- Fikir 9: `stock_movements.owner_customer_id` sahibi tutuyor (tabaka kesimi `info` satırı, miktar 0, not "Kesim: boy … düştü"); ebat için iş `consumed_*` sütunları. `inventory-reports` yalnız sahip başına toplam. Yeni sütun: bağda (link) "malzemesini görsün".

## Tur geçmişi
- Şifreli yedek sıkıştırılmıyor, base64: 50 MB'ı geçince Telegram kabul etmez (yalnız başarısızlık bildirimi düşer).
- T1 · 27.12.2026 · harita çıkarıldı; cari ve banka · 9 hata düzeltildi, 1 fikir yazıldı.
- T2 · 27.12.2026 · stok ve üretim kuyruğu · 8 hata düzeltildi, 1 fikir yazıldı (mutabakat dışı).
- T3 · 27.12.2026 · raporlar · 7 hata düzeltildi, 1 fikir yazıldı (fire hesabı). Sıradaki: yetki ve müşteri paneli (yetki ve gizlilik yolu).
- T4 · 27.12.2026 · yetki ve müşteri paneli · 2 hata düzeltildi, sızıntı bulunmadı; fikir 2 ve 3 onaylandı. Sıradaki: fikir 2 parça 1.
- T5 · 27.12.2026 · fikir 2, parça 1 (işe söz verilen gün, kuyrukta uyarı ve süzgeç) · sunucu 1.117, ön yüz 240 test, eslint, tsc; tarayıcıda telefon, masaüstü, koyu tema. Onaylı fikir uzun sürerse üç turdan biri hata araması: T7.
- T6 · 27.12.2026 · fikir 2, parça 2 (teklifte gün, işlere geçmesi) + hata 27: limitten muaf sistem sahibine "Yeni kayıt eklenemez" yazıyordu (`UsageLimitNotice`, testi `licensing.api.test.ts`) · sunucu 1.120, ön yüz 240 test, eslint, tsc; canlı: bağlantı, panel, siparişler, belge ve CSV'de gün yok; tarayıcıda telefon ve masaüstü.
- T7 · 27.12.2026 · mali işler ve gün hesabı · hata 28: 00:00-03:00 arasında (Docker, UTC) stok girişi, kalan parça, gider, sayım, çek günü bir gün geri; vade bir gün eksik; yılbaşı gecesi teklif/satış/alış/transfer numarası eski yılda; dünkü teklif geriye dönük sayılmıyor. Neden: `toISOString().slice(0,10)` ve `getFullYear()`. Ortak yardımcı `trDay` (`tr-day.util.ts`); yeni kodda "bugün" için hep o. Deneme yolu: `node -r` ile saati kaydırılmış ikinci sunucu ve veritabanı kopyası; 11'de 11 yanlış → gece ve gündüz 11'de 11 doğru. Sunucu 1.123 test, eslint, tsc; ön yüz değişmedi, testleri çalıştırılmadı.
- T8 · 27.12.2026 · fikir 2, parça 3 (güne göre sıralama) + hata 29 ve 30 · sunucu 1.128, ön yüz 243 test, eslint, tsc; tarayıcıda telefon ve masaüstü, gerçek sürükleme; 180 eşzamanlı sıralama hatasız. Sıradaki: fikir 2 parça 4.
- T9 · 27.12.2026 · fikir 2, parça 4 (sabah özetinde geciken ve bugünkü işler), fikir 2 bitti + hata 31 ve 32 · sunucu 1.133, ön yüz 243 test, eslint, tsc; özet canlı okundu, Telegram'a gönderim denenmedi (jeton yok). Sıradaki: fikir 3 parça 1.
- T10 · 27.12.2026 · fikir 3, parça 1 (Fire bölümü) + hata 33 · sunucu ve ön yüz testleri, eslint, tsc; 473 rastgele kesim; tarayıcıda telefon ve masaüstü. Sıradaki: T11 hata arama.
- T11 · 27.12.2026 · hata arama: yedek ve geri yükleme, hata 34-41 · sunucu ve ön yüz testleri, eslint, tsc; ayrı veritabanında canlı; tarayıcıda telefon ve masaüstü. Kullanıcıya soru 4: 20 MB yükleme sınırı (`frontend/nginx.conf`). Sıradaki: fikir 3 parça 2.
- T12 · 27.12.2026 · fikir 3, parça 2 (bitti); fikir 4 deftere yazıldı · sunucu ve ön yüz testleri, eslint, tsc; canlı karşılaştırma; tarayıcıda telefon ve masaüstü.
- T13 · 27.12.2026 · hata arama: merkez-yerel eşitleme, hata 42-49 · sunucu 1.173, ön yüz 247 test, eslint, tsc, derleme; ayrı veritabanlarında bir merkez, iki yerel sunucu. Yeni soru 5. Tarayıcıda bakılmadı (görünen değişiklik yalnız kalem sırası ve bağlantı adresi).
- T14 · 27.12.2026 · KDV ve kur, hata 50 ve 51 · sunucu testleri, eslint, tsc; canlı 60 rastgele teklif; ön yüz değişmedi, testleri çalıştırılmadı.
- T15 · 27.12.2026 · işletmeler arası işlem, hata 52-55 · sunucu testleri, eslint, tsc; canlı ayrı veritabanında; ön yüz değişmedi, testleri çalıştırılmadı. Fikir 5 (kullanıcının) deftere yazıldı. Sıradaki: vitrin ve yorumlar.
- T16 · 27.12.2026 · vitrin ve yorumlar, hata 56-60 · sunucu 1185, ön yüz 247 test, tsc, eslint, derleme; yorum akışı canlı ayrı veritabanında, etiket tarayıcıda. Fikir 6 yazıldı. `quote_requests.account_id` boş olamaz: fikir 6 bu sütunu ve bir köken alanını ister; dönüştürme `shop-customer-requests.service.ts`. Sıradaki: borç hatırlatma ve Telegram botu.
- 27.12.2026 · Fikir 5 iptal (kullanıcı sözü: "Fireyi dijitale aktarmayı iptal et. Fotoğraflı da istemiyorum."). Fire şekli çıkarma, fotoğraf ya da LiDAR fikri yeniden önerilmez.
- T17 · 27.12.2026 · Telegram botu ve borç hatırlatma, hata 61-68 · sunucu 1.205 test, tsc, eslint; canlı, sahte Telegram ile (gerçek Telegram'a gönderilmedi); ön yüz değişmedi, testleri çalıştırılmadı. Sıradaki: şüphe 14 taraması, saha işleri.
- T18 · 27.12.2026 · tekrarlayan işler ve saha, hata 69-75 · sunucu ve ön yüz testleri, tsc, eslint, derleme; canlı ayrı veritabanında; teklif, tedarikçi ve randevu formu tarayıcıda, stok formu yalnız sunucu yanıtıyla. Not: arayüzü `NODE_ENV` ayarlıyken derleme, adres 3000'e gömülür (`env -u NODE_ENV`). Yeni fikir yazılmadı. Sıradaki: lisans sınırları.
- T19 · 27.12.2026 · lisans ve paket sınırları, hata 76-79 · sunucu 1.216, ön yüz 247 test, tsc, eslint; canlı ayrı veritabanında. Yeni fikir yazılmadı. Sıradaki: stok değeri raporu.
- T20 · 27.12.2026 · stok değeri ve maliyet, hata 80-84 · sunucu 1.224 test, tsc, eslint; canlı ayrı veritabanında. Fikir 7 yazıldı. Sıradaki: KDV açık işletme (şüphe 16), kurulum betiği.
- T21 · 27.12.2026 · kurulum betikleri, hata 85-88 · sahte docker testi (kalıcı), PowerShell 7. Yeni fikir yazılmadı. Sıradaki: teklif (T1'den beri bakılmadı).
- T22 · 27.12.2026 · teklifte müşteri yanıtı, hata 89-92 · sunucu 1.231, ön yüz 247 test; canlı ve tarayıcıda. Yeni fikir yazılmadı. Sıradaki: cari.
- T23 · 27.12.2026 · cari, hata 93-97 · sunucu testleri; canlı ayrı veritabanında. Yeni fikir yazılmadı. Sıradaki: satın alma ve tedarikçi.
- T24 · 27.12.2026 · satın alma ve tedarikçi, hata 98-102 · sunucu 1.241, ön yüz 249 test, tsc, eslint, derleme; canlı ayrı veritabanında, alım formu telefon boyunda. Yeni fikir yazılmadı. Sıradaki: şüphe 18, sonra müşteri paneli.
- T25 · 27.12.2026 · müşteri paneli, teklif/gider düzenleme, son tabaka, hata 103-108 · sunucu 1.246, ön yüz 251 test, tsc, eslint, derleme; canlı ayrı veritabanında önce/sonra, talep ekranı telefon boyunda. Yeni fikir yazılmadı.
- T26 · 27.12.2026 · giderler, silinip yeniden eklenen kayıtlar, il seçimi, hata 109-115 · sunucu 1.252, ön yüz 251 test, tsc, eslint, derleme; canlı ayrı veritabanında önce/sonra, gider ekranı telefon boyunda. Yeni fikir: 8.
- T27 · 27.12.2026 · sayım, içe aktarma, depo silme, ikinci depo, hata 116-123 · sunucu 1.262, ön yüz 252 test, tsc, eslint, derleme; canlı ayrı veritabanında önce/sonra, sayım ekranı telefon boyunda. Yeni fikir yazılmadı.
- T28 · 27.12.2026 · silinen carinin izleri, KVKK dışa aktarımı, müşteri malının işlenmesi, hata 124-126 · sunucu 1.263 test, tsc, eslint; canlı ayrı veritabanında önce/sonra. Ön yüz değişmedi. Fikir 9 yazıldı.
