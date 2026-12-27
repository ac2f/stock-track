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
| Stok ve malzeme | Plaka, parça, sayım, transfer | `materials`, `stock`, `warehouses` | iyi | yüksek | T2: okuma, uçlar, rastgele (269 dizi) → 5 hata |
| Üretim kuyruğu | İşler, tekrar eden işler, saha | `processing`, `field` | orta | yüksek | T2: iki yanıt, sıra bozma → 3 hata; T8: süzülüyken sürükleme → 1 hata; T18: saha ve tekrar eden işler, aynı anda ve boşaltma → 7 hata |
| Mali işler | Fatura taslağı, taksit, KDV, kur | `fiscal`, `einvoice`, `currency` | orta | yüksek | T7: gece ve yılbaşı saati → 1 hata (11 kayıt türünde); T14: KDV ve kur, rastgele → 2 hata |
| Raporlar | Pano, kâr, makine kazancı | `reports` | orta | orta | T3: iki yanıt (4 rapor + cari, 450 adım) → 7 hata; stok değeri ayrıntılı bakılmadı |
| Yetki, işletmeler, lisans | Giriş, dükkân ayrımı, limit | `auth`, `shops`, `licensing`, `platform` | iyi | yüksek | T4: bütün uçlar yanlış hesapla denendi, sağlam; T19: süre ve sınırlar → 4 hata |
| İşletmeler arası, vitrin | Transfer, talep, vitrin | `shop-transfers`, `showcase` | orta | orta | T15: transfer, aynı anda ve rastgele → 4 hata; T16: vitrin ve yorumlar → 5 hata |
| Müşteri paneli ve paylaşım | Portal, hesap, teklif bağlantısı | `customer-accounts`, `portal` | orta | yüksek | T4: yetki ve gizlilik → sızıntı yok, 2 hata |
| Bildirim, Telegram | Hatırlatma, sabah özeti, bot | `notifications`, `telegram` | orta | orta | T9: sabah özeti → 2 hata; T17: borç hatırlatması ve bot → 8 hata |
| Yedek, eşitleme, kurulum | Yedek, çevrimdışı sunucu | `backups`, `sync` | orta | yüksek | T11: yedek → 8 hata; T13: eşitleme, iki tarafta rastgele iş → 8 hata; kurulum betiği bakılmadı |

## Yarım iş
Yok. Onaylı fikirler: 2 (teslim günü, kararlar 1a 2a 3a) ve 3 (fire, kararlar 1a 2a 3b; teklifte uyarı YOK). Fikir 2 bitti (T5, T6, T8, T9). Fikir 3 bitti (T12). Fikir 4, 6 ve 7 karar bekliyor, 5 iptal. Sıradaki: hata arama (kurulum betiği, KDV açık işletme).

## Commit bekleyenler
Yok.

## Bulgular
Hepsi T1 (27.12.2026), önce canlı uygulamada gösterildi, sonra bozulan testle.

1. Aynı anda iki "para almadan borç kapat" borcu birden çok kez siliyordu (1.000 borç → −2.000 alacak). Neden: tutar kilitsiz okunuyordu. `lockBalance`.
2. Paralı borç kapatmaya üst üste basınca üç ayrı tahsilat yazılıyordu. Borç kilit altında yeniden sorulur (`requireDebt`), sonrakiler 400 alır.
3. Borç kapatma tahsilatını aynı anda iki kişi düzeltince bakiye kayıyordu (6/6). Önceki tutar artık kilit altında defterden okunur.
4. Borç kapatmanın yalnız tarihi düzeltilince bağlı indirim eski günde kalıyordu.
5. Kapatma indirimi geri alındıktan sonra tahsilat düzeltilince fark "fazla ödeme" ile yutuluyordu (950 yazınca borç 50 yerine 100). İndirim geri alınınca ödeme borç kapatma sayılmaz.
6. Aynı gün içinde yalnız günü yazılan tahsilat, saatli işin önüne geçiyordu; ekstre "son kapatmadan sonra"yı bulamayıp kapanmış borcu yeniden listeliyordu. Sıra: Türkiye günü, sonra kayıt anı (`sortLedger`).
7. Ödeme sorgusunda bitiş günü dışarıda kalıyordu; ekstre ve ödeme gün sınırları sunucu saatine bağlıydı. `tr-day.util.ts`.
8. Silinen tahsilat ya da gider, banka hareketinde "eşleşti" görünmeye devam ediyordu. `release-match.ts`.
9. Banka adı Türkçe harfsiz yazınca ("SAHIN TABELA") müşteri tanınmıyordu (12 örnekte 3 → 12).

Çalıştırılan: sunucu 1.086 test, rastgele 60 dizi (30'u düzeltmeden önce, 30'u sonra, UTC'de), eslint, tsc, ekstre ekranı masaüstü ve telefon. Ön yüz değişmedi (237 test düzeltmelerden önce geçti).
Sağlam bulunan: sıralı işlemlerde bakiye = defter toplamı = ekstre; KDV'li tahsilat düzeltme/silme; aynı teklifi iki kez dönüştürme (409).

### T2 (27.12.2026): stok ve üretim kuyruğu (kısaltıldı)
10-17. Düşmeyen işin silinmesi stoğu artırıyordu; bitmiş iş yeniden bitirilince tutar değişiyordu; iptal edilip yeniden bitirilen işe borç yazılmıyordu; başka depodaki malzemeyle iş bitmiyordu; eksi metrajda iş silinemiyordu; aynı tabaka iki satırda satılıp silinince iki katına çıkıyordu; sayım açıkken satılan mal iki kez düşüyordu; yedi listede gün sınırı kayıyordu.
Düzeltmeden önce bozulan kayıtlar kendiliğinden düzelmez; stoğu sayımla düzeltilir.

### T3 (27.12.2026): raporlar (kısaltıldı)
18-24. Dönemin son gün gideri sayılmıyordu; aynı ay ekranda kâr, dosyalarda zarardı (`profitLoss` artık `ProfitAnalysisService.analyze`); kâr-zarar dosyası seçili dönemi değil hepsini indiriyordu; geçmiş dönem yaşlandırması sonraki borçları gösteriyordu; kuyruk özeti dövizi TL gibi topluyordu; ay sınırı sunucu saatindendi; "8.0000 adet".
Sağlam: pano = kâr analizi = makine kazancı = kâr-zarar; yaşlandırma toplamı = toplam alacak.

### T4 (27.12.2026): yetki ve müşteri paneli
25. Müşteri paneli, portal (prova, dosya), saha panosu ve takvimde stoktaki malzeme "İş"/"Kalem" görünüyordu: ham SQL boş kalan `material_plates.name` sütununu okuyordu. Adlar `line-name.loader.ts` ile üretilir; `mp.name` okuyan sorguyu test yakalar.
26. Geçerliliği bugün biten teklif, son gününde sabah 03:00'ten sonra "süresi dolmuş" sayılıyordu (panel ve paylaşım bağlantısı). `validityPassed`: son gün dahil. Tarihi bugün yalnız API yazıyor, etkisi düşük.

Sağlam bulunan (canlı): oturumsuz 574 uç; izinsiz çalışan; müşteri hesabı işletme uçlarında 403; komşu işletmenin tam yetkili yöneticisi başka işletmenin kayıt numaralarıyla 4.765 deneme, veri dönmedi; ikinci müşteri ilkinin teklif, ekstre, bağ ve talebine 404. Vitrin uçları (`showcase`, `customer-reviews`) hız sınırına takıldı, vitrin turunda denenecek.
Çalıştırılan: sunucu 1.114 test, eslint, tsc, derleme. Ön yüz değişmedi, testleri koşulmadı; panele tarayıcıda bakılmadı (yanıtlar okundu).
İzinsiz çalışan form listelerini görür (tedarikçi telefonu, banka IBAN'ı, kâr oranı): bilerek açık (`@AnyShopMember`), daraltmak güvenlik ayarı → Sorular 2.

### T8 (27.12.2026): güne göre sıralama
29. Kuyrukta arama ya da süzgeç açıkken (ya da gruplu görünümde) sürüklenen işler, görünmeyen işlerin önüne atlıyordu: `reorderQueue` verilen işlere 0,1,2 yazıyordu. `placeInSlots`: yalnız kendi yerleri arasında yer değişir. Aynı anda sürükleme dükkân başına danışma kilidiyle (satır kilidi denendi, 36 kilitlenme verdi).
30. Satış ve alım listesinde malzemenin türü yüklenmiyordu: ad türsüz, markasızda "—[—] —x300.00x300.00". İki listede `template.category` yüklenir (`line-name-lists.spec.ts`).

Güne göre sıralama yalnız ekranda (`sortNodesByDay`, `localStorage` `st_queue_sort`); `queue_order` değişmez, o sırada sürükleme kapalı.
Sağlam bulunan (canlı, adında tür eksik mi): teklif, kuyruk, iş geçmişi, müşteri ekstresi ve hareketleri, stok.

### T9 (27.12.2026): sabah özeti
31. Son parçası kullanılıp stoktan kalkan tabakanın bekleyen işi özette "Hizmet" görünüyordu: malzeme `withDeleted` olmadan yükleniyordu.
32. Uzun "Gereken plakalar" listesi 3.900 karakteri doldurunca azalan stok ve teklif bölümleri mesajdan düşüyordu. `ROW_STEPS`: sığana kadar her bölüm kısalır, bölüm düşmez.

Geciken ve bugünkü işler `render` içinde, Türkiye gününe göre (`trDayIndex`), bölüm başına en çok 10 satır.
Sağlam: "bugün kuyruğa düşen tekrarlayan iş" sayısı (işler 06:40, özet 08:00, ikisi de Türkiye saatiyle).

### T10 (27.12.2026): fire raporu
33. Kalan parçası stoğa eklenmiş iş iptal edilince ya da silinince tabaka tam ebadıyla dönüyor, parça da stokta kalıyordu. Parça artık işe bağlı (`stock_movements` ilk giriş satırı, `ref_type='processing_job'`); `withdrawOffcuts` kullanılmamışsa geri alır. Eski parçalarda bağ yok: elle çıkarılmalı, fireden de düşmez.

Fire: `reports/services/waste.util.ts` + `waste-report.service.ts`. Yeni sütun yok: kesim anındaki öteki kenar, bugünkü ebattan kesimler sondan başa geri eklenerek bulunur; ebat elle değiştirildiyse yaklaşık.
Sağlam: 473 rastgele kesim, bağımsız sayımla ±0,01 m². Aynı tabakanın satış + işlemede iki kez düşmesi belgelenmiş davranış (REHBER "Aynı tabaka"), hata değil; fire de iki kez sayılır.

### T11 (27.12.2026): yedek alma ve geri yükleme
34. **Satır sonunda kesilmiş yedek "tamamlandı" diyordu, veri gidiyordu** (stok hareketi 2.825 → 3, bütün anahtar ve indeksler yok): psql yarım COPY'yi hatasız sayar. `restore-plan.util.ts` `inspectDump` son satırı arar, yoksa veritabanına dokunmadan reddeder.
35. Ortasında hata olan geri yükleme veritabanını yarım bırakıyordu. Artık `--single-transaction`.
36. Yedekten sonra tablo eklenmişse eski sürümün yedeği yüklenemiyor, anahtarların çoğu siliniyordu. Tam yedekte önce şema aynı işlemde boşaltılır (`CLEAR_SCHEMA_SQL`); yanıt `restartNeeded`. `DEPLOYMENT.md` "Geri dönmek" komutunda aynı hata vardı.
37. Yükseltme öncesi yedek ilk gece siliniyordu (ada göre sıralama). Ayıklama yalnız gece yedeklerine bakar.
38. Disk dolunca yarım `.sql` en yeni yedek gibi duruyordu. `.partial` adıyla yazılır, bitince adı değişir.
39. Açık anahtar dosyası kaybolunca gizli anahtarın üzerine yenisi yazılıyordu: eski şifreli yedekler açılamazdı. Açık anahtar hep gizli anahtardan türetilir, bozuk dosyanın üzerine yazılmaz.
40. `DELETE /backups?keep=` (boş) bütün yedekleri siliyordu. Telegram günü ve saatleri, dosya adları UTC'ydi; Türkiye saati oldu. Geri yükleme önbelleği boşaltmıyordu.
41. **Fare üstüne gelince renkli düğmelerin yazısı kayboluyordu** (beyaz yazı, açık gri zemin; uygulamanın bütün `btn-primary`, `btn-danger` … düğmeleri): `@apply btn`, sade düğmenin `:hover` kuralını da kopyalıyor. `styles/buttons.test.ts`. Ders: ekran görüntüsünde fareyi düğmenin üstünde de bırak.

Sağlam: geri yüklenen veritabanı yedekle birebir (tek fark kendi denetim kaydı); üç geri yükleme sırasında 1.163 istek, 0 hata; şifreli yedek. Telegram'a gerçek gönderim denenmedi (jeton yok).
Araç notu: arayüz sunucusu `vite.sh ac|kapat` ile, tek kapıda (`--strictPort`); veriyi silen deneme yalnız ayrı veritabanında.

### T12 (27.12.2026): fire sıralaması
Fikir 3 bitti. `sumWaste` + `rankWaste` (`waste.util.ts`), malzeme ebatsız adla (`MaterialPlate.kindName`) toplanır. Sağlam: 36 rastgele kesim, malzeme ve iş sırası bağımsız sayımla birebir; malzemelerin ve işlerin toplamı = genel toplam.

### T13 (27.12.2026): merkez-yerel eşitleme
Soru: yerelde günlerce yapılan işler merkezde birebir aynı oluyor mu? Merkez kimlikleri tablo başına **sırayla** eşler; sırası belirsiz her çoklu kayıt yanlış satıra düşer.
42. Boş yerel sunucu kendi yasal taslaklarını ekliyordu, ilk yükleme (tür, sürüm) çakışmasıyla ölüyordu: yeni yerel sunucu hiç başlayamıyordu.
43. **Yerelde başlayan sayımın satırları merkezde başka ürünlere bağlanıyordu**: sayılan miktar başka ürüne yazıldı (1 tabaka → 41). Satır kimliği içerikten (`stableId`).
44. Yerelde verilen stok kodu merkezde değişiyordu (basılı etiket yanlış) ve kod çakışınca eşitleme kalıcı duruyordu. Kod `docNos` ile taşınır; dolu koda rastlayan sayaç en yükseğin üstüne atlar.
45. Bir işlemde ~80'den çok kayıt varsa kimlikler taşınmıyordu (8 KB başlık). Bilgi gövdede gider.
46. Yerelde oluşturulan teklif ve hesap bağlantısı eşitlemeden sonra ölüyordu, adresi de dükkân ağınınkiydi. Jeton korunur, adres merkezin (`customerOrigin`).
47. 100 KB'ı geçen gönderim paketi hep 500 alıyordu, eşitleme duruyordu; aynı sınır büyük banka ekstresini de reddediyordu. Sınır 5 MB, eşitlemede 25 MB; aşarsa anlaşılır 413.
48. Geri alma (3 gün) ve fiyat düzeltme süresi merkeze varış saatiyle ölçülüyordu. `ShopContext.now()`.
49. **Teklif, satış ve alış kalemleri karışık sırada dönüyordu** (yeni teklif A-B-C-D-E → ayrıntı, düzenleme ve belge E-D-C-B-A). Çevrimdışı dönüştürülen teklifte işler merkezde başka ürüne bağlanıyordu (4 iş). `line-order.ts`: kalemlere 1 ms arayla `created_at`, `@AfterLoad` sıralar; eski teklifler tablodaki yerine göre. Eşitlemede `ShopContext.keepOrder`.

Yeni kod kuralı: okunan satırlardan sırayla kayıt açılıyorsa `keepOrder`, "şimdi" için `ShopContext.now()`.
Sağlam: tek ve çift taraflı rastgele iş (tohum 2, 5, 6, 11), eşitleme sonunda farklı satır 0, tekrar gönderim hepsi yinelenen; `sync-contract-test.mjs` tamamı geçti (Corel özelliğini kendisi açar). Zararsız farklar: bildirim kimliği, silinme saati, sayım adındaki gün.
Eski satış ve alışlarda (aynı ana yazılmış kalemler) sıra bilgisi yok, gelen sıra kalır. Eşitleme ajanı bu depolarda değil: 23505 kuralı (`SYNC.md` § tur) ajana da eklenmeli, ajan denenmedi.

### T14 (27.12.2026): KDV ve kur
50. **Onaylı teklifte bir kalemin fiyatı düzeltilince, başka işte pazarlıkla belirlenmiş nihai tutar hesaplanana dönüyordu** ve cariye fark yazılıyordu (404 → 2.665). `repriceJob`: fiyatı değişmeyen, tutarı elle belirlenmiş iş korunur. Kendi fiyatı değişen iş yeni fiyattan hesaplanır (bilinçli).
51. Yalnız günle girilen dövizli kayıt o gün girilen kuru görmüyordu (eski kur, ilk kursa "kur bulunamadı"): gün UTC gece yarısı sayılıyordu. `rateMoment` günün sonuna bakar. Kur 0 artık reddedilir.

Sağlam: 60 rastgele teklif (KDV'li ve KDV'siz, tevkifatlı, TRY ve USD): önizleme = sonuç = bakiye farkı, defter toplamı = bakiye, pazarlıksız işlerde fiyat geri alınınca bakiye aynı. Düzeltmeden önceki yanlış iş tutarları kendiliğinden düzelmez.

### T15 (27.12.2026): işletmeler arası işlem
52. KDV'si açık satıcının teklifi alıcıya 1.000 diye onaylatılıp cariye 1.200 yazılıyordu, alıcının alışı 1.000 kalıyordu. Satış artık onaylanan tutarla (`vatMode: 'none'`).
53. Yeni bir işletmeyle ilk işlemler aynı anda onaylanınca aynı işletmeye birden çok cari ve tedarikçi açılıyor, borç bölünüyordu (4 cari). `lockLinked`. Eskiden açılmış çift cariler birleştirilmez.
54. Aynı anda aynı yeni türde ürün girilince istekler 409 alıyor ya da ürün türü 3 kez açılıyordu (normal stok girişi dahil). `inOrder` (`common/utils/in-order.ts`), yalnız tek süreçte korur; sunucu tek süreç çalışır.
55. Aynı kalem iki satırda stoktan çok istenince teklif gidiyor, hata ancak onayda çıkıyordu. Toplam baştan karşılaştırılır.

Sağlam: beklerken kesilen tabaka onayda reddedilir, veri değişmez; üç aynı anda onaydan biri geçer; geri alma stok ve cariyi eski hâline getirir; 25 rastgele belgede teklif = satış = alış = kalem toplamı.
Araç notu: `komsu` satıcı olmalı (sistem sahibi iki tarafı yönettiğinden teklifi kendiliğinden onaylanır).

### T16 (27.12.2026): vitrin ve yorumlar
56. İşletme yanıt yazınca müşterinin yorumu "düzenlendi" görünüyordu. Yanıt ve gizleme artık `updated_at`e dokunmaz; eski kayıtta yanıt anı sayılmaz (yanıtı silinmiş ya da gizlenip açılmış eski yorumlar ayırt edilemez).
57. Sistem sahibinin gizlediği yorum silinip yeniden yazılınca yayına dönüyordu. Yenisi de gizli başlar (`hiddenBefore`).
58. Vitrin hesaplayıcısı sınırdaki ölçüde (ör. tam 10 cm) alt kademenin fiyatını gösteriyor, teklif üst kademeyi alıyordu.
59. İşletmenin yazdığı yorumda "İşletme" etiketi hiç çıkmıyor, yönetici ekranında "müşteri" yazıyordu (`business` / `shop`; tür artık dar).
60. Süresi dolmuş öne çıkarma "etkinleştir" deyince sessizce yayına girmiyordu; şimdi nedenini söyler. Profil türünde her zaman hata veren "Görsel ekle" düğmesi kaldırıldı.

### T17 (27.12.2026): Telegram botu ve borç hatırlatma
61. **Ciddi:** oturumu düşmüş (15 dk ya da yeniden başlatma) "Evet, kapat" düğmesi başka müşterinin borcunu siliyordu: `customerId` boş, TypeORM `where: { id: undefined }` koşulunu yok sayıp ilk müşteriyi döndürüyor. Bot oturumsuz düğmeyi reddeder, onay tek kullanımlık anahtar taşır (`newConfirm`/`takeConfirm`); `CustomersService.findOne`, `lockBalance`, `applyMovement` boş kimliği reddeder.
62. Vazgeçilen "borcu kapat" seçimi sonraki tahsilata taşınıyor, kalan borcu indirimle siliyordu; vazgeçilen tutar beklentisi de kalıyordu. `cst`, `pay`, `set`, `led` oturumu sıfırlar.
63. Grupta iki kişinin işlemi karışıyordu (birinin yazdığı tutar ötekinin müşterisine). Oturum artık kişi başına (`actAs`); dükkân seçimi sohbet başına kaldı.
64. "2 adet 1500" → 21.500, "1.500 TL 50 kuruş" → 1,50 yazılıyordu. Tek anlamlı tutar değilse sorar.
65. Reddedilen ya da hata veren işlemde bot susuyordu; nedenini yazar.
66. Kiralaması dolmuş işletmede bot kayıt yazabiliyordu (web yazdırmıyor); askıdaki işletme de listeden çıktı.
67. Adında tek `_` ya da `*` olan ürün ve müşteri bildirimleri Telegram'da reddediliyordu (Markdown). HTML'e geçti; tutarlar "1.234,50 ₺".
68. Borç hatırlatma 09:00 yerine 12:00'de gidiyor (UTC), pasif ve anonim cariler de sayılıyordu.

### T18 (27.12.2026): tekrarlayan işler, saha, boşaltılan alanlar
69. Tekrarlayan işte aynı anda basınca her basış ayrı ücretli iş açıyordu (3 basış, 3 iş). Gün önce koşullu ileri alınır, sonra iş açılır.
70. Ayın 1'indeki tekrarlayan iş 27'sinde erken çalıştırılınca hep 27'sine kayıyordu; planlı günden ilerler.
71. Bilgileri silinmiş (anonim) müşteriye her ay borç yazacak iş açılmaya devam ediyordu.
72. Müşteri provayı onayladığı anda işletme geri çekerse onay kayboluyordu (7 denemede 6). Güncelleme `status = pending` koşullu; yeni sürüm yüklemede de aynı koşul.
73. İş aşamasında aynı anda basış geçmişe üç satır yazıyor, müşteriye her satır için bildirim olayı çıkıyordu.
74. Ayrılmış çalışana atanmış randevu düzenlenemiyordu; formda "Ayrılmış çalışan" olarak görünür, çıkarılabilir.
75. Düzenlemede boşaltılan alan gönderilmiyor, eski değer kalıyordu: teklif notu, tedarikçi yetkili/telefon/not, randevu adres/not, stokta varyant ve tarihler.

### T19 (27.12.2026): lisans ve paket sınırları
76. Ana işletmenin süresi (Platform ya da lisans) uzatılınca şubeleri eski bitişte kilitli kalıyordu; paket ve özellik de geçmiyordu. `licensing/branch-sync.ts` aynı işlemde şubelere yazar.
77. Askıya alınan işletme şubesinden çalışmayı sürdürüyordu. Durum yalnız ana işletmeyle aynı durumdaki şubelere geçer. Sonuç: şubesi tek başına askıdayken ana işletme de askıya alınıp açılırsa şube de açılır.
78. Aynı anda dört içe aktarma 5 boş yere 20 cari ekleyebiliyordu. Limit artık yazma işleminin içinde, kilitli sayılır (önceki erken ret de durur).
79. Dolan cari ve stok limitinde "pasife alın" yazıyordu; böyle bir seçenek yok (sunucu `isActive`'i reddediyor). İletiler, kart ve rehber silmeyi önerir.
Çalıştırılan: sunucu 1.216, ön yüz 247 test, tsc, eslint; dört hata canlı ayrı veritabanında önce ve sonra. Kart yazısına tarayıcıda bakılmadı.
Okundu, sorun görülmedi (canlı denenmedi): çalışan/şube/cihaz kilidi, lisans sürümleme, vitrin hakkı, özel değer > paket > varsayılan.
Eskiden geride kalmış şube ana işletmenin bir sonraki uzatmasında (ya da bitiş yeniden kaydedilince) eşitlenir; gerçek veriye dokunulmadı.

### T20 (27.12.2026): stok değeri ve malzeme maliyeti
80. Türün standart ebadı boşsa kesilen tabakanın m² maliyeti yükseliyordu (488 → 1.951): fiyat KALAN ebada bölünüyordu. Aynı maliyet önerilen fiyata, kâra ve fireye de girer. `plate-cost.service.ts` alındığı ebada böler.
81. Standarttan farklı ebatta alınan tabaka standart ebada bölünüyordu (3 kat).
82. Toplu alışta satır yalnız ilk tabakaya bağlı: ötekiler türün SON alışını alıyordu (3 mm'ye 10 mm fiyatı, 4 kat). Artık giriş hareketinden kendi alışı bulunur; alışı olmayan parça aynı kalınlık/marka/varyant/renkten alır.
83. İşten kalan parça kalınlık, marka, renk, varyant ve ebadını kaybediyordu. Özellik katalogdan silinmişse türün varsayılanıyla yine girer. Eskiden eklenmiş parçalar düzelmez.
84. Alış listesi süzgeci bitiş gününü dışarıda bırakıyor, yalnız başlangıç verilince süzmüyordu (ekranda süzgeç yok, yalnız API).
Çalıştırılan: sunucu 1.224 test, tsc, eslint; hepsi canlı ayrı veritabanında (80-82 önce ve sonra, 83-84 yalnız sonra). Ön yüz değişmedi, testleri çalıştırılmadı. Rapor değerleri canlı hesaplandığı için geçmiş dönem kârı da değişir.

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

## Sorular
1. Düzeltmeden önce silinmiş tahsilatlara bağlı eski banka hareketleri "eşleşti" kalır. Bir kez taranıp açılsın mı? (gerçek veri değişikliği)
2. Hiç izni olmayan çalışan tedarikçi telefonunu, banka IBAN'ını ve varsayılan kâr oranını okuyabiliyor (formlar için açık). Kapatılsın mı?
3. Ayın 29-31'ine kurulan aylık tekrarlayan iş Şubat'tan sonra 28'inde kalıyor (31.01 → 28.02 → 28.03 → 28.04, kanıtlı). Düzeltmek için ayın günü saklanmalı: `recurring_jobs` içine yeni sütun. Eklensin mi?
4. Yedek arayüzden en çok 20 MB yüklenebiliyor (`frontend/nginx.conf`, bütün yüklemeler için koruyucu sınır). Yalnız geri yükleme adresi için yükseltilsin mi?
5. Her yerel sunucuya bütün işletmelerin kullanıcıları (parola özetleriyle) ve dükkân kayıtları gidiyor (`scope: global`, belgelenmiş). Yalnız o dükkânların çalışanları ve sistem sahipleri gönderilsin mi? (güvenlik ayarı; koddan okundu, canlı denenmedi)
6. Kullanılmayan cari için "pasife al" seçeneği yapılsın mı? Limit sayımı bunu zaten biliyor, ekranı ve sunucu alanı yok; bugün tek yol silmek.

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
