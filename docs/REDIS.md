# Redis: önbellek ve istek sınırı

Redis **isteğe bağlıdır**: `REDIS_URL` boşsa süreç içi bellek kullanılır; Redis çökerse API
**çalışmaya devam eder** (okumalar PostgreSQL'e gider). Redis yalnız hız içindir — **gerçeğin
kaynağı hep PostgreSQL**'dir, Redis kaybolsa veri kaybı olmaz.

## Ne önbelleğe alınır

| Ne | Süre | Neden |
|---|---|---|
| Oturum doğrulaması (JWT'deki kullanıcı) | 5 dk | Her istekte 1 sorgu |
| Dükkân erişimi ve izinler | 5 dk | Her istekte 2 sorgu |
| Katalog listeleri (tür, marka, renk, ebat, kalınlık, şablon) | 10 dk | Her form açılışında |
| Dükkân ayarları, depolar | 5 dk | Her ekranda |
| Rapor/Dashboard, stok listesi, maliyet/fiyat | 15-30 sn | Ağır sorgular |
| Rehber, makine türü ağacı, il/ilçe, kayıt seçenekleri | 2-60 dk | Herkese ortak |

Yalnız **`@Cached`** işaretli GET uçları saklanır; yetki kontrolü (guard) önbellekten **önce** çalışır.
Yanıt başlığında `X-Cache: HIT|MISS` görünür.

## Tutarlılık: yeni/güncellenen veri önbellekte de güncellenir

Önbellek elle silinmez; **veritabanına yapılan her yazma** (save, `update()`, `increment()`,
`softDelete()` ve ham SQL — stok düşümü gibi) sorgu katmanında yakalanır ve etkilediği gruplar
**COMMIT'ten sonra** silinir (geri alınan işlemin yazmaları sayılmaz). Böylece:

- Satıştan sonra stok listesi, rapor, müşteri bakiyesi bir sonraki okumada **güncel** gelir;
- Üye çıkarılınca ya da izni değişince erişim **anında** değişir;
- Rehberden çıkan işletme **anında** kaybolur.

Yarış koruması: bir okuma veritabanından veri çekerken yazma olup grup silinirse, o eski sonuç
önbelleğe **yazılmaz** (silme bir "işaret" bırakır; Lua betiğiyle atomik denetlenir). Redis
kapalıyken yapılan değişiklikler hatırlanır; bağlantı gelince bütün önbellek temizlenir.
Uygulama dışından (elle `psql`) yapılan değişiklikleri yalnızca süre (TTL) sınırlar; gerekirse
**Platform › Kayıt ve sistem › Önbelleği temizle**.

Yapı: her (dükkân, grup) çifti Redis'te tek bir **hash**'tir; okuma tek gidiş-dönüş, grubu silmek
tek komut (anahtar taraması yok). Hangi tablo hangi grubu siler: `common/cache/cache.groups.ts`.
Yeni bir uç noktayı önbelleğe almak için `@Cached({ group, ttl })` ekleyin — uç nokta yalnız o
grubun kapsadığı tablolardan okumalıdır (`shop` grubu dükkânın her tablosunu kapsar).

## İstek sınırı

İstekler Redis sayaçlarıyla sınırlanır (birden çok API kopyası aynı sayacı paylaşır); aşılınca `429` +
`Retry-After`:

* **Her uç (genel sınır):** oturumlu kullanıcı başına dakikada 1200, oturumsuz istemci adresi başına 600
  istek (`RATE_LIMIT_USER_PER_MINUTE`, `RATE_LIMIT_IP_PER_MINUTE`; 0 = kapalı). Merkez–yerel sunucu
  eşitlemesi (`/sync`, kendi anahtarıyla) ve merkezin iç yeniden oynatması bu sınırın dışındadır.
* **Giriş:** yalnız **başarısız** denemeler sayılır (15 dakikada): bir hesaba tek adresten 10, tek adresten
  bütün hesaplara 100, bir hesaba bütün adreslerden 200. Doğru parolayla giren sayılmaz; başkası hatalı
  deneyerek bir kullanıcıyı kendi adresinden kilitleyemez. Adres başına ayrıca 300 istek (her sonuç).
* **Kayıt, müşteri portalı, işletmeler arası teklif:** uç noktada `@RateLimit(...)` ile.
* **Müşteri ağı telefon sorgusu:** kullanıcı başına dakikada 40, **işletme başına günde 500** (bütün
  çalışanlar birlikte): başka işletmelerin müşteri bilgisi numara numara taranıp toplanamaz.

API'nin önünde ters vekil varsa **`TRUST_PROXY_HOPS`**'u ayarlayın (yalnız API açık: 0; nginx→API: 1;
HAProxy→nginx→API: 2), yoksa tüm istemciler tek IP görünür. `X-Forwarded-For`'a yalnız
**`TRUST_PROXY_FROM`**'daki vekil adreslerinden (öntanımlı `loopback,172.16.0.0/12`) gelen isteklerde
inanılır; API portuna doğrudan bağlanan biri sahte başlıkla sınırı aşamaz.

## Kurulum

`docker-compose.prod.yml` bir **`redis`** servisi içerir: parolalı, **dışarıya port açılmaz**
(yalnız API konteyneri erişir), kalıcı değil (`--save "" --appendonly no`), bellek `REDIS_MAXMEMORY`
(varsayılan 256mb) ve dolunca en az kullanılan girdiler atılır (`allkeys-lru`). `install.sh` /
`install.ps1` parolayı kök `.env`'e (`REDIS_PASSWORD`) rastgele yazar ve korur. Elle kurulumda:

```bash
REDIS_URL=redis://:parola@127.0.0.1:6379/0
```

İzleme: `GET /health` (`cache`, `redis: up|down|n/a`) ve **Platform › Kayıt ve sistem › Önbellek**
(isabet oranı, otomatik silme sayısı, hata, Redis belleği). Kapatmak için `CACHE_ENABLED=false`.

## Ölçüm

Küçük veriyle yerel ölçüm (300 istek, ortalama): kategori listesi 5,0 → 2,7 ms, stok listesi
7,9 → 2,5 ms, dashboard 5,0 → 2,4 ms. Fark veri büyüdükçe artar: önbellekli yanıt süresi veri
miktarından bağımsızdır, sorgu süresi değildir.
