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
| Teklif | Hazırlama, onay, dönüştürme, makine, nihai fiyat | `quotes` | iyi | yüksek | T1: yalnız çift dönüştürme denendi, sağlam; T34: silinen ve tükenen kayıtlar → 3 hata; T35: fiyat düzeltme, düzenleme → 2 hata |
| Stok ve malzeme | Plaka, parça, sayım, transfer | `materials`, `stock`, `warehouses` | iyi | yüksek | T2: okuma, uçlar, rastgele (269 dizi) → 5 hata; T27: sayım, içe aktarma, ikinci depo → 8 hata; T33: katalog ve onay → 4 hata; T38: azalan stok, sipariş metni → 2 hata; T39: uyarı seviyesi → 2 hata; T40: hareketler, hızlı arama → 4 hata |
| Üretim kuyruğu | İşler, tekrar eden işler, saha | `processing`, `field` | orta | yüksek | T2: iki yanıt, sıra bozma → 3 hata; T8: süzülüyken sürükleme → 1 hata; T18: saha ve tekrar eden işler, aynı anda ve boşaltma → 7 hata; T36: stok düşümü, arama, geçmiş düzenleme → 3 hata |
| Mali işler | Fatura taslağı, taksit, KDV, kur | `fiscal`, `einvoice`, `currency` | orta | yüksek | T7: gece ve yılbaşı saati → 1 hata (11 kayıt türünde); T14: KDV ve kur, rastgele → 2 hata |
| Raporlar | Pano, kâr, makine kazancı | `reports` | orta | orta | T3: iki yanıt (4 rapor + cari, 450 adım) → 7 hata; T20: stok değeri → 5 hata |
| Yetki, işletmeler, lisans | Giriş, dükkân ayrımı, limit | `auth`, `shops`, `licensing`, `platform` | iyi | yüksek | T4: bütün uçlar yanlış hesapla denendi, sağlam; T19: süre ve sınırlar → 4 hata; T32: ekip hesapları ve açılış → 5 hata |
| İşletmeler arası, vitrin | Transfer, talep, vitrin | `shop-transfers`, `showcase` | orta | orta | T15: transfer, aynı anda ve rastgele → 4 hata; T16: vitrin ve yorumlar → 5 hata |
| Müşteri paneli ve paylaşım | Portal, hesap, teklif bağlantısı | `customer-accounts`, `portal` | orta | yüksek | T4: yetki ve gizlilik → sızıntı yok, 2 hata |
| Bildirim, Telegram | Hatırlatma, sabah özeti, bot | `notifications`, `telegram` | orta | orta | T9: sabah özeti → 2 hata; T17: borç hatırlatması ve bot → 8 hata |
| Fiyat, hizmet kataloğu, sadakat | Fiyat çatısı, malzemeci fiyatı, kombinasyon indirimi | `materials/services/pric*`, `service-catalog`, `customer-pricing` | iyi | yüksek | T30: ilk kez, okuma + canlı → 7 hata |
| Belgeler, dışa aktarma | Fiş, teklif, ekstre, CSV, Excel | `documents` | iyi | orta | T29: canlı çıktı, satır toplamları, gece saati → 7 hata |
| Makine bağlantısı | Corel listeleri, klasör açan runner, kesim raporu | `corel`, `stock-track-runner` deposu | iyi | orta | T31: ilk kez, okuma + canlı → 4 hata |
| Yedek, eşitleme, kurulum | Yedek, çevrimdışı sunucu | `backups`, `sync` | orta | yüksek | T11: yedek → 8 hata; T13: eşitleme, iki tarafta rastgele iş → 8 hata; T21: kurulum betikleri → 4 hata; T37: tarayıcıda çevrimdışı kuyruk → 3 hata |

## Yarım iş
Biten fikirler: 2, 3, 6, 8, 9, 10. 27.12.2026 kullanıcı sözü: "no 6, 8, 9, 10 uygulanabilir diğerlerini istemiyorum" → 6, 8, 9, 10 onaylı (defterdeki önerilen kararlarla), 4, 7, 11 reddedildi; 1 ve 5 de. Onaylı fikirlerin hepsi bitti; fikir 12 karar bekliyor. Sıra: onaylanan fikir varsa o, yoksa yeni bakış yolu; en geç T78 hata arama. Fikir 8 karar 2: hazır seçili **borç yaz** (28.12.2026, kullanıcı sözü: "borç yaz olabilir"). Her üç turdan biri hata arama.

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

### T8-T9 (27.12.2026): güne göre sıralama, sabah özeti (kısaltıldı)
29-30. Süzgeç açıkken sürüklenen iş görünmeyenlerin önüne atlıyordu (`placeInSlots`); satış ve alım listesinde malzemenin türü eksikti.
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

### T23 (27.12.2026): cari (kısaltıldı)
93-97. Cari düzenlenirken aynı anda yazılan hareket bakiyeyi defterden ayırıyordu (`definedFields`); eşit bakiyeli cariler sayfalar arasında kayboluyordu; emaneti olan cari silinebiliyordu; yalnız bitiş günü seçilen ekstre boştu; eksi açılış bakiyesi yansımıyordu.

### T24 (27.12.2026): satın alma ve tedarikçi (kısaltıldı)
98-102. Tabakada "azalan stok" yanlıştı (`low-stock.util.ts`); ebadı kayıtsız tabakanın alımı kaydedilemiyordu; alım hareketi belgeye bağlanmıyordu; boş fiyat liste fiyatını 0 yapıyordu; sipariş metninde birim, hareket CSV'sinde saat yanlıştı.

### T25 (27.12.2026): müşteri paneli, müşteri değişimi, son tabaka (kısaltıldı)
103-108. Teklifte müşteri değişikliği kaydedilmiyordu (eager nesne tuzağı); eski hesap yeni alıcının tutarını görebilirdi (`requestQuoteSql`); "Teklif null: ₺0,00"; aynı anda 4 bağ isteği (`lockAccount`); bağlı carinin davet kodu; son tabaka kullanılınca öneriden düşüyordu.

### T26 (27.12.2026): giderler, silinip yeniden eklenen kayıtlar (kısaltıldı)
109-115. Gider listesinde tür ve iş boştu; formdan girilen sürekli gider ikinci kez yazılabiliyordu; liste ve CSV 50 satırda kesiliyordu; silinen kayıt aynı adla açılamıyordu (`createOrRevive`); vade 29-31'de 28 oluyordu; anonim carinin talepte bilgisi kalıyordu; "Tüm iller" geri dönüyordu. Tedarikçi ödemesi rehberde düzeldi (fikir 8).

### T27 (27.12.2026): sayım, içe aktarma, depo (kısaltıldı)
116-123. Excel'de üç ondalıklı sayı bin katına çıkıyordu (`cellText`); sayımda 0 yazılan tabaka listede kalıyordu; silinmiş kalemin kodu ve telefonsuz cari içe aktarmayı bozuyordu; içinde mal olan depo silinebiliyordu; ikinci depodaki mal satılamıyordu (`resolveDefault(…, needs)`); devredilen tabaka iptalde iki yerde beliriyordu (`restoreSheet`); CSV'de kaynak İngilizceydi.
Eski yanlış kayıtlar düzelmez, sayımla düzeltilir. Sınır: tek satışın tek deposu var.

### T28 (27.12.2026): silinen carinin kalan izleri, müşteri malı (kısaltıldı)
124-126. Silinen carinin kişisel bilgisi bildirim, randevu ve provada kalıyordu (`customer-traces.ts`; eskiler için soru 10); veri dışa aktarımı eksikti; müşterinin getirdiği adet/metre malı stoğundan düşmüyordu (`stockOwnerFor`, `consumedOwnerOf`).
### T29 (27.12.2026): belgeler ve dosyalar (kısaltıldı)
127-133. Müşteriye verilen fişte işletme kârı yazıyordu; fişte indirim satırı yoktu; belge tarihleri sunucu saatineydi (`trDateText`); CSV'de ondalık noktaydı (`csv.util.ts`, `lib/csv.ts`); küçük alan iki haneye yuvarlanıyordu; ekstre adedi tutardan hesaplıyordu (`billedMeasureOf`); teklif sayfasında bilgi iki kez yazılıydı. Excel'de açılıp bakılmadı.
### T30 (27.12.2026): fiyat çatıları, hizmet kataloğu, sadakat (kısaltıldı)
134-140. Tabaka fiyatı m²'ye yanlış alanla bölünüyordu (`sheetOf`); "benzer fiyatlar" 500 veriyordu (join + `take`); 0 fiyat en ucuz sayılıyordu; silinen malzemecinin fiyatı geçerli kalıyordu (`supplierGone`); hizmetin grubu değişmiyordu; iptal edilen iş sadakat cirosundaydı; hizmeti silinmiş indirim düzenlenemiyordu. Sınır: ebat kaydı olmayan tabakada kesim sonrası fiyat kalan alana bölünür.

### T31 (27.12.2026): makine bağlantısı (kısaltıldı)
141-144. 200 istek dolunca yeni klasör isteği görünmüyordu (`FOLDERS_PENDING`); runner sorunu bazen bildirilmiyordu; yenilenen kesim raporunda eski artan önerisi kalıyordu; internet kesikken dönen iş klasörsüz kalabiliyordu (runner 1.4.1: 2 gün geriye bakar; kurulu runner güncellenmeden geçerli değil).
### T32 (27.12.2026): açılış adımı ve ekip hesapları (kısaltıldı)
145-149. Sunucu her açıldığında yalnız ikinci depoda duran mal merkez depoya da yazılıyordu (`seedShopDefaults`; eskiler → soru 11); silinen örnek tür ve tarife geri geliyordu; çıkarılan çalışan geri eklenemiyordu (`formerMember`); silinen hesabın e-postası kullanılamıyordu (`releaseDeletedAccount`); harf farkıyla ikinci hesap açılıyordu.
### T33 (27.12.2026): katalog, onay akışı, açılış adımları (kısaltıldı)
150-153. Stokta malı olan ürün türü silinebiliyordu (`assertRemovable`; eskiler → soru 12); tür birleştirilince/silinince açık teklif onaylanamıyordu (`moveJsonRefs`); silinmiş kaydın adı "zaten var" diyordu (`releaseDeletedKey`); işletme bilgisi onayında gereksiz çakışma. Marka/tür adını var olan ada çevirmek bilerek açık (birleştirme yolu).
### T34 (27.12.2026): silinen/tükenen kayda bağlı teklif, satış, alış (kısaltıldı)
154-156. Tabakası tükenen kabul edilmiş teklif satışa dönüşmüyordu (`persist` silinmişleri de okur); tükenmiş tabakadan yapılan iş geri alınınca "2000×0" hayalet tabaka açılıyordu (`restoreSheet`); alış ayrıntısında silinen malzemeci boştu. Sağlam: silinen makine, gider türü, iş, hizmet indirimi.
### T35 (27.12.2026): teklif, fiyat düzeltme ve düzenleme (kısaltıldı)
157-158. Onaylı teklifte fiyat düzeltmesi aynı tabakadan başka ebattaki işe yazılıyordu (`matchQuoteRecords`, `loose` kapalı; eskiler düzelmez); tabakası tükenen taslak teklif düzenlenemiyordu.
### T36 (27.12.2026): işlemede rulo, arama, gece tarihi (kısaltıldı)
159-161. Rulo işi stoktan metre yerine adet düşüyordu (`usedQuantity`; eski fark → soru 13); hizmet işleri aramada çıkmıyordu (`j.title`); gece girilen iş ve tahsilatın günü düzenlemede bir gün geri kayıyordu (`isoDay`, `changedDay`). Bakıldı: iptal edilip yeniden bitirilen iş eski bitiş gününü alıyor (yalnız API).
### T37 (27.12.2026): internet kesikken çalışma (kısaltıldı)
162-164. Çevrimdışı açılan müşterinin geçici kimliği ekranda kalıyor, sonraki tahsilat reddediliyordu (`offline/tempIds.ts`); sıradaki işlem yapıldığı değil gönderildiği güne yazılıyordu (`stampMoment`); çevrimdışı müşteri aramada çıkmıyordu. Sağlam: tekrar gönderim, stok etiketi.
### T38-T39 (27.12.2026): azalan stok, sipariş metni, uyarı seviyesi (kısaltıldı)
165-168. Öneri tedarikçiyi ve fiyatı başka ebattan alıyordu (`LAST_PURCHASE_SQL`); sipariş metni kesilmiş ebadı istiyordu; düşürülen uyarı seviyesi kesilmiş/tükenmiş tabakada eski kalıyordu (`spreadReorderLevel`); tek tabakada boşuna "Az kaldı" yazıyordu. Eşitleme ekranı okundu, yerel sunucuyla açılmadı.
### T40 (27.12.2026): hızlı arama ve stok hareketleri (kısaltıldı)
169-172. Hızlı arama önceki aramanın müşterisini açıyordu (`resultsMatch`); hareketlerde bitiş tarihi düşüyordu; "Son kullanılanlar" kullanıcılara ortaktı; rulo "adet", tabaka "m2" yazıyordu (`stockUnitOf`).
### T41 (27.12.2026): müşterinin gördüğü miktarlar (kısaltıldı)
173-174. Teklif bağlantısı, müşteri paneli, Siparişlerim, saha panosu ve toplu giriş taslağı metreye, saate "adet" yazıyordu; ortak kural `quotes/quote-measure.ts`. Ders: iş tablosunda sütun `length_m`; ham sorguyu birim testi yakalamaz, uç canlı çağrılmalı.
### T42 (27.12.2026): sabah özeti ve stok uyarısı (kısaltıldı)
175-176. "Gereken plakalar" parça sayısını tabaka sayıyor, rulo boyunu saymıyor, satılmış tabakaya "eksik" diyordu (`needsOf`, ortak kural `stockUseOf`); özet ve uyarı birim yazmıyordu. Aynı teklifte satış + işleme stoğu iki kez düşürür: rehberde yazılı.
### T43-T45 (27.12.2026): kuyruk, iş föyü, e-Fatura taslağı, çek (kısaltıldı)
177-184. Ortak ölçü metinleri `lib/jobMeasure.ts`, `lib/saleItemMeasure.ts`, sunucuda `billedMeasureOf`; toplu iş `runBulk`; çek ve müşteri hesapları listesine sayfalama; çekin ekstre satırı kendi sayfasından silinir.
### T46-T47 (27.12.2026): yeni stok formu, tahsilat ve cari düzeltme (kısaltıldı)
185-192 düzeldi: liste doluyken "Kaydet" biriken kalemleri siliyordu, 50 tabaka açılıyordu, toplu giriş yarım kalıyordu; tahsilatın yöntemi, alan çalışanı ve hesabı değişmiyordu (yüklü eager ilişki sütunu ezer, `undefined` yazılmaz); caride boşaltılan alanlar eskisine dönüyordu.
### T48 (27.12.2026): Telegram botunda borç kapatma
193. **Eski mesajdaki "Borcu kapat" borcu olmayan müşteride eksi (-500) ya da 0 tutarlı tahsilat yazıyor, alacağı siliyordu.** `settlePrompt`/`setfull` borç yoksa seçenek sunmaz.
194. **Onay beklerken borç başka yerden kapanınca ikinci tahsilat yazılıyordu.** `paymentSave` artık `requireDebt` ile kilit altında bakar (web gibi).
195. Yöntem değiştirilince önceki çalışan/hesap taşınıp kayıt reddediliyordu. 196. Stok menüsü 12'den sonraki türleri gizliyordu. 197. Ekipte silinen personel telefonu geri geliyordu.
Bot canlı denemesi: `createApplicationContext` + `installShopScope` + `handle()` (api taklit; süzgeç `main.ts`'te kurulur, elle eklenmezse dükkânlar karışık görünür). Sağlam: teklif düzenlemede müşteri/makine, tekrarlayan iş müşterisi.
**T58, API güvenliği (kullanıcı istedi).** 214. Aynı anda gelen denemeler giriş ve iki adım sınırını aşıyordu (80 yanlış parolanın 80'i denendi, sınır 10): deneme artık önce sayılır (`reserve`/`release`, `cache.unhit`). 215. **Giriş yanıtı, kurtarma kodları ve yerel sunucu anahtarı `idempotency_keys` tablosunda (ve yedeklerde) düz metin 14 gün duruyordu; aynı anahtarla yanlış parola da oturum veriyordu.** `hasSecret` saklamaz, açılışta eskiler silinir. 216. Parola ya da e-posta değişince bekleyen sıfırlama bağlantısı 30 dk işliyordu (`voidResetLinks`). Sağlam (canlı): 11 yazma ucunda ve 13 okumada başka dükkânın kimliği 403/404, izinsiz çalışanda 292 GET, belgelerde betik kaçışı, CSV formülü, dosya türü, zip bombası sınırı, yedek yalnız sahip, giden istekler sabit adresli. Denenmedi: çek/taksit (paket kapalı).
### T49-T52 (27.12.2026): tarih süzgeçleri, kısaltılan listeler, temizlenen alanlar, eski hâlini tutan formlar
198. Raporda yalnız "Bitiş" seçilince başlangıç bu ayın başı sayılıyor, geçmiş bitişte her şey 0 çıkıyordu (`reportPeriod`). Satışın sunucu süzgeci de tek ucu yok sayıyordu.
199-200. Perakende fiyat önerisi "son 40 kayıt"a bakıyordu; tek malzemenin 40 tabakası öteki fiyatları düşürüyordu, adı da `—[—] —x—x—` geliyordu (`distinctOn` + `find`). 201. Teklifteki satış ve işleme seçicisi ile işletmeler arası seçici ilk 100 kalemi gösterip söylemiyordu (`lib/pickLimit.ts`). Marka/renk çipleri hâlâ ilk 100'den kurulur, not bunu söyler. Sağlam: satın alma, stoktan işleme, son satışlar. 202. Ürün türünün malzeme türü değişince eski türün marka, renk, ebat ve kalınlığı kayıtta kalıyordu (`material-templates.service` `update`; ekran `undefined` yolluyordu). Sağlam (yaz, temizle, yeniden oku): makine, fiyat çatısı, tedarikçi, hizmet, renk, proje, iş; okundu: teklif, işletme bilgisi. 203. Randevu formu açıkken başka randevunun Düzenle'sine basılınca form eskisinin bilgisiyle kalıp yenisinin üzerine yazıyordu (`key`). 204. Teklifte üstteki kalem silinince alttakinin seçicisi donuyordu (arama ve tür işlemiyordu), açık panel başka kaleme kayabiliyordu (`lib/lineIndex.ts`, `lineGen`). 205. Hareket geçmişinde başlangıç günü 03:00'ten başlıyordu. 206. Gider işi eklerken iki Enter iki kayıt açabiliyordu (okundu). Sağlam: öteki düzenleme formları `key` taşıyor, düğmeler beklerken kapalı. 207-210. Yazılıp kaydedilmemiş bilgi, aynı ekranda başka bir şey kaydedilince sessizce eski hâline dönüyordu (`useEffect(…, [data])`): çalışan izinleri (telefon kaydı), vitrin tanıtımı (fotoğraf), KDV/vade (KDV anahtarı), işletme profili (istek geri çekme, okundu). Ortak çözüm `hooks/useSeed.ts`: form yalnız kendi alanları değişince dolar; yeni formlarda da bu kullanılmalı. 211. "Tahsil ettim" ekranda görünmeyen, sonradan alınmış nakdi de kapatıyordu; ekran gördüğü sayı ve toplamı yollar, tutmazsa 409 (`settle-cash.spec.ts`). 212. Banka özeti ve eşleşme adayları ilk 300 kayıtla sınırlıydı; özet artık SQL ile sayılır, kısaltılan liste bunu yazar. 213. Rehber sayfalarında eşit sıralı kayıt yer değiştirebilirdi (son anahtar `id`; okundu). **T72:** 225. Silinmiş tedarikçiye alım yazılıyordu (`requireSupplier`, silmeyle aynı anda da kilitli). 226. Hesabı kapanıp silinen tedarikçinin alımı düzeltilince ya da geri alınınca borç "Ödenecek"te kalıyor ama ödenecek satırı olmuyordu: tedarikçi listeye döner (`reopenUnsettled`). 227. Peşin alım borca çevrilince müşteri ayarındaki varsayılan vade borca işleniyordu. Sağlam: geçmişi olan müşteri silinmez, gizlenir. **T73:** 228. Talepten açılan teklif silinince talep "Teklif verildi" kalıyor, yeniden çevrilemiyordu (`answerableSql`, `canAnswer`); müşteri panelinde "Teklif hazır" yazıyordu. 229. Çevirme yarıda kesilirse talep sonsuza dek "Çevriliyor"du: 5 dk sonra açılır. 230. Yanına ikinci numara ya da dahili yazılan telefon 3 istek sınırına takılmıyordu (`phoneKey`). 231. Talepte teklif durumu İngilizce yazıyordu. Müşteri malı dökümü yalnız okundu, sorun görülmedi. **T74:** 232. İptal edilen işin müşterisine "montaj randevunuzu hatırlatırız" gidiyordu (`remindAppointments`). 233. Teklif bildiriminde `{durum}` İngilizce ("accepted") gidiyordu (`QUOTE_STATUS_TEXT`). 234. Hareket geçmişi kayıt ve işlem adlarını rota adıyla yazıyor, süzgeç "customers" istiyordu (`auditLabels.ts`; yeni yazma ucu eklenince sözü de eklenmeli). 235. Çekte geçersiz geçiş uyarısı İngilizce durum yazıyordu. Sağlam: başka yarıda kilitlenen durum yok (bekleyen müşteri bildirimi 5 dk sonra yeniden alınır). **T75:** düzeltme: iş gerçekten silinince kaydı tamamen gider (`manager.delete`), silinen işin randevusu T74'ten önce de hatırlatılmıyordu; T74 kanıtı elle konan `deleted_at` ile yapılmıştı. Silme davranışı hep gerçek silme ucuyla denenmeli. 236. İptal edilen işin bekleyen provası müşteriye sorulmaya devam ediyor, onaylanabiliyordu (`ASKABLE`, `JOB_CANCELLED`); yeni prova da yüklenebiliyordu. 237. İptal edilen işin aşaması değişebiliyor, müşteriye aşama bildirimi gidebiliyordu. Sağlam: ham SQL'lerin silinmiş kayıt koşulları tarandı. **T76:** 238. Sayı kutusuna "1.250" yazınca 1,25, "1.250,50" yazınca 1,2505 kaydediliyordu; İngilizce dilli Chrome virgülü yutup "12,5"i 125 yapıyordu (96 kutu: `<input type="number">` yerine `components/ui/NumberInput.tsx`, kural `lib/numberText.ts`). Yeni sayı kutusu hep `NumberInput` ile açılmalı. 239. Toplu fiyat, sayım, birim çevirici ve sınır kutuları "1.250"yi 1,25 okuyordu ya da reddediyordu. Eskiden yanlış kaydedilmiş tutar kendiliğinden düzelmez. **T77:** 41 kutu gezildi. 240. T76'dan kalan: "1.250.000" yazarken ikinci nokta reddediliyor, sayı 1,25 oluyordu. 241. Müşteri grupları yüklenmeden Kaydet'e basılınca bütün indirim ve kademeler siliniyordu (form artık kayıt gelince açılır). Sağlam: Telegram tutarı, dosyadan içe aktarma, öbür ayar kartları. **T78 (kullanıcı istedi: veritabanı hızı ve depolama):** kod değişmedi, fikir 13 yazıldı. Ölçüm kopyası 150 kat çoğaltıldı (eski açık işler tamamlandı yapılmalı, yoksa kuyruk 70 MB çıkar). `stock_movements` sayımı `getManyAndCount` + 4 join yüzünden 270 ms, joinsiz 20 ms; `(shop_id, created_at desc, id desc) where deleted_at is null` ile son 20 kayıt 25 → 0,05 ms. `stockValue` 21 bin tabakayı `PlateCostService.forPlates` ile yüklüyor (885 ms). `st_sync_capture` 5000 satır yazmayı 135 → 215 ms yapıyor. `audit_logs` dizinleri 215 → 150 MB (created_at BRIN, user_id kısmi). Yinelenen 24 tek sütunlu dizin yalnız 2,8 MB: önemsiz. `pg_dump -Z zstd:3` 1.280 → 300 MB, 7 sn. **T79 (sunucu okumaları 500 dönerken 30 ekran):** 242. Yüklenemeyen liste "Henüz stok kalemi yok", "Kuyrukta bekleyen iş yok", "Açık bakiye yok", "tahsil edilmemiş nakit yok" diyordu. `lib/failedQueries.ts` + `LoadFailedBar` şeridi; `EmptyState` böyle durumda "Yüklenemedi" der (listeye bağlı olmayan yazıda `always`; menü rozeti gibi kabuk sorgusunda `meta: { ambient: true }`). 4xx sayılmaz. 339 ön yüz testi; 30 ekran hatalı, tekrar denenmiş ve sağlam halde gezildi. **T80 (28 ekran, 360 px telefon, açık ve koyu tema; taşma ve yazı karşıtlığı ölçüldü):** 243. Koyu temada telefonun alt menüsü bembeyaz kalıyor, yazıları okunmuyordu (`bg-white/95` ortak koyu kuralına girmiyor: saydam beyazda `dark:bg-` elle verilir). 244. Zeminde duran koyu renkli yazılar kayboluyordu (`index.css`'te ortak kural). 245. Kuyruk başlığı telefonda sağa taşıyordu (`PageHeader` eylemleri `min-w-0`). T79 şeridi telefonda da görüldü. Pencereler ve açılır formlar gezilmedi.

## Şüpheler (kanıtlanmadı)
1. Taksitten alınan tahsilat Cari'den silinince taksit ödenmiş kalıyor olabilir. `installment.payment_id` yalnız son ödemeyi tutar, kısmi ödemeler geri izlenemez (`fiscal/installments.service.ts`). Taksitin ekranı yok, yalnız API: etkisi düşük.
2. Aynı taksite aynı anda iki ödeme: kalan, kilitten önce okunuyor.
3. Eski borç kapatmayı ödemeye çevirirken tarih değişirse saklı `balance_after` yeniden hesaplanmıyor (ekstre etkilenmez).
4. Mutabakat özeti yalnız son 300 hareketi sayıyor (`list` → `take(300)`).
5. Çalışan kasası farklı para birimlerini düz topluyor (`SUM(p.amount)`, T46'da okundu); ekrandan dövizli tahsilat girilemiyor, yalnız API.
6. (kapandı, T5) `ProcessingService.update` artık kilitli okuyor; hata 50 denemede görülmemişti, önlem.
7. İş tamamlanırken nihai tutar dövizde bugünün kuruyla çevriliyor, tamamlanma gününkiyle değil.
8. Banka hareketi ve gider listelerinde bitiş günü (`<= :to`) saatli kayıtta dışarıda kalabilir.
9. Dövizli alış ve gider raporda kura çevrilmeden toplanıyor (`po.total_amount`, `expenses.amount`); ekrandan dövizli girilemiyor, yalnız API.
11. Mutabakat puanında gün farkı sunucu saatine göre (`daysBetween`); gece girilen tahsilatta 1 gün kayabilir, etkisi yalnız sıralama puanı.
12. Kur ve yedek zamanı dilimsiz (borç hatırlatma T17'de düzeldi): Docker'da Türkiye saatinden 3 saat geç çalışır (cron ifadesinden; canlı beklenmedi).
13. Merkez yedekten geri yüklenince yerel sunucu bunu yalnız `seq` geriyse anlar. Merkez, ajan sormadan eski `seq`'i geçerse fark edilmez; yedekten sonra gönderilmiş işlemler de yerelde "uygulandı" sayılır.
14. TypeORM boş kimlik tuzağı (hata 61): nesne alanından kimlik alan çağrılar T18'de okundu, sorunlu bulunmadı; `where: { id }` biçimindeki 160 çağrı tek tek izlenmedi.
15. Bekleyen teklif hakkı doluyken reddedilmiş teklif yeniden "gönderildi" yapılınca limit sorulmuyor (`setStatusLocked` okundu, canlı denenmedi). Belge yalnız yeni eklemeyi sınırlıyor; kuralı sıkmak davranış değişikliği olur.
16. KDV açık işletmede "KDV dahil" girilen alışın maliyeti KDV'yi de içeriyor (`unit_price`; net tutar `net_amount`'ta duruyor). `docs/MALI.md` kâr için bilinen sınır diyor; canlı denenmedi.
18. Tabaka tükenmesi anlık uyarı vermez (`reduceSheet` olay yaymıyor); sabah özeti gösterir. (Öneriden düşme: hata 108, düzeldi. Rulo/adet 0'da stokta kalıyor, sorun yok.)
20. (kanıtlandı, T39 → soru 14; seviyeyi kaldırma T46'da geldi)
- Runner: tek bir işin klasörü hep açılamıyorsa (yol çok uzun) sıradaki bütün işler bekler; sıra bozulmasın diye bilerek yazılmış, hata bildirilir.
- Sistem sahibinin e-postası değiştirilir ya da hesabı silinirse açılış adımı ayardaki e-postayla yeni sahip hesabı açar (okundu; kurtarma yolu olabilir, dokunulmadı).
- Dönüşümde "tabaka zaten tükenmişti" uyarısı yok (davranış, hata değil).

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
10. 124'ten önce silinmiş carilerin bildirim metni, randevu adresi ve prova onayında kalan bilgileri bir kez temizlensin mi? (gerçek veri; geri alınamaz) Öneri: evet. 15. `npm audit` 16 uyarı (1 kritik `cross-spawn`, yalnız Windows; `file-type`, `unzipper` yolu kullanılmıyor): ana sürüm değiştirmeyenler güncellensin mi? Öneri: evet. 16. Üretimde `APP_CORS_ORIGIN` boşsa `*` (oturum başlıkta taşındığından etkisi düşük), yalnız uyarı yazılıyor: açılış dursun mu? (güvenlik ayarı) Öneri: evet. 17. İş silinince randevusu takvimde, dosya ve provaları veri tabanında kalıyor (ekrandan ulaşılamaz). Randevu iptal edilip dosyalar da silinsin mi? Öneri: evet, silmeden önce uyarıyla.
11. 145 yüzünden merkez depoda fazladan görünen mallar bulunup düzeltilsin mi? (gerçek veri; bulunuşu: işletme malı depo toplamı > `quantity_in_stock`) Öneri: önce yalnız liste.
12. 150'den önce türü silinmiş, adsız kalan stok kalemleri bulunup türleri geri açılsın mı? (gerçek veri; örnek veride yok) Öneri: önce yalnız liste.
13. Hata 159 yüzünden stokta fazla görünen rulo/şerit metresi taranıp listelensin mi (iş başına eksik düşen metre; stok kendiliğinden değiştirilmez)? Önerim: önce yalnız liste.
14. Azalan stok sayımında kesilmiş küçük parça da 1 tabaka sayılıyor (kanıtlı: seviye 2, elde 1-2 tam tabaka ve dört 300×400 parça varken uyarı çıkmıyor). Nasıl sayılsın: a) yalnız tam tabakalar b) alanına göre (yarım tabaka 0,5) c) bugünkü gibi? Önerim: b.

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
- Fikir 8: `purchase_orders.due_date` ve `payment_term_days` var, ödenmiş/ödenmemiş bilgisi yok; `dashboard.totalPayable` = cari alacaklılar + sürekli gider. Yeni tablo gerekir (tedarikçi defteri). · Fikir 11: `reverseSale` bütün satışı siler, kısmisi yok; yeni tablo gerekir (iade + kalemleri), `profit-analysis`, `dashboard`, `sales/summary`, ekstre ve e-Fatura taslağı iadeyi düşmeli; adet/metre `adjustStock`, tabaka parçası `withdrawOffcuts` ile eklenen parça gibi yeni kayıt.
- Fikir 12: `QuotesService.update` kalemleri silip yeniden yazar, `customerDecision*` alanlarını boşaltır (bilerek: yeniden yanıtlansın). Saklanacak hal `QuoteShareService.publicView` çıktısı + `quoteRevision`; yeni tablo `quote_versions` ister. Kopya ön yüzde forma doldurma. Elenen (T71): işin gerçek süresi (`started_at` yok; elle başlatma unutulur), teslim kaydı (aşama ve satış fişi var).
- Fikir 9: `stock_movements.owner_customer_id` sahibi tutuyor (tabaka kesimi `info` satırı, miktar 0, not "Kesim: boy … düştü"); ebat için iş `consumed_*` sütunları. `inventory-reports` yalnız sahip başına toplam. Yeni sütun: bağda (link) "malzemesini görsün". Parça 1: `stock/owner-materials.ts` (saf hesap) + `.service.ts`, `GET /stock/owners/:id/materials`, `OwnerMaterialsPanel.tsx`. Kesim harekete değil işin/satışın `consumed_*` alanına bakar (kısmi kesimin iptali harekete yazılmaz); kalan bugünden geriye yürür. Müşteriye giden her çıktı `forOwnerEyes`'tan geçer (başka müşterinin adı, işi, teklif no yok). Panel izni `customer_account_links.show_materials`.
- Fikir 10: `purchases.controller.ts`te yalnız ekleme, liste, ayrıntı var. Tabaka alımı her tabakaya ayrı plaka açar (`purchased`), hareketler `linkMovements(…, 'purchase', id)` ile bağlı; geri alma bunlardan yürür. Maliyet `PlateCostService` son alıştan. Kimin değiştirdiği denetim kaydından. Parça 1: `PurchasesService.update` (stok değişmez, belge kendi KDV oranını korur, `shop_transfers` bağlı alım kapalı), `EditPurchase.tsx`, geçmiş denetim kaydının özetinden. Parça 2: `PurchaseUndoService`; ekranda görülen miktar gönderilir, değiştiyse 409; geri çıkan tabakada `adjustment`/`purchase` hareketi kalır. Parça 3: `changeQuantity`. Tuzak: yüklü `item.plate`, değişen `plateId` yi kayıtta ezer (`pointTo`). Fikir 8 gelince üçü de tedarikçi borcunu değiştirmeli.

## Tur geçmişi
- Şifreli yedek sıkıştırılmıyor, base64: 50 MB'ı geçince Telegram kabul etmez (yalnız başarısızlık bildirimi düşer).
- T1-T4 · 27.12.2026 · harita, cari, banka, stok, kuyruk, raporlar, yetki, müşteri paneli · hata 1-26; fikir 2 ve 3 onaylandı.
- T5-T6 · 27.12.2026 · fikir 2 parça 1-2 (teslim günü), hata 27 (`UsageLimitNotice`).
- T7-T10 · 27.12.2026 · gece saati (hata 28; yeni kodda "bugün" hep `trDay`, deneme: `node -r` ile saati kaydırılmış sunucu), fikir 2 parça 3-4 ve fikir 3 parça 1, hata 29-33.
- T11-T12 · 27.12.2026 · yedek ve geri yükleme (hata 34-41), fikir 3 parça 2 (bitti), fikir 4 yazıldı.
- T13-T16 · 27.12.2026 · eşitleme, KDV ve kur, işletmeler arası, vitrin; hata 42-60, soru 5, fikir 5 ve 6 yazıldı. Fikir 6 notu: `quote_requests.account_id` boş olamaz, köken alanı ister; dönüştürme `shop-customer-requests.service.ts`.
- 27.12.2026 · Fikir 5 iptal (kullanıcı sözü: "Fireyi dijitale aktarmayı iptal et. Fotoğraflı da istemiyorum."). Fire şekli çıkarma, fotoğraf ya da LiDAR fikri yeniden önerilmez.
- T17-T19 · 27.12.2026 · Telegram botu ve borç hatırlatma, tekrarlayan işler ve saha, lisans sınırları; hata 61-79 (gerçek Telegram'a gönderilmedi). Not: arayüz `NODE_ENV` ayarlıyken derlenirse adres 3000'e gömülür: `env -u NODE_ENV`.
- T20-T21 · 27.12.2026 · stok değeri ve maliyet, hata 80-84; kurulum betikleri, hata 85-88.
- T22-T24 · 27.12.2026 · teklifte müşteri yanıtı, hata 89-92; cari, hata 93-97; satın alma ve tedarikçi, hata 98-102.
- T25-T29 · 27.12.2026 · müşteri paneli, teklif/gider düzenleme, son tabaka, hata 103-108; giderler, silinip yeniden eklenen kayıtlar, il seçimi, hata 109-115; sayım, içe aktarma, depo silme, ikinci depo, hata 116-123; silinen carinin izleri, KVKK dışa aktarımı, müşteri malının işlenmesi, hata 124-126; belgeler ve dosyalar, hata 127-133.
- T30-T31 · 27.12.2026 · fiyat çatıları, hizmetler, sadakat, hata 134-140; makine bağlantısı, hata 141-144.
- T32-T33 · 27.12.2026 · açılış adımı, ekip hesapları, hata 145-149; katalog, onay akışı, açılış, hata 150-153.
- T34 · 27.12.2026 · tükenen/silinen kayda bağlı teklif ve satış, hata 154-156 · sunucu 1.300 test, tsc, eslint, derleme; ön yüz değişmedi; canlı ayrı veritabanında önce/sonra. Yeni fikir yazılmadı.
- T35 · 27.12.2026 · teklifte fiyat düzeltme ve düzenleme, hata 157-158 · sunucu 1.303 test, tsc, eslint, derleme; canlı önce/sonra; düzenleme tarayıcıda; ön yüz değişmedi. Yeni fikir yazılmadı.
- T36 · 27.12.2026 · işleme, hata 159-161 · sunucu 1.305, ön yüz 256 test, tsc, eslint, derleme; canlı önce/sonra, geçmiş iş düzenleme tarayıcıda (tahsilat düzenleme yalnız testle). Yeni fikir yazılmadı.
- T37-T38 · 27.12.2026 · internet kesikken çalışma, azalan stok ve sipariş metni, hata 162-166, fikir 10 yazıldı · bütün testler, tsc, eslint, derleme; tarayıcıda ve canlı önce/sonra.
- T39 · 27.12.2026 · uyarı seviyesi, hata 167-168, soru 14 · sunucu 1.307, ön yüz 263 test, tsc, eslint, derleme; canlı önce/sonra (rozet yalnız testle). Yeni fikir yazılmadı.
- T40-T41 · 27.12.2026 · hızlı arama, stok hareketleri, müşterinin gördüğü miktarlar, hata 169-174 · bütün testler, tsc, eslint, derleme; canlı ve tarayıcıda.
- T42-T43 · 27.12.2026 · sabah özeti, stok uyarısı, kuyruk ve iş föyü, hata 175-179 · bütün testler, tsc, eslint, derleme; canlı önce/sonra.
- T44-T45 · 27.12.2026 · e-Fatura taslağı, kuyrukta satış, çek/senet, hata 180-184 · bütün testler, tsc, eslint, derleme; canlı ve tarayıcıda.
- T46-T48 · 27.12.2026 · yeni stok formu, tahsilat ve cari düzeltme, Telegram'da borç kapatma, hata 185-197 · bütün testler, tsc, eslint, derleme; tarayıcıda ve bot canlı kopyada.
- T49-T57 · 27.12.2026 · tarih süzgeçleri, kısaltılan listeler, temizlenen alanlar, eski hâlini tutan ve yazılanı silen formlar, sayfalama ve bayat ekran, hata 198-213, fikir 11 yazıldı · sunucu 1.341, ön yüz 277 test, tsc, eslint, derleme; canlı önce/sonra, tarayıcıda. Sağlam (T53): önbellek tazeliği, işletme değişimi, çıkış; Telegram ayarı zaten bozulmuyordu. Sağlam (T54): öteki sayfalı listelerin sıralaması. T55: fikir 10 parça 1 (1.348 + 281 test; canlı ve tarayıcıda). T56: fikir 10 parça 2 (1.356 + 281 test; canlı: tam, kısmi, elle silinmiş, yetki, satışla aynı anda; defter farkı oluşmadı). T57: fikir 10 parça 3 bitti (1.360 + 282 test; canlı ve tarayıcıda). T58 (28.12): API güvenliği, hata 214-216 (1.366 test, canlı önce/sonra). T59 (28.12): fikir 9 parça 1 (1.371 + 285 test; canlı: kesim, silinen iş, konsinye satış, yetki; 44 kalemde stokla aynı; tarayıcıda). T60 (28.12): fikir 9 parça 2 (`owner-materials-doc.ts`, `GET /customers/:id/materials.pdf|print`, PdfViewer `shareable`); hata 214: birleşen "Geldi" satırı en son gelişin yerinde duruyor, 72 kesim gelişten önce görünüyordu (testli, canlı 72 → 0; numara 217 sayılır). T61 (28.12): fikir 9 parça 3, BİTTİ (canlı: kapalı/açık/bağsız/başka hesap/başka işletme, tarayıcıda iki taraf). Not: genel örtük dönüşüm (`main.ts`) mantıksal alanlarda "false" metnini true yapar; arayüz hep gerçek değer yolladığı için etkisi görülmedi, veri açan yeni alanlarda ham değere bakılsın. T62 (28.12, hata arama: müşteri malının satışı): hata 218 müşteri kendi malını aldıysa fiyat düzeltme borç ve pay kaydını karıştırıyordu (`saleEntries`, 40 yerine 180); hata 219 teklif yazıldıktan sonra devredilen malın satışı eski sahibe alacak yazıp stoğunu eksiye düşürüyordu (`resolveOwnership`, klasör adı da). Rastgele 570 adım (teklif, onay, düzeltme, devir, silme, iş): bakiye, satış, stok, hareket, döküm tutarlı. Eski yanlış kayıtlar kendiliğinden düzelmez. T63 (28.12, fikir 6 parça 1): `showcase-request.service.ts`, `POST /public/shops/:slug/quote-requests`, `QuoteRequestForm.tsx`; `quote_requests.source/showcase_pick`, `account_id` boş olabilir, `shop_profiles.quote_requests_enabled` (kapalı). Canlı: aynı numara aynı anda 5 → 3 kayıt, komşu 404, özellik kapalı → düğme yok, eski talepler durdu. T64 (28.12, parça 2): `showcaseLine` hizmet satırını bugünkü kademe fiyatıyla doldurur (silinen hizmette serbest satır). Yolda hata 220: müşteri hesabı talebinin malzemesiz işleme satırı düzenlenemiyor (Kaydet kapalı) ve onaylanınca işe dönüşmüyordu (400); `lineReady/freeWork`, `convertLocked` başlık + `pricedMeasure`, `matchQuoteRecords` (fiyat düzeltme işe yansımıyordu). T65 (28.12, parça 3, fikir bitti): `customer-portal.activity` olayı (kişi bilgisi yok) + `summary.showcase` → `showcaseNotice`/`linkToast`, işletme başına bir kez; 1.398 + 293 test; bilgisayar ve telefon genişliğinde denendi; Telegram'a gerçek gönderim denenmedi (kanal ortak). T66 (28.12, hata arama): teklif şablonları, hata 221-222: stoksuz kalemin ürün türü şablona yazılmıyordu; şablondaki malzeme getirilmediği için "Malzeme seçilmedi" görünüyor, tükenen tabaka uyarısız kalıyor, komisyon oranı düşüyordu (`lib/quoteTemplate.ts`, `applyTemplate`; 1.398 + 298 test, tarayıcıda önce/sonra). Eski şablonlarda kaybolmuş tür geri gelmez. T67 (28.12, fikir 8 parça 1): `on_credit` + `supplier_payments`, `SupplierAccountsService` (borç alımdan hesaplanır, ayrıca saklanmaz; ödeme en eski vadeden), `SupplierDebt.tsx`, `PaymentChoice.tsx`; API'de alan gelmezse peşin. Canlı: fiyat/tedarikçi/ödeme düzeltme, geri alma, dolar, eşzamanlı ödeme, yetki, başka işletme; ödeme kâr raporunu değiştirmiyor; tarayıcıda iki genişlik. T68 (28.12, parça 2): `supplier_payments.kind='opening'`, `GET /suppliers/:id/statement`, `POST …/opening` (tedarikçi satırı kilitli, para birimi başına bir), `SupplierStatement`; canlı 3 eşzamanlı açılış → 1 kayıt, yetki, başka işletme; 1.404 + 299 test, tarayıcıda iki genişlik. Parça 3: `dashboard.totalPayable` ve sabah özeti `SupplierAccountsService.accounts()` kullanabilir (`nextDue`); döviz ayrı yazılmalı. T69 (28.12, hata arama: değişiklik talepleri, ilk kez canlı): hata 223 işletme profili ve Ayarlar formu bütün alanları gönderdiği için onay bekleyen değişiklik sonraki kayıtta sessizce siliniyordu (`lib/changedFields.ts`, yalnız değişen alan gider); hata 224 aynı adlı ilçeli il değişikliği onaylanınca (Bolu Merkez → Düzce Merkez) ilçe boşalıyordu (`applyApproved`). 1.405 + 301 test; tarayıcıda önce/sonra, onay canlı. Kaybolmuş eski talepler geri gelmez. Okundu, sorun görülmedi: katalog talepleri, logo, geri çekme, çift onay kilidi. T70 (28.12, fikir 8 parça 3, fikir BİTTİ): `openDues`, `SupplierAccountsService.totals/dues`, `dashboard.supplierPayable(Other)`, sabah özetinde vadesi geçen + 7 gün; önizleme satın alma yetkisi olmayana borcu göstermez, Telegram metni gösterir; 1.407 + 301 test, canlı ve tarayıcıda; Telegram'a gerçek gönderim denenmedi. T71 (28.12): fikir 12 yazıldı, dayanağı canlı görüldü; kod değişmedi. T72 (28.12): alım ve tedarikçi hesabı, hata 225-227 (1.409 + 301 test, canlı önce/sonra; tarayıcıda denenmedi). T73 (28.12): vitrin isteği, hata 228-231 (1.410 + 304 test, canlı ve tarayıcıda). T74 (28.12): ham adlar ve yarıda kalan durumlar bütün programda tarandı, hata 232-235 (1.413 + 309 test, canlı ve tarayıcıda; gerçek e-posta/WhatsApp gönderilmedi). T75 (28.12): iptal/silme sonrası yaşayan kayıtlar, hata 236-237 (1.417 test, canlı; arayüz kodu değişmedi). T76 (28.12): ilk kez Türkçe sayı yazımı, hata 238-239 (335 ön yüz testi; tahsilat, alım ve teklif kutuları tarayıcıda, tahsilat iki tarayıcı dilinde; öbür ekranların kutuları tek tek denenmedi). Sağlam: sahipsiz gönderilen konsinye kalemin sahibini sunucu buluyor (canlı); değişiklik talepleri yalnız okundu, sorun görülmedi.
