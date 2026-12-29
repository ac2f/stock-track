# Fikir defteri: StockTrack

Burada büyük fikirler durur. Siz onaylamadan hiçbiri yapılmaz.
Bakmak için "defterde ne var", karar için "2'yi onaylıyorum", "2'de şunu değiştir: ..." ya da "2'yi istemiyorum" yazmanız yeter.

Durumlar: **Karar bekliyor** · **Onaylandı** · **Yapılıyor** · **Bitti** · **Reddedildi**

| No | Fikir | Ne kazandırır | Durum |
|---|---|---|---|
| 1 | Havaleden tek dokunuşla tahsilat | Bankaya gelen parayı ikinci kez elle yazmazsınız | Reddedildi |
| 2 | Söz verilen teslim günü | Geciken ve bugün yetişmesi gereken işi müşteri aramadan görürsünüz | Bitti |
| 3 | Fire hesabı | Çöpe giden malzemenin kaç metrekare ve kaç lira olduğunu görürsünüz | Bitti |
| 4 | Bekleyen işleri birlikte kesme | Aynı malzemeden işler için daha az tabaka gider | Reddedildi |
| 5 | Fire parçanın şeklini fotoğrafla çıkarma | Düzgün olmayan artan parçalar da stokta ölçüsüyle durur ve kesimde kullanılır | Reddedildi |
| 6 | Vitrinden doğrudan teklif isteği | Vitrine bakan kişinin isteği, siz yeniden yazmadan taslak teklif olur | Bitti |
| 7 | Maliyeti bilinmeyen stok | Kâr, fire ve stok değeri eksiksiz çıkar; stoğu bozmadan maliyet yazarsınız | Reddedildi |
| 8 | Tedarikçi hesabı | Hangi tedarikçiye ne kadar borcunuz var, ne zaman ödenecek, görürsünüz | Bitti |
| 9 | Müşteri malı dökümü | Fason işte müşterinin getirdiği malzemeden ne kaldığını hem siz hem müşteri görür | Bitti |
| 10 | Yanlış girilen alımı düzeltme | Yanlış yazılan fiyat ya da adet, stok değerini ve kârı bozmadan düzelir | Bitti |
| 11 | Satıştan iade | Müşterinin geri getirdiği birkaç parça, bütün teklif silinmeden stoğa ve cariye işlenir | Reddedildi |
| 12 | Teklif geçmişi ve kopyalama | Müşteriye önce ne fiyat verdiğinizi, ne istediğini görürsünüz; eski teklifi baştan yazmadan yenisini açarsınız | Bitti |
| 13 | Yıllar geçse de hızlı ve hafif kalmak | Yedekler dörtte birine iner, disk dolmaz, birikmiş kayıtla yavaşlayan ekranlar hızlanır | Bitti |
| 14 | Bu iş ne zaman biter? | Müşteriye tutabileceğiniz bir gün söylersiniz; yetişmeyecek işi günü geçmeden görürsünüz | Bitti |
| 15 | Stok geçmişi | Ne girdi, ne kesildi, ne satıldı: gün gün görürsünüz; yanlış girişi geri alırsınız | Yapılıyor |

## 1. Havaleden tek dokunuşla tahsilat
**Durum:** Reddedildi · 27.12.2026 (kafanıza yatmadı; özellik araması mutabakat dışında sürüyor)

**Tek cümleyle:** Bankaya gelen havaleyi, tutarını ve tarihini yeniden yazmadan müşterinin carisine işlersiniz.

**Bugün nasıl:** Mutabakat ekranına banka dökümünü yüklüyorsunuz. Tahsilatı daha önce girmediyseniz ekran "tahsilatı girip tekrar arayın" diyor. Tahsilat ekranına gidip müşteriyi, tutarı, tarihi ve bankayı elle yazıyor, geri dönüp eşleştiriyorsunuz.

**Nasıl çalışacak:**
1. Banka dökümünü bugünkü gibi yüklersiniz.
2. Karşılığı olmayan her havalenin altında programın tahmin ettiği müşteri ve güncel borcu görünür. Yanlışsa başka müşteri seçersiniz.
3. "Tahsilat olarak işle"ye basarsınız. Tahsilat yazılır, bakiye düşer, havale eşleşmiş olur.

**Örnek:** Dökümde "FAST GELEN SAHIN TABELA 12.000" var. Program "Şahin Tabela, borcu 15.000 TL" der. Dokunursunuz, borç 3.000 TL'ye iner. KDV'li seçerseniz (%20) carisinden 10.000 düşer, borç 5.000 kalır.

**Sizden beklenen kararlar:**
1. Kaydı kim onaylasın? a) Her havaleyi siz onaylarsınız. b) Adı birebir tutanlar kendiliğinden işlenir. Önerim: a, çünkü aynı adda iki müşteri olabilir ve yanlış cariye yazılan para zor fark edilir.
2. KDV'li seçeneği nasıl gelsin? a) Kapalı gelir, gerekince açarsınız. b) O müşterinin son tahsilatındaki gibi gelir. Önerim: b, çünkü aynı müşteri genelde hep aynı şekilde öder.
3. Bankadan çıkan paralar da olsun mu (gider olarak işle)? a) Evet, ikinci adımda. b) Hayır, yalnız gelen para. Önerim: a.

**Parçalar:**
- [ ] 1: Karşılıksız havalede müşteri seçip "Tahsilat olarak işle"
- [ ] 2: Müşteriyi addan tahmin etme ve borcunu gösterme
- [ ] 3: Gönderen hesabı hatırlama: aynı IBAN'dan ikinci havalede müşteri hazır gelir
- [ ] 4: Çıkan parayı gider olarak işleme (3. karara bağlı)

**Değişmeyecekler:** Döküm yükleme, bugünkü eşleştirme, elle tahsilat girme. Siz basmadan hiçbir para cariye yazılmaz (1. kararda a seçilirse).
**Zor yanı:** Havaleyi gönderen kişi müşterinin adını taşımayabilir (eşi ya da muhasebecisi göndermiş olabilir). O zaman müşteriyi ilk seferde siz seçersiniz. Tahmini 12 uydurma örnekte denedim, hepsi tuttu; gerçek dökümünüzde denenmedi.
**Büyüklük:** orta

**Değişiklikler:**

## 2. Söz verilen teslim günü
**Durum:** Bitti · 27.12.2026

**Tek cümleyle:** Her işe müşteriye söylediğiniz günü yazarsınız; program geciken ve bugün yetişmesi gereken işleri kendisi öne çıkarır.

**Bugün nasıl:** Üretim kuyruğunda işin eklendiği ve bittiği gün var, müşteriye ne gün söz verdiğiniz yok. Sıra elle diziliyor. Takvimde teslim randevusu açabiliyorsunuz ama kuyrukta "bu iş gecikti" diye bir uyarı çıkmıyor. Hangi işin acil olduğu aklınızda ya da bir kâğıtta duruyor.

**Nasıl çalışacak:**
1. Teklif hazırlarken ya da işi kuyruğa eklerken "Söz verilen gün"ü seçersiniz. Boş da bırakabilirsiniz.
2. Kuyrukta işin yanında "Bugün", "Yarın" ya da "2 gün gecikti" yazar.
3. Üstte "Geciken 2 · Bugün 3" görünür. Dokununca yalnız o işler kalır.
4. "Güne göre sırala"ya basarsanız kuyruk en acil işten başlar. Elle dizdiğiniz sıra kaybolmaz, geri dönebilirsiniz.

**Örnek:** Şahin Tabela'ya salı günü için söz verdiniz. Çarşamba sabahı işin yanında kırmızı "1 gün gecikti" yazar. İş bitince uyarı kalkar.

**Sizden beklenen kararlar:**
1. Gün nereye yazılsın? a) Teklife bir kez yazılır, o tekliften çıkan bütün işlere geçer; işte tek tek değiştirebilirsiniz. b) Yalnız işe yazılır. Önerim: a, çünkü sözü çoğunlukla teklifi verirken veriyorsunuz.
2. Müşteri bu günü görsün mü? a) Hayır, yalnız siz görürsünüz. b) Teklif belgesinde ve müşteri panelinde görünür. Önerim: önce a, çünkü yazılı bir gün müşteri için bağlayıcı söz sayılır.
3. Sabah özetine geciken işler eklensin mi? a) Evet. b) Hayır. Önerim: a, çünkü programı açmadan haberiniz olur.

**Parçalar:**
- [x] 1: İşe söz verilen gün, kuyrukta "bugün / gecikti" yazısı ve süzgeci
- [x] 2: Teklifte gün seçme ve işlere geçmesi (1. karara bağlı)
- [x] 3: Güne göre sıralama
- [x] 4: Sabah özetinde geciken ve bugünkü işler (3. karara bağlı)

**Değişmeyecekler:** Kuyruğu elle dizme, işi bitirme, borç ve stok hesabı, takvimdeki randevular. Gün yazmadığınız işler bugünkü gibi görünür.
**Zor yanı:** Günü yazmazsanız program bir şey söyleyemez. Program işin yetişip yetişmeyeceğini de hesaplamaz, yalnız günün geçtiğini söyler. Kayıtlara yeni bir alan eklenmesi gerekir; eski işlerde boş kalır.
**Büyüklük:** orta

**Değişiklikler:**
- 27.12.2026: Onaylandı, kararlar 1a, 2a, 3a. Gün teklife yazılır ve işlere geçer, müşteri görmez, sabah özetine geciken işler eklenir.
- 27.12.2026: 1. parça bitti. Kuyrukta işin tarihinin yanındaki 📅 simgesine dokunup gün yazılır. "Geciken" ya da "Bugün" süzülüyken elle sıralama kapanır, görünmeyen işlerin sırası karışmasın diye.
- 27.12.2026: 2. parça bitti. Teklif formunda "Söz verilen gün" seçilir, teklif işe dönünce bütün işlerine geçer. İşte elle değiştirdiğiniz gün, sonradan teklifin fiyatını düzeltseniz de korunur.

## 3. Fire hesabı
**Durum:** Bitti · 27.12.2026

**Tek cümleyle:** Tabakadan kesilip satılamayan parçanın her ay kaç metrekare ve kaç lira tuttuğunu görürsünüz.

**Bugün nasıl:** 1500×3050 tabakadan 1000×2000 kesince program stoktan 1500×2000 düşüyor. Yanda kalan 500×2000'lik şerit stokta görünmüyor. Kâr hesabı da yalnız sattığınız ölçünün maliyetini sayıyor. Yani o şeridin parası hiçbir yerde yazmıyor ve kâr olduğundan yüksek görünüyor. Program kaç milimetre düştüğünü zaten kaydediyor, yalnız size söylemiyor.

**Nasıl çalışacak:**
1. Rapor ekranında "Fire" bölümü açılır. Seçtiğiniz dönemde stoktan düşen, satılan ya da işlenen ve boşa giden metrekare yan yana durur.
2. Boşa giden kısmın parası son alış fiyatınızla hesaplanır.
3. Altında hangi malzemede ve hangi işte en çok fire verdiğiniz sıralanır.
4. İş bitirirken "Kalan parçayı stoğa ekle" derseniz o parça fireden düşer.

**Örnek:** Tabakanın metrekaresini 400 TL'ye aldınız. Yukarıdaki kesimde 3 m² düştü, 2 m² sattınız. Rapor "1 m² fire, 400 TL" yazar.

**Sizden beklenen kararlar:**
1. Fire kârdan düşülsün mü? a) Hayır, yanında ayrı satır olarak görünür. b) Evet, net kâr fire kadar azalır. Önerim: önce a, çünkü alıştığınız kâr sayıları bir anda değişmez; rakamlara güvenince b'ye geçilir.
2. İşlenen müşteri malzemesinin firesi de sayılsın mı? a) Hayır, yalnız sizin malınız. b) Evet, ama parasız, yalnız metrekare. Önerim: a, çünkü o malzemenin parası sizden çıkmıyor.
3. Teklif hazırlarken uyarsın mı ("bu kesim 1 m² fire verir")? a) Evet, ikinci adımda. b) Hayır, yalnız rapor. Önerim: a, çünkü fiyatı vermeden önce bilmek raporu sonradan görmekten faydalı.

**Parçalar:**
- [x] 1: Raporda dönemin firesi, metrekare ve lira
- [x] 2: Malzemeye ve işe göre sıralama
- 3: Teklifte fire bilgisi: istenmedi, yapılmayacak
- 4: Net kârdan düşme: şimdilik istenmedi, rakamlara güvenince yeniden sorulur

**Değişmeyecekler:** Stoktan düşme kuralı, fiyatlar, müşterinin gördüğü belgeler, borçlar.
**Zor yanı:** Hesap, programın kesim kuralına dayanır. Yandan artan şeridi elle kenara ayırıp stoğa eklemezseniz program onu fire sayar. Alış fiyatı girilmemiş malzemede yalnız metrekare görünür. Yalnız tabakada çalışır; metre ve adetle satılan malzemede fire bilgisi yok. Eski kayıtlarda sonuç yaklaşık olabilir. Örnek verilerde hesabın çıktığını denedim, gerçek kayıtlarınızda denenmedi.
**Büyüklük:** orta

**Değişiklikler:**
- 27.12.2026: Onaylandı, kararlar 1a, 2a, 3b. Fire ayrı satırda görünür, yalnız sizin malınız sayılır. Teklif hazırlarken uyarı olmaz (3. öneriyi istemediniz), 3. parça bu yüzden yapılmayacak.

## 4. Bekleyen işleri birlikte kesme
**Durum:** Reddedildi · 27.12.2026 (istemediniz)

**Tek cümleyle:** Kuyrukta aynı malzemeden bekleyen işleri tek tabakaya nasıl sığdıracağınızı program çizer, daha az tabaka gider.

**Bugün nasıl:** Program her işi ayrı düşünüyor. 1500×3000 tabakadan 1000×700'lük (en 1000, boy 700) iki iş keserseniz, ilki için tabakadan 700 mm'lik, ikincisi için bir 700 mm'lik şerit daha düşüyor. Oysa parçaları çevirince ikisi yan yana sığıyor ve 1000 mm'lik tek şerit yetiyor. Yeni Fire bölümü bu kaybı artık gösteriyor ama azaltmaya yardım etmiyor.

**Nasıl çalışacak:**
1. Kuyrukta "Birlikte kes" düğmesine basarsınız. Program aynı malzemeden bekleyen işleri yan yana getirir: "Pleksi 3 mm: 6 iş".
2. İstemediğiniz işin işaretini kaldırırsınız.
3. Program parçaları tabakalara yerleştirip çizer ve farkı söyler: "Tek tek: 9,8 m². Birlikte: 8,9 m²."
4. Çizimi yazdırıp makinenin başına götürürsünüz.
5. Kesim bitince "Hepsi bitti" dersiniz; stoktan çizimdeki kadar düşer.

**Örnek:** 1000×700'lük iki iş bekliyor. Bugün tabakadan 2,1 m² düşer, 0,7 m² boşa gider. Birlikte kesince 1,5 m² düşer, 0,1 m² boşa gider.

**Sizden beklenen kararlar:**
1. Parçaları tabakaya zaten başka bir programda (iyicam ya da Corel) mı yerleştiriyorsunuz? a) Evet, orada yapıyorum. b) Hayır, elle ya da göz kararı. Önerim: a ise bu fikri yapmayalım ya da yalnız 3. parçayı yapalım (stoktan doğru düşsün); aynı işi iki yerde yapmak yük olur.
2. Parçalar arasında kesim payı ne kadar olsun? a) 5 mm. b) Ayarlardan ben yazarım. Önerim: b, başlangıçta 5 mm yazılı gelir.
3. Parçalar çevrilebilsin mi? a) Evet. b) Hayır, fırçalı ya da desenli malzemede yön önemli. c) İş işaretlenince çevrilmesin. Önerim: c, çünkü çoğu malzemede çevirmek yer kazandırır.

**Parçalar:**
- [ ] 1: Kuyrukta birlikte kesilebilecek işler ve çizim (stoka dokunmaz)
- [ ] 2: Çizimin yazdırılması
- [ ] 3: "Hepsi bitti": stoktan çizimdeki kadar düşme

**Değişmeyecekler:** Fiyatlar, müşterinin gördüğü belgeler, tek tek bitirilen işlerin stok düşümü, kuyruk sırası.
**Zor yanı:** Kazanç iş sayısına bağlı. Rastgele ölçülerle denedim: 3 işte fark yok, 5 işte %6, 8-12 işte %8-10 daha az malzeme gitti. Kesim payı bu denemede yoktu; gerçek işlerinizde sonuç başka olabilir. Yalnız dikdörtgen ölçüyle çalışır, harf gibi şekilli parçaların iç içe geçmesini hesaplamaz. 3. parça stok düşümüne dokunduğu için en dikkatli yapılacak yer orası.
**Büyüklük:** büyük

## 5. Fire parçanın şeklini fotoğrafla çıkarma
**Durum:** Reddedildi · 27.12.2026 (iptal ettiniz: fire şekli dijitale aktarılmayacak, fotoğraflı yol da istenmiyor)

**Tek cümleyle:** Artan parçayı telefonla çeker, köşelerine dokunursunuz; program gerçek şeklini ve ölçüsünü çıkarıp stoğa yazar, sonraki kesimde o parçayı kullanırsınız.

**Bugün nasıl:** İş bitince artan parçayı stoğa yalnız en ve boy olarak ekleyebiliyorsunuz. Köşesi kesilmiş ya da içinden harf çıkmış bir parça dikdörtgen gibi görünüyor, üstüne ne sığacağı belli olmuyor. iyiCAM'de tabakaya istediğiniz şekli verebiliyorsunuz ama o şekli elle çizmeniz gerekiyor.

**Nasıl çalışacak:**
1. Ölçüsü bilinen dört işareti bir kez yazdırıp duvara ya da zemine sabitlersiniz. 150×300'lük tabakanın firesi için araları ona göre açılır.
2. Parçayı işaretlerin arasına koyar, StockTrack'te "Şeklini çek"e basıp karşıdan fotoğraflarsınız.
3. Köşelere sırayla dokunursunuz. Dokunurken parmağınızın altı büyütülmüş görünür. Malzemenin rengi ve saydam olması fark etmez, köşeyi sizin görmeniz yeter.
4. Program eğik duruşu düzeltir, şekli milimetre olarak çizer. "Stoğa ekle" dersiniz; parça küçük çizimi ve gerçek metrekaresiyle görünür.
5. Kesim için şekli DXF (çizim dosyası) olarak indirir, iyiCAM'de tabakanın sınırı yaparsınız. Yerleşim o şeklin içinde kalır.

**Örnek:** 150×300 tabakadan bir köşesi kesik, 150×120'lik parça arttı. Bugün stokta 1,80 m² dikdörtgen görünür. Beş köşesine dokunursunuz; 1,62 m² ve kesik köşesiyle görünür, iyiCAM o köşeye harf koymaz.

**LiDAR neden ilk yol değil:**
- StockTrack tarayıcıda çalışıyor; iPhone'un tarayıcısı bu sensörü sitelere açmıyor. Ayrı bir iPhone uygulaması gerekir, o da yalnız LiDAR'lı modellerde çalışır.
- LiDAR rengi değil uzaklığı görür. Masada yatan 3 mm'lik levha ile masa arasındaki fark, sensörün yaklaşık 1 cm'lik hatasının altında kalır; kenarı seçemez. Parça boşlukta durursa (ör. sehpa üstünde) bu engel azalır.
- Cam gibi yansıtan yüzeylerde ölçümleri bozuluyor. Yani en çok yardım beklediğiniz saydam parçada en zayıf olduğu yer orası.

Renkten bağımsız çalışma isteğinizi bu yüzden dokunarak işaretleme karşılıyor.

**Sizden beklenen kararlar:**
1. LiDAR ne olsun? a) Bu fikirde olmasın. b) Fotoğraf yolu bitince ayrı bir iPhone uygulamasıyla denensin. Önerim: a, çünkü ayrı uygulama ayrı bakım ve Apple'ın yıllık geliştirici üyeliğini ister, saydam parçayı da çözmez.
2. Büyük parçayı nerede çekersiniz? a) Duvara dayalı. b) Yerde. Önerim: a, çünkü 3 metrelik parça için yaklaşık 3 metre uzaktan çekmek gerekir; yerde bunun için merdivene çıkmanız gerekir.

**Verdiğiniz yanıtlar:** Santimetreye kadar hata kabul, daha azı daha iyi. Parçalar 1 metreyi geçebiliyor (150×300'ün firesi). Çoğu saydam değil ama saydam olan da var.

**Parçalar:**
- [ ] 1: İşaret sayfası, fotoğrafta köşelere dokunma, ölçülü şekil ve DXF indirme (stoka dokunmaz)
- [ ] 2: Şekli stoktaki parçaya bağlama: küçük çizim ve gerçek metrekare
- [ ] 3: Kenarı programın kendi bulması: zeminden rengi ayrılan malzemede dokunmaya gerek kalmaz, yuvarlak kenarlar da çıkar. Saydamda yine dokunursunuz
- [ ] 4: iyiCAM'de tek adımda "artan parçadan tabaka aç"

**Değişmeyecekler:** Artan parçayı bugünkü gibi en ve boyla ekleme, tabaka stoğu, fiyatlar, fire raporundaki eski kayıtlar.
**Zor yanı:** Hassasiyet dokunmanın özenine bağlı. Bilgisayarda hesapladım, gerçek fotoğrafla denemedim. 150×300'lük alanda özenli dokunuşta en kötü köşe genelde 8 mm, özensiz dokunuşta 16-20 mm şaşıyor. 1 metrelik parçada özensiz dokunuşta bile 9 mm. Yani küçük parçada 1 cm tutuyor, büyükte büyüteç ve özen gerekiyor. 3. parçada program kenarı kendisi bulunca hata düşer: 80 cm'lik yapay fotoğraflarda çoğunlukla 0,4 mm çıktı. Kesimde kenardan pay bırakmak yine gerekir.
**Büyüklük:** büyük; ilk parça orta

**Değişiklikler:**
- 27.12.2026: Tamamen iptal edildi. Hiçbir parçası kodlanmadı.
- 27.12.2026: Yanıtlarınız işlendi. Köşelere dokunma ilk parçaya alındı (saydam ve her renk için), büyük parça için duvarda çekim eklendi, kenarı kendi bulma 3. parçaya kaydı. LiDAR'ın sınırları yazıldı.

## 6. Vitrinden doğrudan teklif isteği
**Durum:** Bitti · 28.12.2026

**Tek cümleyle:** Vitrininize bakan kişi üye olmadan teklif ister; istek "Gelen talepler"inize düşer, siz tek düğmeyle taslak teklife çevirirsiniz.

**Bugün nasıl:** Vitrindeki fiyat hesaplayıcı tahmini tutarı gösteriyor ama sonunda yalnız WhatsApp mesajı açıyor. Gelen mesajdaki hizmeti, ölçüyü ve adedi teklife elle yazıyorsunuz. WhatsApp numarası göstermeyen işletmede bu düğme hiç çıkmıyor. Programın içinden talep göndermek için kişinin müşteri hesabı açması gerekiyor, vitrin sayfasında da buna götüren bir düğme yok.

**Nasıl çalışacak:**
1. Kişi vitrin sayfanızda hizmeti, ölçüyü ve adedi seçip "Teklif iste"ye basar.
2. Adını ve telefonunu yazar, isterse not ekler, bilgilerinin size iletileceğini onaylar.
3. İstek "Gelen talepler" ekranınıza düşer. Yanında "vitrinden" yazar.
4. "Teklife çevir" dersiniz. Müşteri, hizmet, ölçü ve adet dolu gelir. Fiyatı siz kontrol edip gönderirsiniz.
5. İstemediğiniz isteği bugünkü gibi reddedersiniz.

**Örnek:** Ayşe akşam 11'de vitrininizde 20 cm'lik kutu harften 12 adet hesaplar, 300 ₺ görür ve "Teklif iste"ye basar. Sabah talebi açarsınız, 12 adet ve 20 cm yazılıdır. Montajı ekleyip teklifi gönderirsiniz.

**Sizden beklenen kararlar:**
1. Kim istek gönderebilsin? a) Üye olmadan, ad ve telefonla. b) Yalnız müşteri hesabı olanlar. Önerim: a, çünkü bir kez fiyat soracak kişi hesap açmaz.
2. Bu düğme açık mı gelsin? a) Kapalı gelsin, her işletme kendisi açsın. b) Herkeste açık olsun. Önerim: a, çünkü gelen isteklere bakacak biri gerekir.

**Parçalar:**
- [x] 1: Vitrinde "Teklif iste" formu ve isteğin "Gelen talepler"e düşmesi
- [x] 2: "Teklife çevir" deyince seçilen hizmetin, ölçünün ve adedin teklif satırına dolması
- [x] 3: İstek gelince uygulama içi bildirim, bağlıysa Telegram mesajı

**Değişmeyecekler:** WhatsApp düğmesi, müşteri hesabından gelen talepler, fiyatlarınız. Kendiliğinden teklif gönderilmez.
**Zor yanı:** Üye olmayan kişi sahte ya da alay için istek yollayabilir. Aynı yerden ve aynı numaradan gelen istek sayısı sınırlanır, ama yanlış yazılmış bir numarayı program anlayamaz. Kişinin adı ve telefonu saklanacağı için forma aydınlatma metni konur.
**Büyüklük:** orta

## 7. Maliyeti bilinmeyen stok
**Durum:** Reddedildi · 27.12.2026 (istemediniz)

**Tek cümleyle:** Alış fiyatı bilinmeyen malzemeler tek listede görünür, fiyatını yazarsınız; kâr, fire ve stok değeri tamamlanır.

**Bugün nasıl:** Kâr, fire ve makine kazancı ekranları "şu kadarının alış maliyeti bilinmiyor, hesaba katılmadı" diyor; stok değeri dosyası da yalnız kaç kalem olduğunu yazıyor. Hangi malzemeler olduğunu göstermiyorlar. Maliyet yazmanın tek yolu satın alma kaydı açmak, o da malı ikinci kez stoğa ekliyor. Programa başlarken elinizde olan mallar bu yüzden hep maliyetsiz kalıyor. Deneme verisinde 990 stok kaydının 123'ü böyle.

**Nasıl çalışacak:**
1. Kâr raporundaki "maliyeti bilinmiyor" yazısına basarsınız, liste açılır: malzeme, kalınlık, elinizde kaç tane var, son dönemde ne kadar satıldı. En çok satılan en üsttedir.
2. Satıra alış fiyatını yazarsınız: tabakada tabaka fiyatı, ötekilerde metre ya da adet fiyatı.
3. Fiyat aynı malzemenin alış kaydı olmayan hepsine uygulanır. Stok miktarı, tedarikçi borcu ve kasa değişmez.
4. Raporlar o andan sonra bu fiyatla hesaplar. Sonra gerçek bir alış girerseniz o geçerli olur.

**Örnek:** Programa başlarken rafta 14 tabaka 10 mm pleksi vardı. Listede "Pleksi 10 mm, 14 tabaka" yazar, 4.000 ₺ girersiniz. Bu ay sattığınız iki tabakanın kârı görünür, stok değeriniz 56.000 ₺ artar.

**Sizden beklenen kararlar:**
1. Yazdığınız fiyat geçmiş satışların kârını da doldursun mu? a) Evet. b) Hayır, yalnız bundan sonrakiler. Önerim: a, çünkü o mal satıldığında da bu fiyata alınmıştı; geçmiş ay raporlarındaki kâr değişir.
2. Fiyatı kim yazabilsin? a) Satın alma yetkisi olanlar. b) Yalnız yönetici. Önerim: a, alış fiyatını zaten onlar giriyor.

**Parçalar:**
- [ ] 1: Maliyeti bilinmeyen malzemelerin listesi ve raporlardan oraya giden bağlantı
- [ ] 2: Listede fiyat yazma ve raporların bu fiyatı kullanması
- [ ] 3: Stok açarken isteğe bağlı "alış fiyatı" kutusu

**Değişmeyecekler:** Alış kayıtları, stok miktarı, borçlar, satış fiyatlarınız. Alış kaydı olan malzemenin maliyeti yine alıştan gelir.
**Zor yanı:** Önerilen satış fiyatı kâr yüzdesiyle alıştan hesaplanan malzemelerde, yazdığınız maliyet öneriyi de değiştirir. Eski fiyatı hatırlamıyorsanız yaklaşık yazarsınız, sonuç da o kadar doğru olur.
**Büyüklük:** orta

## 8. Tedarikçi hesabı
**Durum:** Bitti · 28.12.2026 ("uygulanabilir" dediniz)

**Tek cümleyle:** Aldığınız malın borcu tedarikçinin hesabına yazılır, ödedikçe düşer; kime ne kadar borcunuz olduğunu ve vadesini görürsünüz.

**Bugün nasıl:** Alımın tutarı yazılıyor, ama ödenip ödenmediği hiçbir yerde tutulmuyor, vadesi de sorulmuyor. İşletme özetindeki "Ödenecek" tutarı yalnız müşterilere olan borcunuzu ve kira gibi sürekli giderleri sayıyor, tedarikçileri saymıyor. Rehber bugüne kadar ödemeyi "Gider" olarak girmenizi söylüyordu; bu da aynı malın parasını kârdan iki kez düşürüyordu (bu tur rehberi düzelttim).

**Nasıl çalışacak:**
1. Alım girerken "peşin ödedim" ya da "borç yaz" seçersiniz; borçta kaç gün vade olduğunu da yazabilirsiniz. Tutar tedarikçinin hesabına eklenir.
2. Tedarikçiyi açınca borcu, alımları ve ödemeleri tarih sırasıyla görürsünüz.
3. "Ödeme yap" ile tutarı yazarsınız, borç düşer. Bu ödeme gider sayılmaz, kârı değiştirmez.
4. Vadesi yaklaşan ödemeler sabah özetinde ve işletme özetindeki "Ödenecek" içinde görünür.

**Örnek:** 10 Ocak'ta 30.000 ₺'lik pleksi alıp 30 gün vade yazdınız. Tedarikçi listesinde "30.000 ₺, 9 Şubat" yazar. 20 Ocak'ta 12.000 ₺ öderseniz 18.000 ₺ kalır.

**Sizden beklenen kararlar:**
1. Eski alımlar borç sayılsın mı? a) Hayır, tedarikçiye bir açılış borcu yazarsınız. b) Evet, hepsi borç olarak gelir. Önerim: a, çünkü eskilerin çoğu ödenmiştir ve program bunu bilmiyor.
2. Yeni alımda hazır seçili gelen hangisi olsun? a) Borç yaz. b) Peşin ödedim. Önerim: işinizde hangisi daha sıksa o; bilmediğim için size soruyorum. **Kararınız: a, borç yaz.**
3. Tedarikçi borcunu kim görsün? a) Satın alma yetkisi olanlar. b) Yalnız yönetici. Önerim: a, alış fiyatlarını zaten onlar giriyor.

**Parçalar:**
- [x] 1: Alımda peşin/borç seçimi, tedarikçide borç ve ödeme yazma
- [x] 2: Tedarikçi ekstresi ve açılış borcu
- [x] 3: Vadesi gelenlerin sabah özetinde ve "Ödenecek" tutarında görünmesi

**Değişmeyecekler:** Müşteri carileri, stok, alış maliyeti ve kâr hesabı. Ödeme takibi istemeyen işletme "peşin" seçip bugünkü gibi çalışır.
**Zor yanı:** Dövizli alımda borç o para biriminde tutulmalı, yoksa kur değişince kalan tutar yanlış görünür. Bugüne kadar ödemeleri gider yazdıysanız eski kayıtlar kendiliğinden ayıklanmaz.
**Büyüklük:** büyük
**Değişiklikler:** 28.12.2026 · Karar 2: yeni alımda "Borç yaz" hazır seçili gelir.

## 9. Müşteri malı dökümü
**Durum:** Bitti · 28.12.2026 ("uygulanabilir" dediniz)

**Tek cümleyle:** Fason iş yaptığınız müşterinin getirdiği malzemenin ne kadarının geldiği, hangi işte ne kadarının harcandığı ve ne kaldığı tek sayfada görünür.

**Bugün nasıl:** Müşterinin malını stoğa "Müşteriye ait" diye giriyorsunuz. Program her kesimi ve her düşüşü biliyor, ama bunu müşteriye göre toplayıp göstermiyor: müşterinin sayfasında, ekstresinde ve kendi panelinde malzemesi hiç yok. "Benim malzemeden ne kaldı?" sorusu için stok listesinde müşteriyi aratıp kalemlere tek tek bakmanız gerekiyor.

**Nasıl çalışacak:**
1. Müşterinin sayfasında "Malzemesi" bölümü açılır: elinizdeki her malı, kalan ebadı ya da adediyle görünür.
2. Bir mala dokununca hareketleri çıkar: ne zaman geldi, hangi işte ne kadar kesildi, ne kadar kaldı.
3. "Dökümü ver" ile bunun PDF'ini alır ya da WhatsApp'tan gönderirsiniz.
4. İsterseniz müşteri kendi panelinde de aynı listeyi görür, sizi aramadan öğrenir.

**Örnek:** Ayşe Hanım 5 tabaka pleksi bıraktı, üç işte 3 tam tabaka ve birinin yarısı kesildi. Sayfasında "1 tabaka 2050×3050, 1 tabaka 2050×1525 kaldı" yazar; altında üç iş tarihiyle sıralanır.

**Sizden beklenen kararlar:**
1. Müşteri kendi panelinde görsün mü? a) Siz müşteri başına açarsanız görür. b) Bağlı her müşteri görür. c) Yalnız siz görün. Önerim: a, çünkü hangi müşteriye göstereceğinize siz karar verirsiniz.
2. Dökümde kesimden çöpe giden alan (fire) ayrı yazsın mı? a) Hayır, yalnız düşen ve kalan. b) Evet. Önerim: a, fire müşteriyle tartışma çıkarabilir; siz fire raporunda zaten görüyorsunuz.

**Parçalar:**
- [x] 1: Müşteri sayfasında malzemesi ve hareketleri (28.12.2026)
- [x] 2: Yazdırılan ve gönderilen döküm (28.12.2026)
- [x] 3: Müşteri panelinde görünme (28.12.2026)

**Değişmeyecekler:** Müşteri malının girilmesi, işlenmesi, satılması ve fiyatlar. Dökümde tutar yazmaz.
**Zor yanı:** Adet ve metre malı bugüne kadar işlenince müşterinin stoğundan düşmüyordu (bu tur düzelttim). Eski kayıtlarda kalan fazla görünür; bir kez sayım yapıp düzeltmek gerekir.
**Büyüklük:** orta

## 10. Yanlış girilen alımı düzeltme
**Durum:** Bitti · 27.12.2026 ("uygulanabilir" dediniz)

**Tek cümleyle:** Satın almada yanlış yazdığınız fiyatı, adedi ya da tedarikçiyi sonradan düzeltir, hiç olmaması gereken alımı geri alırsınız.

**Bugün nasıl:** Kaydedilen alım değiştirilemiyor ve silinemiyor; ekranda yalnız yeni alım girme ve listeye bakma var. Oysa malzemenin maliyeti son alıştan okunuyor: 1.800 yerine 18.000 yazarsanız stok değeri şişer, o malzemeden yaptığınız işler zararda görünür. Bugün tek çare doğru fiyatla bir alım daha girmek; bu da stoğu ve alış toplamını iki kez artırır, fazlasını elle düşmeniz gerekir.

**Nasıl çalışacak:**
1. Satın alma listesinde alıma dokunup "Düzelt" dersiniz.
2. Fiyatı, tedarikçiyi, tarihi, belge bilgisini değiştirirsiniz. Stok değeri ve kâr raporları yeni fiyata göre hesaplanır.
3. Adedi değiştirirseniz stok da aradaki fark kadar artar ya da azalır.
4. "Alımı geri al" derseniz gelen mal stoktan çıkar, alım listeden kalkar.
5. Mal o arada satıldıysa ya da kesildiyse program hangi parçanın kullanıldığını yazar ve yalnız kalanı geri alabileceğinizi söyler.

**Örnek:** 10 tabaka pleksiyi tabakası 18.000 ₺ diye girdiniz, doğrusu 1.800 ₺. "Düzelt" deyip fiyatı yazarsınız; stok değeri 180.000 ₺'den 18.000 ₺'ye iner, 10 tabaka yerinde durur.

**Sizden beklenen kararlar:**
1. Kim düzeltebilsin? a) Satın alma yetkisi olanlar. b) Yalnız yönetici. Önerim: b, çünkü geçmiş kâr raporlarını değiştirir.
2. Eski alımlar için süre sınırı olsun mu? a) Olmasın, ama kimin neyi değiştirdiği görünsün. b) Tahsilattaki gibi 3 gün. Önerim: a, yanlış fiyat çoğunlukla ay sonunda raporda fark edilir.

**Parçalar:**
- [x] 1: Fiyat, tedarikçi, tarih ve belge bilgisini düzeltme (stok değişmez)
- [x] 2: Alımı geri alma
- [x] 3: Adet düzeltme

**Değişmeyecekler:** Yeni alım girme, stok ve satışlar. Geri alma mal kullanıldıysa satışa dokunmaz.
**Zor yanı:** Tabaka alımında her tabaka ayrı kayıttır; bir kısmı kesildiyse geri alma yalnız dokunulmamış tabakalar için yapılabilir. Fikir 8 de yapılırsa düzeltme tedarikçi borcunu da değiştirmelidir.
**Büyüklük:** orta
**Değişiklikler:** 27.12.2026 · Kararlar önerilen gibi alındı (yalnız yönetici, süre sınırı yok, değişiklik geçmişi görünür). Alımla birlikte tedarikçi fiyat listesine yazılmış yanlış fiyat da düzelir. İşletmeler arası alım buradan düzeltilmez.
27.12.2026 · Bitti. Denemek için: Satın Alma ekranında bir alımın altındaki "Düzelt", "Geri al" ve "Düzeltme geçmişi".

## 11. Satıştan iade
**Durum:** Reddedildi · 27.12.2026 (istemediniz)

**Tek cümleyle:** Müşteri aldığı malın bir kısmını geri getirince yalnız o kısmı geri alırsınız; satışın kalanı olduğu gibi durur.

**Bugün nasıl:** Satışı geri almanın tek yolu kaynak teklifi silmek (rehber 5.18). O da teklifin tamamını, kuyruktaki işleriyle birlikte geri alır. Müşteri 10 LED trafodan 2'sini geri getirdiğinde bunu yapamazsınız. Cariye elle alacak yazıp stoğu ayrıca elle artırmanız gerekir. O zaman da satış raporda 10 adet görünmeye devam eder; ciro ve kâr fazla çıkar.

**Nasıl çalışacak:**
1. Kuyruk ekranındaki "Malzeme satışları" listesinde ya da müşterinin ekstresinde satışa dokunup "İade al" dersiniz.
2. Satıştaki kalemler çıkar; hangisinden ne kadar geldiğini yazarsınız. Satılandan fazlası yazılamaz.
3. Program iade tutarını satıştaki fiyattan hesaplar, indirim ve KDV varsa payıyla düşer. Tutarı değiştirebilirsiniz.
4. Mal sağlamsa "stoğa geri koy", bozuksa "stoğa koyma" seçersiniz.
5. Kaydedince müşterinin borcu iade kadar azalır. Ekstrede ayrı bir "İade" satırı görünür; ilk satış silinmez.
6. Müşteri parayı önceden ödediyse iade tutarı alacağı olur; isterseniz parayı geri verdiğinizi aynı ekranda yazarsınız.

**Örnek:** Ahmet Bey'e tanesi 300 ₺'den 10 trafo sattınız, borcu 3.000 ₺. İkisini geri getirdi. İade kaydından sonra borcu 2.400 ₺, stoğunuz 2 adet fazla olur; o ayın cirosu 600 ₺ azalır.

**Sizden beklenen kararlar:**
1. İade hangi ayın raporundan düşsün? a) İadenin yapıldığı ayın. b) Satışın yapıldığı ayın. Önerim: a, çünkü geçmiş ayın raporu sonradan değişmez.
2. Kim iade alabilsin? a) Tahsilat girme yetkisi olanlar. b) Yalnız yönetici. Önerim: a, müşteri tezgâhtayken yönetici beklenmez; kimin yaptığı kayıtta görünür.

**Parçalar:**
- [ ] 1: Adet ve metreyle satılan malda iade (stok, cari, ekstre, rapor)
- [ ] 2: Tabakadan kesilen parçada iade: parça kendi ölçüsüyle ayrı stok kaydı olur
- [ ] 3: Müşteriye ait (emanet) malın iadesi ve müşteriye para geri verme

**Değişmeyecekler:** Teklifi silip bütün satışı geri alma bugünkü gibi kalır. İşçilik ve kesim işleri iade edilmez.
**Zor yanı:** Kesilen parça tabakaya yeniden yapışmaz; bu yüzden tabakada iade, tam tabakayı değil parçayı stoğa koyar. İade faturası programdan kesilmez, muhasebecinizin ayrıca kesmesi gerekir.
**Büyüklük:** orta

## 12. Teklif geçmişi ve kopyalama
**Durum:** Bitti · 28.12.2026 (1a, 2a, 3a: önerilen seçenekler)

**Tek cümleyle:** Müşteriye gönderdiğiniz teklifin her hali saklanır, müşterinin yazdığı istek kaybolmaz; eski bir teklifi tek düğmeyle kopyalayıp yenisini açarsınız.

**Bugün nasıl:** Gönderdiğiniz teklifi düzenleyince eski hali ekrandan silinir; izi yalnız denetim kaydında, okunması zor ham satırlar olarak kalır. Rehber "eski hâli saklamak istiyorsanız önce yazdırın" diyor (5.12). Müşteri bağlantıdan "montajı çıkarın, 800 olsun" yazdıysa, siz teklifi kaydedince bu not da teklif kartından silinir. Örnek verilerle denendi, ikisi de gidiyor. Kabul edilmiş teklif değiştirilemez; rehber "yeni teklif hazırlayın" diyor, ama kopyalama olmadığı için kalemleri baştan yazarsınız. Hazır şablon var, ama müşteriye özel tek bir iş için uygun değil.

**Nasıl çalışacak:**
1. Teklifi bugünkü gibi gönderirsiniz.
2. Müşteri değişiklik ister, siz teklifi düzenleyip kaydedersiniz. Program eski hali kendiliğinden saklar; numara değişmez.
3. Teklif kartında "3. hali · geçmiş" yazar. Dokununca bütün haller tarih sırasıyla çıkar: tutarı, kimin değiştirdiği, müşterinin o hale yazdığı not.
4. İki hal arasındaki fark tek bakışta görünür: "Montaj çıkarıldı, toplam 1.000 ₺ → 800 ₺".
5. Müşteri onaylayınca hangi hali onayladığı işaretlenir.
6. Her teklifte "Kopyala" düğmesi olur. Aynı müşteri ve kalemlerle yeni bir taslak açılır; müşteriyi, ölçüyü, fiyatı değiştirip kaydedersiniz.

**Örnek:** Ayşe Hanım'a 12.000 ₺ tabela teklifi verdiniz. "Işıksız olsun" yazdı, 9.500 ₺'ye indiniz, onayladı. İki ay sonra "bana ilk ne demiştiniz?" diye sordu: geçmişte 12.000 ₺'lik ışıklı hali kalemleriyle durur. Kopyalayıp yeni teklif olarak gönderirsiniz.

**Sizden beklenen kararlar:**
1. Hangi haller saklansın? a) Yalnız müşteriye gönderilmiş haller. b) Taslakta yapılan her değişiklik de. Önerim: a, taslak denemeleri listeyi doldurur.
2. Müşteri eski halleri görsün mü? a) Hayır, yalnız son hali görür. b) Evet. Önerim: a, eski fiyatı görmesi pazarlığı yeniden açar.
3. Kopyada fiyatlar ne olsun? a) Eski teklifteki fiyat kalır, güncel fiyat farklıysa yanında yazar. b) Kendiliğinden güncel fiyata geçer. Önerim: a, konuşulan fiyat siz görmeden değişmez.

**Parçalar:**
- [x] 1: Teklif kopyalama
- [x] 2: Gönderilmiş hallerin ve müşteri notlarının saklanması, kartta geçmiş listesi
- [x] 3: İki hal arasındaki fark ve onaylanan halin işaretlenmesi

**Değişmeyecekler:** Teklif numarası, müşterinin gördüğü sayfa, onay, işe çevirme, stok ve cari aynı kalır. Kabul edilmiş teklif yine düzenlenemez.
**Zor yanı:** Bugüne kadar değiştirilmiş tekliflerin eski halleri teklif kartında saklanmadı; geçmiş, özellik açıldıktan sonra başlar. Kopyada, artık stokta olmayan malzemenin kalemini sizin yeniden seçmeniz gerekebilir.
**Büyüklük:** orta

## 13. Yıllar geçse de hızlı ve hafif kalmak
**Durum:** Bitti · 28.12.2026 (beş parçanın hepsi onaylandı; 4'te önerilen seçenek: 1 yıl sonra arşiv)

**Tek cümleyle:** Kayıt biriktikçe büyüyen yedekleri ve veritabanını küçültür, yavaşlayan birkaç ekranı hızlandırır; siz bir şey yapmazsınız.

**Bugün nasıl:** Örnek verileri çoğaltıp yoğun bir işletmenin yaklaşık 3 yılı kadar kayıtla denedim: 118 bin iş, 38 bin satış, 437 bin stok hareketi, 1 milyon denetim kaydı, ayrıca 200 MB görsel. İyi haber: denediğim ekranların çoğu 0,1 saniyenin altında açıldı. Sorun daha çok yer kaplamada:
- **Yedekler.** Her gece alınan yedek sıkıştırılmadan yazılıyor ve son 14 gece saklanıyor. Görseller yedekte iki katı yer tutuyor (200 MB görsel, 400 MB). Denemede bir yedek 1.280 MB oldu; 14 gecelik yer 18 GB eder.
- **Denetim kaydı.** Görseller dışındaki verinin yarısından fazlası buydu (1 GB'ın 635 MB'ı). İki yıl saklanıyor.
- **Eşitleme günlüğü.** Yerel sunucu kullanılmasa bile her değişiklik için ayrıca bir satır yazılıyor. Bu, denemede toplu stok yazmayı yaklaşık %60 uzattı.
- **Yavaşlayanlar.** Stok değeri raporu 0,9; stok hareketleri 0,3; kâr zarar ve borç yaşlandırma 0,3 saniye. Hareketi çok olan müşterinin ekstresi (7.755 satır) 0,4 saniye ve 7 MB.

**Nasıl çalışacak:**
1. Gece yedeği sıkıştırılmış yazılır: denemede 1.280 MB yerine 300 MB, 14 gece 18 GB yerine yaklaşık 4 GB. Geri yükleme eski ve yeni yedeklerin ikisini de kabul eder.
2. Stok hareketleri ve stok değeri gibi ekranların sorguları sadeleşir. Denemede hareketlerin sayımı 0,27 saniyeden 0,02'ye indi. Ötekilerin kazancı henüz ölçülmedi.
3. Hiç yerel sunucu bağlanmadıysa eşitleme günlüğü yazılmaz. İlk yerel sunucu eklenince kendiliğinden başlar.
4. Eski denetim kayıtları sıkıştırılmış arşive taşınır: denemede 90 günden eski 919 bin kayıt 60 MB'a sığdı.
5. Görseller ve ekler veritabanından ayrı bir klasöre çıkar. Yedekte değişmeyen dosya her gece yeniden kopyalanmaz.

**Örnek:** Üç yıl sonra 14 gecelik yedeğiniz diskte 18 GB yerine yaklaşık 4 GB tutar, 5. parçayla 2 GB'ın altına iner.

**Sizden beklenen kararlar:**
1. Hangi parçalar yapılsın? a) Yalnız 1, 2 ve 3. b) Hepsi. Önerim: a, kazancın çoğu burada ve riski daha düşük. 4 ve 5 gerçekten yer sıkışınca yapılabilir.
2. 4 yapılırsa denetim kaydı ne zaman arşive gitsin? a) 1 yıl sonra. b) 90 gün sonra. Önerim: a, geçen aylara ekrandan bakmaya devam edersiniz. Arşive giden kayıt ekranda aranmaz; indirip bakarsınız.

**Parçalar:**
- [x] 1: Sıkıştırılmış gece yedeği ve iki biçimi de tanıyan geri yükleme
- [x] 2: Yavaşlayan ekranların sorguları ve eksik dizinin eklenmesi (dizin: aranan kaydı hızlı bulduran liste)
- [x] 3: Yerel sunucu yokken eşitleme günlüğünün yazılmaması
- [x] 4: Eski denetim kayıtlarının arşivi
- [x] 5: Görsel ve eklerin ayrı klasöre taşınması

**Değişmeyecekler:** Hiçbir iş kaydı silinmez. Rakamlar, raporların sonuçları ve saklanan gece sayısı aynı kalır.
**Zor yanı:** Yedek biçimi değişince geri yükleme çok dikkatli denenmeli. 3. parçada, ilk yerel sunucu eklendiği anda hiçbir değişiklik kaçmamalı. 5. parçada yedek artık iki parçadır: veritabanı ve dosya klasörü. Ölçümler çoğaltılmış örnek veriyle yapıldı; denetim kaydının payı sizde daha küçük olabilir.
**Büyüklük:** 1, 2 ve 3 birlikte orta; 4 orta; 5 büyük

## 14. Bu iş ne zaman biter?
**Durum:** Bitti · 28.12.2026 · Seçimler: 1b (m² başına dakika), 2a (pazartesi–cumartesi), 3b (bir gün pay)

**Tek cümleyle:** Müşteri "ne zamana olur?" diye sorunca program, makinenin önündeki işlere bakıp size bir gün önerir ve yetişmeyecek işi günü geçmeden söyler.

**Bugün nasıl:** Söz verdiğiniz günü yazabiliyorsunuz, ama program yalnız gün geçince "gecikti" diyor. Oysa gereken bilgilerin çoğu elinde: hangi iş hangi makinede, sıra nasıl, hangi güne söz verildi. iyiCAM'de hazırlanan işlerin kesim süresi de programa geliyor, ama yalnız bilgi olarak yazılıyor, hiçbir hesaba girmiyor.

**Nasıl çalışacak:**
1. Her makineye günde kaç saat çalıştığını bir kez yazarsınız, örneğin 6 saat.
2. Her işin tahmini süresi olur. iyiCAM'den süre geldiyse o kullanılır, süreyle ücretlendirilen işte o süre alınır. Ötekilere siz yazarsınız ya da boş bırakırsınız.
3. Kuyrukta makinenin adının yanında "11 saat iş var, perşembe biter" yazar. Süresi bilinmeyen iş varsa "3 işin süresi yok" diye ayrıca söyler.
4. Teklifte "Söz verilen gün"ün yanında "Önerilen: cuma" görünür. Dokunursanız yazılır, istemezseniz kendi gününüzü seçersiniz.
5. Söz verdiğiniz güne yetişmeyecek işin yanında, gün gelmeden "yetişmeyebilir" yazar.

**Örnek:** Router'ın önünde 11 saatlik iş var, günde 6 saat çalışıyor. Pazartesi sabahı 2 saatlik yeni bir iş geliyor. Toplam 13 saat eder; iş çarşamba biter, program çarşambayı önerir (bir gün pay seçerseniz perşembeyi). Çarşambaya söz verdiğiniz başka bir işi sıranın sonuna alırsanız o işin yanında "yetişmeyebilir" çıkar.

**Sizden beklenen kararlar:**
1. Süresi bilinmeyen işler ne olsun? a) Hesaba katılmaz, kaç tane oldukları yazılır. b) Makineye "m² başına kaç dakika" yazarsınız, program süreyi ondan bulur; bunu da yazmazsanız a gibi olur. Önerim: b, çünkü iyiCAM'den geçmeyen işler de sayılır.
2. Hangi günler çalışılıyor sayılsın? a) Pazartesi–cumartesi. b) Pazartesi–cuma. c) Her makine için ayrı seçilir. Önerim: a; tatil günleri başta sayılmaz, o günleri siz düşünürsünüz.
3. Önerilen güne pay eklensin mi? a) Hayır. b) Evet, bir gün. Önerim: b, çünkü malzeme takma, temizlik ve bekleme kesim süresinin içinde yok.

**Parçalar:**
- [x] 1: Makinenin günlük saati, işin tahmini süresi ve kuyrukta "şu kadar iş var, şu gün biter"
- [x] 2: iyiCAM'den gelen sürenin işlere kendiliğinden geçmesi
- [x] 3: Teklifte önerilen gün
- [x] 4: "Yetişmeyebilir" uyarısı, kuyrukta ve sabah özetinde

**Değişmeyecekler:** Günü yine siz seçersiniz, program kendiliğinden gün yazmaz. Kuyruğun sırası, fiyat, stok ve borç hesabı değişmez. Saat yazmadığınız makine bugünkü gibi görünür. Müşteri bu bilgileri görmez.
**Zor yanı:** Sonuç bir tahmindir; süreler eksikse öneri iyimser çıkar. Makinesi seçilmemiş işler hesaba girmez. iyiCAM süreyi işe değil teklifin bütününe gönderiyor; teklifte birden çok iş varsa süreyi bölüştürmek gerekir. Gerçek işlerinizdeki sürelerin ne kadar tuttuğunu ölçemedim. Kayıtlara yeni alanlar eklenmesi gerekir.
**Büyüklük:** orta

## 15. Stok geçmişi: ne girdim, ne kestim, ne zaman?
**Durum:** Onaylandı · 29.12.2026 ("Hepsini önerdiğin gibi yap") · Seçimler: 1a, 2b, 3a

**Tek cümleyle:** Hangi malzemenin ne zaman girdiğini, hangi gün kimin işi için kesildiğini ya da satıldığını tek ekranda görürsünüz ve yanlış girdiğiniz malzemeyi oradan silersiniz.

**Bugün nasıl:** Menüde *Sayım / Geçmiş › Hareketler* listesi var, ama kimin işi olduğunu, hangi teklif olduğunu, kimin girdiğini yazmıyor, malzeme adıyla aranamıyor ve silme yok. Kesimde yalnız "en 1000 mm düştü" yazıyor.

**Nasıl çalışacak:**
1. Menüde *Stok geçmişi* adıyla açılır; Stok ekranında da düğmesi olur.
2. Üstte dört düğme: Hepsi, Girenler, Kesilenler, Satılanlar. Yanında tarih ve arama (malzeme, müşteri ya da teklif numarası).
3. Satırlar gün gün dizilir. Kesimde malzeme, kesilen ölçü ve adet, müşteri, teklif numarası; girişte miktar, varsa tedarikçi ve giren kişi yazar.
4. Satıra dokununca ilgili teklif, iş ya da alım açılır.
5. Giriş satırında *Girişi sil* olur. Program önce neyin sileceğini gösterir, onaylayınca mal stoktan çıkar. Alımla girdiyse alım ve tedarikçi borcu da düzelir.

**Örnek:** 28 Aralık: "Dekota 5 mm Beyaz 2050×3050, 12 tabaka girdi, Ayşe". Altında "Pleksi 3 mm, 1000×600 mm 2 adet kesildi, Örnek Tabela, TKF-2026-0041". 12 yerine 2 girecektiniz: *Girişi sil* dersiniz, kesilmemiş tabakalar çıkar, doğrusunu yeniden girersiniz.

**Sizden beklenen kararlar:**
1. Girişi kim silebilsin? a) Yalnız işletme yöneticisi. b) Stok yazma yetkisi olan herkes. Önerim: a, çünkü alımı geri almak da bugün yalnız yöneticide.
2. Girilen malın bir kısmı kesildi ya da satıldıysa? a) Hiç silinmez. b) Yalnız kullanılmamış kısmı çıkar, kaç tane olduğu önce gösterilir. Önerim: b.
3. Silinen giriş listede ne olsun? a) Üstü çizili kalır, kimin ne zaman sildiği yazar. b) Listeden kalkar. Önerim: a, çünkü stok neden azaldı sorusunun yanıtı kaybolmaz.

**Parçalar:**
- [ ] 1: Geçmiş ekranı: düğmeler, arama, müşteri, teklif ve kesilen ölçü
- [ ] 2: Girişi silme

**Değişmeyecekler:** Kesim ve satış buradan silinmez; onlar bugünkü gibi işin ya da satışın kendisinden iptal edilir. Eski kayıtlar da listede görünür.
**Zor yanı:** Hareket defterinden önceki eski kayıtlarda müşteri ya da kesilen ölçü eksik olabilir.
**Büyüklük:** orta
