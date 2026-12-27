# Fikir defteri: StockTrack

Burada büyük fikirler durur. Siz onaylamadan hiçbiri yapılmaz.
Bakmak için "defterde ne var", karar için "2'yi onaylıyorum", "2'de şunu değiştir: ..." ya da "2'yi istemiyorum" yazmanız yeter.

Durumlar: **Karar bekliyor** · **Onaylandı** · **Yapılıyor** · **Bitti** · **Reddedildi**

| No | Fikir | Ne kazandırır | Durum |
|---|---|---|---|
| 1 | Havaleden tek dokunuşla tahsilat | Bankaya gelen parayı ikinci kez elle yazmazsınız | Reddedildi |
| 2 | Söz verilen teslim günü | Geciken ve bugün yetişmesi gereken işi müşteri aramadan görürsünüz | Bitti |
| 3 | Fire hesabı | Çöpe giden malzemenin kaç metrekare ve kaç lira olduğunu görürsünüz | Bitti |
| 4 | Bekleyen işleri birlikte kesme | Aynı malzemeden işler için daha az tabaka gider | Karar bekliyor |
| 5 | Fire parçanın şeklini fotoğrafla çıkarma | Düzgün olmayan artan parçalar da stokta ölçüsüyle durur ve kesimde kullanılır | Karar bekliyor |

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
**Durum:** Karar bekliyor · 27.12.2026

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
**Durum:** Karar bekliyor · 27.12.2026 (sizin fikriniz)

**Tek cümleyle:** Artan parçayı telefonla üstten çekersiniz; program gerçek şeklini ve ölçüsünü çıkarıp stoğa yazar, sonraki kesimde o parçayı kullanırsınız.

**Bugün nasıl:** İş bitince artan parçayı stoğa yalnız en ve boy olarak ekleyebiliyorsunuz. Köşesi kesilmiş ya da içinden harf çıkmış bir parça dikdörtgen gibi görünüyor, üstüne ne sığacağı belli olmuyor. iyiCAM'de tabakaya istediğiniz şekli verebiliyorsunuz ama o şekli elle çizmeniz gerekiyor.

**Nasıl çalışacak:**
1. Ölçüsü bilinen dört işareti bir kez yazdırıp düz bir masaya ya da mata sabitlersiniz.
2. Artan parçayı işaretlerin arasına koyar, StockTrack'te "Şeklini çek"e basıp üstten fotoğraflarsınız.
3. Program eğik duruşu düzeltir, kenarı bulur ve fotoğrafın üstüne çizer. Yanlış köşeyi parmağınızla düzeltirsiniz.
4. "Stoğa ekle" dersiniz. Parça küçük çizimi, en büyük eni ve boyu ve gerçek metrekaresiyle görünür.
5. Kesim için şekli DXF (çizim dosyası) olarak indirir, iyiCAM'de tabakanın sınırı yaparsınız. Yerleşim o şeklin içinde kalır.

**Örnek:** 3 mm pleksiden bir köşesi kesik, 800×600'lük bir parça arttı. Bugün stokta 0,48 m² dikdörtgen görünür. Çekince 0,41 m² ve kesik köşesiyle görünür; iyiCAM o köşeye harf koymaz.

**iPhone'un LiDAR sensörü:** Milimetrik ölçü için uygun değil, santimetre düzeyinde ölçüyor. StockTrack tarayıcıda çalıştığı için o sensöre erişemez de; ayrı bir iPhone uygulaması gerekirdi. Fotoğraf yolu her telefonda çalışır.

**Sizden beklenen kararlar:**
1. Ne kadar hassas olsun? a) 1-2 mm, kesimde kenardan 5 mm pay bırakılır. b) 1 mm'nin altı; sabit bir çekim yeri ve telefonun bir kez ayarlanması gerekir. Önerim: a, çünkü artan parçada kenar payı zaten bırakılır.
2. En büyük parça ne kadar? a) 1 metreye kadar, tek fotoğraf. b) Daha büyük, birkaç fotoğraf birleştirilir. Önerim: önce a, çünkü birleştirme işi büyütür ve hatayı artırır.
3. Saydam pleksi çok mu? a) Çoğu renkli ya da mat, folyosu üstünde. b) Çoğu saydam. Önerim: b ise önce sizden birkaç gerçek fotoğraf alıp deneyelim, çünkü saydam kenarı bulmak en zor kısım.

**Parçalar:**
- [ ] 1: İşaret sayfası, fotoğraftan şekil çıkarma, elle düzeltme ve DXF indirme (stoka dokunmaz)
- [ ] 2: Şekli stoktaki parçaya bağlama: küçük çizim ve gerçek metrekare
- [ ] 3: iyiCAM'de tek adımda "artan parçadan tabaka aç"

**Değişmeyecekler:** Artan parçayı bugünkü gibi en ve boyla ekleme, tabaka stoğu, fiyatlar, fire raporundaki eski kayıtlar.
**Zor yanı:** Bilgisayarda ürettiğim 72 yapay fotoğrafla denedim (dört işaret, yaklaşık 80 cm'lik parçalar). Malzemenin kalınlığı bilinince hata çoğunlukla 0,4 mm, en kötüsü 0,8 mm; parça zeminle neredeyse aynı renkteyken 1,7 mm oldu. Kalınlık hesaba katılmazsa 10 mm'lik malzemede 3 mm'yi, telefonun mercek bozulması düzeltilmezse 4 mm'ye yakını buldu. Kalınlık stokta kayıtlı olduğu için ilki çözülür; ikincisi telefona göre değişir. Gölge, parlama ve saydam malzeme denenmedi, gerçek fotoğrafta sonuç daha kötü olabilir.
**Büyüklük:** büyük

**Değişiklikler:**
