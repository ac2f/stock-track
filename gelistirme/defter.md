# Fikir defteri: StockTrack

Burada büyük fikirler durur. Siz onaylamadan hiçbiri yapılmaz.
Bakmak için "defterde ne var", karar için "2'yi onaylıyorum", "2'de şunu değiştir: ..." ya da "2'yi istemiyorum" yazmanız yeter.

Durumlar: **Karar bekliyor** · **Onaylandı** · **Yapılıyor** · **Bitti** · **Reddedildi**

| No | Fikir | Ne kazandırır | Durum |
|---|---|---|---|
| 1 | Havaleden tek dokunuşla tahsilat | Bankaya gelen parayı ikinci kez elle yazmazsınız | Karar bekliyor |

## 1. Havaleden tek dokunuşla tahsilat
**Durum:** Karar bekliyor · 27.12.2026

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
