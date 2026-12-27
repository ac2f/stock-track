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
- Var olan dosyalarda prettier çalıştırılmaz. Pull request istenmeden açılmaz.
- Kalanı SKILL.md'deki gibi.

## Harita
| Parça | Ne yapar | Nerede | Test | Risk | Son tur, bakış yolu, sonuç |
|---|---|---|---|---|---|
| Cari, tahsilat, ekstre | Borç, tahsilat, borç kapatma, ekstre | `customers`, `payments` | iyi | yüksek | T1: taze değişiklik, rastgele, aynı anda → 7 hata |
| Banka mutabakatı, gider | Ekstre yükleme, eşleştirme, gider | `bank-reconciliation`, `expenses` | orta (servis testsiz) | yüksek | T1: verilen sözler → 2 hata |
| Teklif | Hazırlama, onay, dönüştürme, makine, nihai fiyat | `quotes` | iyi | yüksek | T1: yalnız çift dönüştürme denendi, sağlam |
| Stok ve malzeme | Plaka, parça, sayım, transfer | `materials`, `stock`, `warehouses` | iyi | yüksek | bakılmadı |
| Üretim kuyruğu | İşler, tekrar eden işler, saha | `processing`, `field` | orta | yüksek | bakılmadı |
| Mali işler | Fatura taslağı, taksit, KDV, kur | `fiscal`, `einvoice`, `currency` | orta | yüksek | bakılmadı (şüphe 1) |
| Raporlar | Pano, kâr, makine kazancı | `reports` | az | orta | bakılmadı |
| Yetki, işletmeler, lisans | Giriş, dükkân ayrımı, limit | `auth`, `shops`, `licensing`, `platform` | iyi | yüksek | bakılmadı |
| İşletmeler arası, vitrin | Transfer, talep, vitrin | `shop-transfers`, `showcase` | az | orta | bakılmadı |
| Müşteri paneli ve paylaşım | Portal, hesap, teklif bağlantısı | `customer-accounts`, `portal` | az | yüksek | bakılmadı |
| Bildirim, Telegram | Hatırlatma, sabah özeti, bot | `notifications`, `telegram` | orta | orta | bakılmadı |
| Yedek, eşitleme, kurulum | Yedek, çevrimdışı sunucu | `backups`, `sync` | az | yüksek | bakılmadı |

## Yarım iş
Yok.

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

## Şüpheler (kanıtlanmadı)
1. Taksitten alınan tahsilat Cari'den silinince taksit ödenmiş kalıyor olabilir. `installment.payment_id` yalnız son ödemeyi tutar, kısmi ödemeler geri izlenemez (`fiscal/installments.service.ts`). Sıradaki turun ilk işi.
2. Aynı taksite aynı anda iki ödeme: kalan, kilitten önce okunuyor.
3. Eski borç kapatmayı ödemeye çevirirken tarih değişirse saklı `balance_after` yeniden hesaplanmıyor (ekstre etkilenmez).
4. Mutabakat özeti yalnız son 300 hareketi sayıyor (`list` → `take(300)`).
5. Çalışan kasası toplamı farklı para birimlerini düz topluyor olabilir (`SUM(p.amount)`).

## Sorular
1. Düzeltmeden önce silinmiş tahsilatlara bağlı eski banka hareketleri "eşleşti" kalır. Bir kez taranıp açılsın mı? (gerçek veri değişikliği)

## Fikirlerin teknik notları
**1. Havaleden tahsilat:** `BankReconciliationPage.tsx` `TransactionRow` aday yoksa "tahsilatı girip tekrar arayın" diyor. `PaymentsService.create` + `BankReconciliationService.confirm` tek işlemde birleşir; aynı hareketten ikinci tahsilat için hareket satırı kilitlenmeli. Müşteri tahmini `nameOverlap` (12/12 örnek, uydurma adlarla). IBAN hatırlama yeni tablo/sütun ister: `bank_transactions.counterparty_iban` zaten dolu, eşleşmiş geçmişten de türetilebilir.
Elenen adaylar: makinenin saatlik maliyeti (elektrik/işçilik verisi yok), taksit hatırlatma (hatırlatma zaten var).

## Tur geçmişi
- T1 · 27.12.2026 · harita çıkarıldı; cari ve banka · 9 hata düzeltildi, 1 fikir yazıldı.
