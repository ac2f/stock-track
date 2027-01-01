# Veritabanı Şeması (Database Schema)

PostgreSQL + TypeORM. Tüm tablolar `BaseEntity`'den türer:
`id (uuid)`, `created_at`, `updated_at`, `deleted_at (soft-delete)`.

## Varlık-İlişki (ER) Diyagramı

```
                    ┌──────────────┐
                    │     User     │  (Personel — OWNER / EMPLOYEE)
                    └──────┬───────┘
            purchasedBy │  │ receivedBy (nakit tahsilat)
        ┌───────────────┘  └───────────────┐
        │                                  │
┌───────▼────────┐                 ┌───────▼────────┐
│ PurchaseOrder  │                 │    Payment     │
└───┬────────┬───┘                 └───┬────────┬───┘
   │        │                         │        │ bankAccountId (havale)
 supplierId vehicleId          customerId    ┌──▼──────────────┐
   │        │                         │      │  BankAccount    │
┌──▼─────┐ ┌▼────────┐         ┌──────▼─────┐└─────────────────┘
│Supplier│ │ Vehicle │         │  Customer  │
└──┬─────┘ └─────────┘         └──────┬─────┘
  │                                  │ 1
  │ supplierId                       │ *
┌──▼────────────────────┐    ┌────────▼───────────────┐
│ SupplierMaterialPrice │    │ CustomerLedgerEntry    │ (DEBIT / CREDIT defteri)
│ (piyasa fiyat takibi) │    └────────────────────────┘
└──┬────────────────────┘
  │ plateId
  │                ┌──────────────────┐         ┌──────────────────┐
┌──▼───────────────▼─┐  templateId    │ Material │                 │
│   MaterialPlate     │───────────────►│ Template │ (şablon/profil) │
│ (plaka / stok SKU)  │                └──────────┘                 │
└──┬──────────────────┘                                            │
  │ plateId                                                        │
┌──▼──────────────┐   processedBy   ┌──────────┐    ratePresetId  │
│  ProcessingJob  │────────────────►│   User   │   ┌──────────────▼─┐
│ (işleme + m²    │                 └──────────┘   │ ProcessingRate │
│  maliyet)       │─────────────────────────────► │ (m² birim fiyat│
└─────────────────┘   customerId → Customer        │  şablonu)      │
                                                   └────────────────┘
                  PurchaseOrder 1───* PurchaseOrderItem *───1 MaterialPlate
```

---

## Tablolar

### 1. `users` — Personel
| Alan          | Tip                | Açıklama                                  |
| ------------- | ------------------ | ----------------------------------------- |
| id            | uuid (PK)          |                                           |
| full_name     | varchar            | Ad soyad                                  |
| email         | varchar (unique)   | Giriş için                                |
| phone         | varchar (nullable) |                                           |
| password_hash | varchar            | bcrypt                                    |
| role          | enum `UserRole`    | `owner` \| `employee`                     |
| is_active     | boolean            | Pasif personel giriş yapamaz              |
| telegram_user_id | varchar(32) (unique, nullable) | Telegram kimliği: botta yalnız üye olduğu dükkânlar, kendi izinleriyle |

### 2. `suppliers` — Tedarikçi
| Alan | Tip | Açıklama |
|------|-----|----------|
| id | uuid (PK) | |
| name | varchar | Firma adı |
| contact_name | varchar (nullable) | Yetkili |
| phone / email / address | varchar | İletişim |
| tax_number | varchar (nullable) | Vergi no |
| is_active | boolean | |

### 3. `vehicles` — Araç (satın almada kullanılan)
| Alan | Tip | Açıklama |
|------|-----|----------|
| id | uuid (PK) | |
| plate_number | varchar (unique) | Plaka |
| name | varchar | "Beyaz Panelvan" vb. |
| type | varchar (nullable) | Kamyonet/Panelvan... |
| is_active | boolean | |

### 4. `bank_accounts` — Banka Hesabı (havale/EFT için)
| Alan | Tip | Açıklama |
|------|-----|----------|
| id | uuid (PK) | |
| bank_name | varchar | Banka |
| account_name | varchar | Hesap sahibi |
| iban | varchar (unique) | IBAN |
| account_number | varchar (nullable) | |
| branch | varchar (nullable) | Şube |
| currency | varchar(3) | TRY/USD/EUR |
| is_active | boolean | |

### 4b. `material_categories` — Malzeme Türleri
> İşletme Sahibi'nin dilediği gibi ekleyip/düzenleyip/silebildiği dinamik tür
> tanımları (eski sabit kodlanmış `MaterialCategory` enum'unun yerini alır).
> Warehouse/Machine ile aynı basit desen.

| Alan | Tip | Açıklama |
|------|-----|----------|
| id | uuid (PK) | |
| name | varchar | "Alüminyum" |
| code | varchar (unique) | "aluminum" — slug |
| default_measurement_type | enum `MeasurementType` | area/length/piece/weight — yeni şablonlara varsayılan |
| is_active | boolean | |

### 4c. Kategori Bazlı Kataloglar — `material_brands` / `material_colors` / `material_sizes` / `material_thicknesses`
> Marka/renk/ebat/kalınlık serbest metin değil, her kategoriye özel kataloglardır
> (kompozit kategorisinde pleksi markası seçilemez). Şablon/plaka silme-koruması
> ile aynı desen: kullanan şablon veya plaka varsa silme `409` döner.

**`material_brands`**

| Alan | Tip | Açıklama |
|------|-----|----------|
| id | uuid (PK) | |
| name | varchar | "Alupanel" |
| category_id | uuid (FK → material_categories) | |
| is_active | boolean | |

**`material_colors`**

| Alan | Tip | Açıklama |
|------|-----|----------|
| id | uuid (PK) | |
| name | varchar | "Beyaz" |
| code | varchar (nullable) | RAL / üretici kodu — seçilince renk adıyla birlikte gelir |
| category_id | uuid (FK → material_categories) | |
| brand_id | uuid (nullable) | Kod hangi markanınsa; boşsa bütün markalarda seçilebilir |
| is_active | boolean | |

Aynı adda birden çok kod olabilir: kimlik **kategori + marka + ad + kod**
(Beyaz 1001, Beyaz 2002, Plexiglas'ın Beyaz WH02'si ayrı kayıtlardır).
Markaya bağlı renk başka markanın şablonunda seçilemez. Marka silinince
renkleri genel renk olur.

**`material_sizes`**

| Alan | Tip | Açıklama |
|------|-----|----------|
| id | uuid (PK) | |
| width_mm | numeric | |
| height_mm | numeric | |
| category_id | uuid (FK → material_categories) | |
| is_active | boolean | |

**`material_thicknesses`**

| Alan | Tip | Açıklama |
|------|-----|----------|
| id | uuid (PK) | |
| value_mm | numeric | |
| category_id | uuid (FK → material_categories) | |
| is_active | boolean | |

### 5. `material_templates` — Malzeme Şablonu / Profil
> Aynı özellikleri tekrar tekrar yazmayı önler. Bir kez tanımlanır, plakalar
> bu şablondan üretilir. Marka/renk/ebat/kalınlık varsayılanları artık FK ile
> kategoriye özel kataloglara bağlanır (eager ilişki — API yanıtında kayıt
> nesnesiyle birlikte döner).

| Alan | Tip | Açıklama |
|------|-----|----------|
| id | uuid (PK) | |
| name | varchar | **Elle yazılmaz**: özelliklerden üretilir (`deriveTemplateName`: tür + marka + renk kodu + kalınlık + ebat + alt tür, ör. "Pleksi Akpolimer Beyaz K-1 2,8 mm 1220×2440 Dökme"). Arama/sıralama için saklanır; tür ya da adına giren katalog kaydı değişince yeniden yazılır |
| category_id | uuid (FK → material_categories) | Malzeme türü |
| default_brand_id | uuid (FK → material_brands, nullable) | Şablonun kategorisiyle eşleşmeli |
| default_color_id | uuid (FK → material_colors, nullable) | Şablonun kategorisiyle eşleşmeli |
| default_size_id | uuid (FK → material_sizes, nullable) | Şablonun kategorisiyle eşleşmeli |
| default_thickness_id | uuid (FK → material_thicknesses, nullable) | Şablonun kategorisiyle eşleşmeli |
| default_variant | varchar (nullable) | Kategori içi alt tür (örn. Pleksi'de "Dökme"/"Çekme") |
| default_attributes | jsonb | Türü genişleten serbest nitelikler |
| description | text (nullable) | |
| is_active | boolean | |

Aynı kategori + marka + renk + ebat + kalınlık + alt tür ile ikinci şablon
açılmaz (servis katmanında denetlenir; özelliksiz şablonda ad ayırt eder).

### 5b. `price_rules` / `price_rule_entries` — Fiyat Çatıları
> Bir grup malzemenin ortak referans fiyatı. Kapsam kategoriyle başlar, diğer
> alanlar boşsa "hepsi" demektir. Bir kaleme birden çok çatı uyarsa en özel
> olan geçerlidir. Aynı kapsamda ikinci çatı açılamaz.

`price_rules`

| Alan | Tip | Açıklama |
|------|-----|----------|
| id | uuid (PK) | |
| category_id | uuid (FK → material_categories) | Zorunlu |
| brand_id / thickness_id / color_id / size_id | uuid (FK, nullable) | Kategorinin kataloğundan; boş = hepsi. Ebat standart tabakadır |
| variant | varchar (nullable) | Alt tür (Dökme / Çekme), büyük/küçük harf fark etmez |
| unit | enum `per_plate` / `per_m2` / `per_meter` / `per_kg` | Çatıdaki bütün fiyatların birimi |
| markup_percent | numeric(6,2) (nullable) | Çatıya özel kâr; boşsa genel oran |
| reference_entry_id | uuid (nullable) | Referans seçilen fiyat; boşsa en ucuzu |
| note | text (nullable) | |
| is_active | boolean | Pasif çatı uygulanmaz |

`price_rule_entries`

| Alan | Tip | Açıklama |
|------|-----|----------|
| id | uuid (PK) | |
| rule_id | uuid (FK → price_rules, cascade) | |
| supplier_id | uuid (FK → suppliers, nullable) | Boşsa işletmenin kendi liste fiyatı; çatı başına malzemeci başına tek satır |
| price | numeric(14,2) | Çatının biriminde |
| currency | varchar(3) | TRY ya da döviz; hesapta son kurla baz para birimine çevrilir |
| price_updated_at | timestamptz | |
| note | varchar (nullable) | |

Katalog birleştirme (marka/renk/ebat/kalınlık/tür kopyaları) çatıların
referanslarını da korunan kayda taşır.

### 6. `material_plates` — Plaka (Stok SKU)
> `brand/color/color_code/width_mm/height_mm/thickness_mm` skaler kolonları
> hesaplama kodu (alan/m², işleme, teklif) tarafından doğrudan okunduğu için
> değişmeden kalır; oluşturma sırasında seçilen katalog kaydının değerleri bu
> kolonlara yazılır. `*_id` kolonları yalnızca form ön-doldurma ve kategori
> doğrulaması için eklenmiştir.

| Alan | Tip | Açıklama |
|------|-----|----------|
| id | uuid (PK) | |
| template_id | uuid (FK → material_templates) | Profilden türer |
| name | varchar (nullable) | **Kullanılmaz** (eski elle yazılmış ad; açılışta silinir, yazılmaz, okunmaz). Görünen ad her zaman kalemin alanlarından türetilir; basit katalog kipinde yalnız türün adıdır |
| sku | varchar (unique, nullable) | Barkod/stok kodu: `TÜR-000123` (işletme sayacından); elle de girilebilir |
| brand | varchar (nullable) | Seçilen `material_brands` kaydının adı |
| brand_id | uuid (FK → material_brands, nullable) | |
| color | varchar (nullable) | Seçilen `material_colors` kaydının adı |
| color_code | varchar (nullable) | Seçilen `material_colors` kaydının kodu |
| color_id | uuid (FK → material_colors, nullable) | |
| variant | varchar (nullable) | Şablondan miras, override edilebilir alt tür |
| width_mm | numeric | Bu parçanın **kalan (kesilmiş) eni**; verilmezse standart tabaka ebadından |
| height_mm | numeric | Bu parçanın **kalan (kesilmiş) boyu**; standart tabaka ebadını aşamaz |
| size_id | uuid (FK → material_sizes, nullable) | Standart tabaka ebadı (şablondan miras) |
| thickness_mm | numeric | Seçilen `material_thicknesses` kaydından |
| thickness_id | uuid (FK → material_thicknesses, nullable) | |
| attributes | jsonb | Özel nitelikler (doku, yüzey, baskı vb.) |
| quantity_in_stock | numeric | Mevcut adet (işletme stoğu toplamı) |
| reorder_level | numeric (nullable) | Kritik stok |
| added_at | date (nullable) | Edinme/stoğa giriş tarihi (elle ayarlanabilir, varsayılan bugün) |
| processed_at | date (nullable) | İşlenme (kesim/üretim) tarihi — proje dosyasını bulmaya yarar |
| is_active | boolean | |

> **Hesaplanan alan:** `area_m2 = (width_mm/1000) × (height_mm/1000)` —
> kalıcı tutulmaz, `area.util.ts` ile türetilir.

### 7. `supplier_material_prices` — Piyasa Fiyat Takibi
> Aynı plakanın farklı malzemecilerde kaça satıldığı + son güncelleme zamanı.
> Fiyat karşılaştırması bu tablodan yapılır.

| Alan | Tip | Açıklama |
|------|-----|----------|
| id | uuid (PK) | |
| plate_id | uuid (FK → material_plates) | |
| supplier_id | uuid (FK → suppliers) | |
| price | numeric(14,2) | Birim fiyat |
| currency | varchar(3) | TRY/USD/EUR |
| unit | enum `PriceUnit` | per_plate \| per_m2 \| per_kg |
| price_updated_at | timestamptz | **Fiyatın en son güncellendiği an** |
| note | varchar (nullable) | |
| _UNIQUE_ | (plate_id, supplier_id, unit) | Tedarikçi başına tek güncel fiyat |

### 8. `purchase_orders` — Satın Alma
| Alan | Tip | Açıklama |
|------|-----|----------|
| id | uuid (PK) | |
| supplier_id | uuid (FK → suppliers) | Tedarikçi |
| purchased_by_id | uuid (FK → users) | **Satın almayı yapan personel** |
| vehicle_id | uuid (FK → vehicles, nullable) | **Kullanılan araç** |
| purchase_date | timestamptz | |
| total_amount | numeric(14,2) | Kalemlerden hesaplanır |
| currency | varchar(3) | |
| on_credit | boolean (false) | Tutar tedarikçinin hesabına borç yazıldı. Eski ve işletmeler arası alışlar `false` |
| note | text (nullable) | |

**`supplier_payments`** (tedarikçiye ödeme; `ShopScopedEntity`): `supplier_id` (FK → suppliers), `kind` (`payment` varsayılan\|`opening`), `amount` numeric(14,2), `currency`,
`paid_on` (date), `note`, `created_by_id`. Borç saklanmaz: `on_credit` alımların (`total_amount - withholding_total`) toplamı eksi
ödemeler, artı açılış borcu, para birimi başına (`suppliers/supplier-balance.ts`). Ödeme gider değildir, kâra girmez.

### 9. `purchase_order_items` — Satın Alma Kalemi
| Alan | Tip | Açıklama |
|------|-----|----------|
| id | uuid (PK) | |
| purchase_order_id | uuid (FK) | |
| plate_id | uuid (FK → material_plates) | Stoğa girecek plaka |
| quantity | numeric | Adet |
| unit_price | numeric(14,2) | Birim alış fiyatı |
| line_total | numeric(14,2) | quantity × unit_price |

### 10. `processing_rates` — Metrekare Birim Fiyat Şablonu
> İşleme maliyetinin m² birim fiyatı. Sabit/ön ayarlı tutulur, işlem anında
> dinamik olarak ezilebilir.

| Alan | Tip | Açıklama |
|------|-----|----------|
| id | uuid (PK) | |
| name | varchar | "Standart Kesim", "UV Baskı" |
| rate_per_m2 | numeric(14,2) | Varsayılan m² fiyatı |
| currency | varchar(3) | |
| is_default | boolean | Yeni işlemde ön seçili |
| is_active | boolean | |

### 11. `processing_jobs` — İşleme Kaydı
| Alan | Tip | Açıklama |
|------|-----|----------|
| id | uuid (PK) | |
| plate_id | uuid (FK → material_plates) | İşlenen plaka |
| customer_id | uuid (FK → customers, nullable) | Faturalanacak müşteri |
| processed_by_id | uuid (FK → users) | İşlemi yapan |
| rate_preset_id | uuid (FK → processing_rates, nullable) | Kullanılan şablon |
| processed_at | timestamptz | **İşlenme zaman damgası** |
| quantity | numeric | İşlenen adet |
| width_mm / height_mm | numeric | İşlenen ebat (plakadan kopyalanır, override edilebilir) |
| area_m2 | numeric(14,4) | (w/1000)×(h/1000)×quantity |
| rate_per_m2 | numeric(14,2) | **Etkin** m² fiyatı (şablon veya dinamik) |
| labor_cost | numeric(14,2) | area_m2 × rate_per_m2 |
| extra_cost | numeric(14,2) | Ek maliyet (nakliye vb.) |
| total_cost | numeric(14,2) | labor_cost + extra_cost |
| is_billed | boolean | Cariye borç olarak yansıdı mı |
| note | text (nullable) | |

### 12. `customers` — Müşteri (Cari)
| Alan | Tip | Açıklama |
|------|-----|----------|
| id | uuid (PK) | |
| name | varchar | Ad / unvan |
| company_name | varchar (nullable) | |
| phone / email / address | varchar | |
| tax_number | varchar (nullable) | |
| opening_balance | numeric(14,2) | Açılış borcu |
| current_balance | numeric(14,2) | **Anlık borç (cache)** — ledger ile tutarlı |
| other_balances | jsonb | TRY dışındaki birimlerin bakiyesi `{"USD": 404.76}`; sıfırlanan birim silinir |
| is_active | boolean | |

### 13. `customer_ledger_entries` — Cari Defteri (Hareketler)
> Borcun nasıl biriktiğinin tam geçmişi. Her hareket bir bakiye anlık görüntüsü
> (`balance_after`) taşır → geçmişe dönük izlenebilirlik.

| Alan | Tip | Açıklama |
|------|-----|----------|
| id | uuid (PK) | |
| customer_id | uuid (FK → customers) | |
| entry_type | enum `LedgerEntryType` | `debit` (borç) \| `credit` (alacak/ödeme) |
| source_type | enum `LedgerSourceType` | opening, processing, payment, manual_adjustment |
| source_id | uuid (nullable) | İlgili kaydın id'si (ör. payment.id) |
| amount | numeric(14,2) | Hareket tutarı |
| balance_after | numeric(14,2) | **Hareket sonrası kalan borç** |
| description | varchar (nullable) | |
| occurred_at | timestamptz | |

### 14. `payments` — Ödeme
| Alan | Tip | Açıklama |
|------|-----|----------|
| id | uuid (PK) | |
| customer_id | uuid (FK → customers) | |
| amount | numeric(14,2) | **Ödeme miktarı** |
| payment_date | timestamptz | **Ödeme tarihi** |
| method | enum `PaymentMethod` | `cash` \| `bank_transfer` |
| received_by_id | uuid (FK → users, nullable) | **Nakitse: parayı teslim alan çalışan (zorunlu)** |
| bank_account_id | uuid (FK → bank_accounts, nullable) | **Havalede: hedef banka hesabı (zorunlu)** |
| reference_no | varchar (nullable) | Dekont / işlem no |
| balance_after | numeric(14,2) | **Ödeme sonrası kalan borç** |
| note | varchar (nullable) | |

> **İş kuralı (uygulama katmanında zorunlu):**
> - `method = cash`  → `received_by_id` **zorunlu**, `bank_account_id` boş.
> - `method = bank_transfer` → `bank_account_id` **zorunlu**, `received_by_id` boş.

---

## Cari Bakiye Mantığı

```
(her para birimi için ayrı; TRY `current_balance`, diğerleri `other_balances`)

bakiye[birim]   = opening_balance (TRY)
                + Σ(ProcessingJob.base_total_cost for billed jobs)   // DEBIT
                + Σ(Sale.base_sale_total          for buyer)          // DEBIT
                - Σ(Sale.base_owner_amount        for material owner) // CREDIT
                - Σ(Payment.base_amount where direction=incoming)     // CREDIT
                + Σ(Payment.base_amount where direction=outgoing)     // DEBIT
```

- Her hareket **kendi para biriminde** tutulur (`customer_ledger_entries.currency`, `balance_after` o birimin yürüyen
  bakiyesidir). `base_*` sütunları işlem günündeki TRY karşılığıdır, raporlar bunları okur. Ana para birimi yalnız tercihtir
  (`app_settings`); değişince hiçbir kayıt çevrilmez.
- Bir ödeme birden çok birimdeki borcu kapatabilir: `payments.allocations` jsonb
  `[{currency, paid, amount, rate}]` (`paid` ödemenin, `amount` borcun biriminde); her pay ayrı ekstre satırıdır.
- Pozitif bakiye = müşteri **borçlu**; negatif bakiye = işletme **borçlu** (malzeme sahibi alacaklı).
- `customers.current_balance` her harekette transaction içinde güncellenir;
  `CustomerLedgerEntry.balance_after` ile çapraz doğrulanabilir.

---

## v2 Genişletme (çoklu depo/döviz · genel malzeme · satış/konsinye · bildirim)

### Değişen tablolar
- **`material_templates`** → `measurement_type` (area/length/piece/weight) eklendi.
- **`material_plates`** → `measurement_type`, `unit_of_measure`; `width/height/thickness` **nullable**
  (rulo/şerit malzeme; yükseklik/malzeme `attributes` jsonb'da). `quantity_in_stock` artık işletme
  stoğunun **toplam cache**'idir.
- **`processing_rates`** → `unit` (area/length/piece) + `rate_per_unit` (eski `rate_per_m2`).
- **`processing_jobs`** → `billing_unit`, `quantity_value`, `rate_per_unit`, `length_m`,
  `currency/exchange_rate/base_total_cost`, `warehouse_id`.
- **`purchase_orders`** → `warehouse_id` (hedef depo).
- **`payments`** → `direction` (incoming/outgoing), `currency/exchange_rate/base_amount`.
- **`customers`** → `telegram_chat_id`.

### Yeni tablolar
| Tablo | Amaç / Önemli alanlar |
|-------|------------------------|
| `warehouses` | Depo/lokasyon: `name`, `code` (unique), `is_active`. |
| `stock_levels` | Depo + sahip bazlı stok: `plate_id`, `warehouse_id`, `owner_customer_id?` (NULL=işletme malı, dolu=konsinye), `quantity`. UNIQUE(plate, warehouse, owner). Tabakada (AREA) kayıt tükenince seviyeler **soft-delete** edilir; iptalde `restore` ile geri gelir. |
| `shop_exchange_rates` | İşletmenin kendi kuru: `currency`, `rate` (1 birim = kaç TRY; boş = otomatiğe dönüldü), `as_of`. Satır silinmez, yenisi eklenir; geçmiş işlem kendi gününün kurunu kullanır. |
| `exchange_rates` | Döviz kuru: `base_currency`, `quote_currency`, `rate` (1 quote = rate × base), `as_of`, `source`. |
| `sales` | Satış: `buyer_customer_id`, `owner_customer_id?`, `sold_by_id`, `warehouse_id?`, `sale_total`, `owner_amount`, `business_margin`, `base_sale_total`, `base_owner_amount`, `currency`. |
| `sale_items` | Satış kalemi: `plate_id`, `quantity`, `unit_price`, `line_total`, `stock_source` (business/consignment_tracked/third_party_untracked), `owner_settlement` (manual_amount/commission_percent), `commission_percent?`, `owner_amount`. |
| `notifications` | Bildirim defteri: `type`, `channel` (log/telegram), `status`, `recipient?`, `subject?`, `body`, `error?`, `sent_at?`, `related_type/related_id`. |

### Satış cari mantığı
- Alıcı **DEBIT** `base_sale_total` (borçlanır).
- Üçüncü kişi sahibi **CREDIT** `base_owner_amount` (işletme sahibe borçlanır).
- İşletme kârı = `base_sale_total − base_owner_amount`.
- Sahibe ödeme: `payments.direction = outgoing` → sahibin alacağı **DEBIT** ile kapanır.

---

## v3 Genişletme (teklif/kuyruk · belge · portal · WhatsApp)

| Tablo / Kolon | Açıklama |
| ------------- | -------- |
| `quotes` | Teklif (proforma): `quote_no` (TKF-YYYY-NNNN, unique), `buyer_customer_id`, `owner_customer_id?`, `warehouse_id?`, `status` (draft/sent/accepted/rejected/expired/converted), `valid_until?`, `quote_date?` (geriye dönük teklif tarihi; boşsa `created_at`), `promised_date?` (söz verilen teslim günü; işlere geçer, yalnız işletme görür), `skip_folders` (true → runner bugüne klasör açmaz), `currency`+`exchange_rate`, `subtotal`/`total`/`base_total`, `converted_sale_id?`, `converted_at?`, `note?`; dükkân runner'ının bildirdiği klasör (`folders_created_at?`, `folders_path?` (artık yazılmaz), `folders_host?`, `folders_note?`) ve arayüzden yeniden istek (`folders_requested_at?`). Cari/stok hareketi YOK. |
| `corel_runners` | Dükkân bilgisayarındaki runner'ın son durumu, bilgisayar başına bir satır (`shop_id`+`host` tekil): `version?`, `started_at?`, `last_seen_at`, `poll_seconds`, `day_root?`, `day_root_source?`, `last_error?` (en çok 160 karakter), `last_error_at?`, `last_job_quote_no?`, `last_job_at?`, `last_folder?` (artık yazılmaz), `offline_notified_at?` (Telegram'a "bağlantısı koptu" denildi; nabız gelince temizlenir), `alert_notified_at?` (son sorun bildirimi; 10 dk'da en çok bir). |
| `corel_cut_reports` | iyiCAM'den (iyi ext pack) gelen kesim raporu, **yalnız bilgi**: `quote_id`, `host`, `project?`, `folder?`, `minutes?`, `toolpaths?`, `area_m2?`, `sheets` (jsonb: tabaka başına `plateId?`, `quoteItemId?`, tabaka/kullanılan/kalan ölçüsü), `files` (jsonb), `note?`. `folder` ve `files` artık yazılmaz: dosya listesi runner ekranında kalır. Teklifte `cut_report_at/host/summary`, işleme kaydında `suggested_offcut_width_mm/height_mm/at` (Tamamla'daki fire alanlarını önceden doldurur; fiyat ve stok değişmez). |
| `quote_items` | Teklif kalemi: `quote_id` (CASCADE), `line_kind` (sale/processing), `plate_id`, `description?`, `quantity`, `unit_price`, `line_total`; işleme alanları (`billing_unit?`, `width_mm?`, `height_mm?`, `length_meters?`); dönüşüm anındaki tabaka ölçüsü (`sheet_width_mm?`, `sheet_height_mm?` — dönüşüm plakanın kalan boyunu düşürdüğü için, dükkân runner'ı klasör adına tam ölçüyü bununla yazar); dönüşüm anındaki malzeme sahibi (`material_owner_kind?` business/customer, `material_owner_id?` — klasör belirtecine yazılır); satış alanları (`stock_source?`, `owner_settlement?`, `commission_percent?`, `owner_amount?`). |
| `machines` | Üretim makinesi: `name`, `code` (unique), `default_measurement_type`, `is_active`. |
| `processing_jobs` (+kolonlar) | `status` (pending/in_progress/completed/cancelled), `machine_id?`, `bill_on_completion`, `completed_at?`, `stock_consumed`. Ertelemeli işte stok+borç COMPLETED'da uygulanır (idempotent); CANCELLED iade eder. |
| `customers` (+kolon) | `portal_token?` (unique, NULL=erişim yok) — müşteri self-servis portalı için tahmin edilemez salt-okunur token. |

### Teklif → gerçek dönüşümü
- ACCEPTED teklif tek transaction'da çözülür: SALE kalemleri **tek** Satış kaydına (mevcut `SalesService`), PROCESSING kalemleri üretim kuyruğuna **PENDING** iş olarak (mevcut `ProcessingService`, `bill_on_completion=true`).
- Muhasebe/stok mantığı tekrar yazılmaz; teklif `converted` olarak kilitlenir.

### Belge & portal & WhatsApp
- **Belgeler** (PDF/Excel) yeni tablo gerektirmez; mevcut kayıtlardan üretilir (`documents` modülü, `pdfkit` + `exceljs`).
- **Portal** uçları `customers.portal_token` ile eşleşir; `@Public()` salt-okunur.
- **WhatsApp** kanalı (`notifications.channel = 'whatsapp'`) Meta Cloud API ile; alıcı = `customers.phone`. Config-gated.

## v4 Genişletme (çok dükkân · izinler · tekrar güvenli istekler)

| Tablo / Kolon | Açıklama |
| ------------- | -------- |
| `shops` | Dükkân: `name`, `is_active`. Silinmez; kapatılır. |
| `shop_members` | Üyelik: `shop_id`, `user_id` (ikisi birlikte unique), `is_admin`, `permissions` (jsonb: alan başına `{ read, write }`). Silme fizikseldir. Sistem sahibinin (`users.role = owner`) üyeliği gerekmez. |
| `system_settings` | Bütün sisteme ait tek satır: `telegram_bot_token`, `backup_telegram_chat_id`, `telegram_allowed_user_ids`. |
| `app_settings` (+kolon) | Dükkânın klasör oluşturucusu: `folders_enabled`, `folder_code` (belirteçteki işletme kodu; boş = dükkân adından), `material_sale_folders`, `folder_day_root`. Telegram konu hedefleri: `telegram_routes` (jsonb `{ konu: { chatId? , off? } }`). |
| `idempotency_keys` | İşlenmiş yazma istekleri: `key` (PK), `user_id`, `shop_id`, `method`, `path`, `state` (processing/done), `status_code`, `body` (json — yanıt aynen döner), `created_at`. `IDEMPOTENCY_TTL_DAYS` gün sonra silinir. |
| **her iş tablosu** (+kolon) | `shop_id` (uuid, indeksli): müşteri, ödeme, cari defter, stok, plaka, katalog, teklif, satış, iş, satın alma, gider, banka, bildirim, ayarlar (`app_settings` artık dükkân başına bir satır) ... Dükkândan bağımsız olanlar: `users`, `exchange_rates`, `shops`, `shop_members`, `system_settings`, `idempotency_keys`. |

### Tekillik dükkân başına
Eskiden tüm tabloda tekil olan alanlar artık `(shop_id, alan)` olarak tekildir:
`quotes.quote_no` (her dükkânın numarası TKF-YYYY-0001'den başlar),
`material_plates.sku`, `material_categories.code`, `machines.code`,
`warehouses.code`, `expense_categories.name`, `bank_accounts.iban`,
`vehicles.plate_number`. `customers.portal_token` tüm sistemde tekil kalır
(portal jetonu dükkânı belirler).

### Dükkân ayrımı nasıl sağlanır
- `shop_id` elle yazılmaz: kayıt eklenirken o anki dükkân bağlamından yazılır.
- Dükkâna bağlı tabloların her okuma/güncelleme/silme sorgusuna
  `shop_id = <dükkân>` koşulu TypeORM katmanında kendiliğinden eklenir
  (`common/shop/shop-scope.typeorm.ts`). Bağlam yoksa sorgu hata verir.
- Kayıt başka dükkânın kaydına bağlanamaz (ör. X dükkânının teklifine Y
  dükkânının müşterisi): ekleme/güncellemede dış anahtarların dükkânı
  denetlenir.
- Ham SQL bu süzgeçten geçmez; ham sorgularda koşul elle yazılır.

### Geçiş (ilk açılış)
`shop_id` sütunu boş geçilebilir eklenir (dolu tablolara eklenebilsin diye);
açılışta boş kalan her kayıt ilk dükkâna atanır, mevcut çalışanlar oraya
eklenir, Telegram bot/yedek ayarları `system_settings`'e taşınır
(`modules/shops/shop-migration.ts`, her açılışta çalışır, tekrarı zararsız).

## v5 Genişletme (dükkânlar arası satış)

| Tablo / Kolon | Açıklama |
| ------------- | -------- |
| `shop_transfers` | Dükkânlar arası satış belgesi (dükkâna süzülmez; iki dükkâna aittir): `transfer_no` (unique, `DA-YYYY-NNNN`, bütün sistemde tek sıra), `from_shop_id`, `to_shop_id`, `transfer_date`, `status` (completed/cancelled), `currency`, `total_amount`, `note`, `sale_id` (satan dükkândaki satış), `buyer_customer_id`, `purchase_order_id` (alan dükkândaki alış), `supplier_id`, `created_by_id`, `cancelled_at`, `cancelled_by_id`. |
| `shop_transfer_items` | Belge kalemi: `transfer_id` (CASCADE), `line_no`, `source_plate_id` (satan dükkândaki kalem), `target_plate_id` (alan dükkânda açılan kalem — sonraki satışlar bununla izlenir), `plate_name`, `category_name`, `measurement_type`, `quantity`, `width_mm`, `height_mm`, `unit_price` (tabakada m² başına), `line_total`. Tabakada her parça ayrı satırdır. |
| `customers.linked_shop_id` (+kolon) | Cari başka bir dükkânı temsil eder (satan dükkânda alıcı). |
| `suppliers.linked_shop_id` (+kolon) | Tedarikçi başka bir dükkânı temsil eder (alan dükkânda satıcı). |
| `purchase_order_items.width_mm`, `height_mm` (+kolon) | Alınan parçanın ölçüsü (ops.). Verilirse alış maliyeti (m²) bu ölçüden hesaplanır. |

Belge numarası, eşzamanlı iki satışta çakışmasın diye transaction boyunca
`pg_advisory_xact_lock` ile alınır. Satış, alış, yeni stok kalemleri ve belge
tek transaction'da yazılır; biri başarısız olursa hiçbiri kalmaz.

## v7 Genişletme (işletmeler arası onay, yetkiler, stok paylaşımı)

| Tablo / Kolon | Açıklama |
| ------------- | -------- |
| `shop_transfers.status` | Değerler `pending` (onay bekliyor), `completed`, `rejected`, `cancelled`. Eski kayıtlar `completed`/`cancelled` kalır (enum'a ekleme yapılır, veri silinmez). |
| `shop_transfers.initiator_shop_id`, `warehouse_id`, `decided_by_id`, `decided_at`, `decision_note`, `auto_approved` (+kolon) | Belgeyi başlatan işletme (onaylayan karşı taraftır), satıcı çıkış deposu, karar veren/zamanı/notu, otomatik onayla tamamlandı mı. |
| `shop_transfers.cancel_requested_by_shop_id`, `cancel_requested_by_id`, `cancel_requested_at`, `cancel_note` (+kolon) | Tamamlanmış belge için açık **geri alma talebi** (karşı onay bekler). |
| `shop_partner_grants` | İşletmeler arası yetki: `grantor_shop_id` → `grantee_shop_id`, `permission` (`auto_approve`/`view_stock`/`block`), `expires_at` (boş = süresiz), `created_by_id`, `note`. (grantor, grantee, permission) benzersiz; silme yumuşaktır. Süresi dolan satır okuma anında geçersiz sayılır. **Yerel sunucuya eşitlenmez** (merkezde karar verilir). |
| `shop_stock_shares` | "Bende var" kuralı (dükkâna ait): `kind` (`plate`/`template`/`category`), `ref_id`, `visibility` (`public`/`partners`), `is_active`, `note`. (shop, kind, ref) benzersiz. |

Onay, tek transaction'da ve belge satırı kilitlenerek yazılır (çift onay tek sonuç verir); satıcı stoğu onay anında
yeniden doğrulanır.

## v8 Genişletme (stok kalemi adı ve kodu: türetileni saklama)

Ölçüm: aynı bilgi dört yerde yazılıyordu — şablon adı, kalem adı (`Pleksi Akpolimer[Kırmızı K-1] 3.00x1220.00x2440.00`), stok
kodu (`PLEKSI-AKPOLIMER-KIRMIZI-3MM-AKPOLIMER-KIRMIZI-K-1-3-00MM-1220-00X2440-00`, 79 karakter; marka/renk/kalınlık iki kez) ve
kalemin kendi `brand/color/thickness_mm` sütunları. Üstelik stok kodu benzersiz çıkana dek kalem başına bir sorgu atılarak
üretiliyordu (aynı özellikte N tabaka için N² sorgu) ve işletmeler arası satışta satıcının kodu/adı alıcıya kopyalanıyordu
(500'e kadar sorgu).

| Değişiklik | Açıklama |
| ---------- | -------- |
| `material_plates.name` boşaltılabilir | Yalnız elle yazılmış ad saklanır; gerisi `MaterialPlate.name` (getter) ile okurken üretilir, biçim eskisiyle birebir aynıdır. Ham sütun API çıktısına sızmaz (`toJSON`). Düzenleme/oluşturma sırasında türetilmiş adın aynısı gelirse (eski ön yüz, çevrimdışı kuyruk) saklanmaz. |
| Açılışta geçiş | `compactPlateNames` (kaldırıldı; yerini v9'daki `normalizeCatalogNames` aldı). |
| `format_changes` (yeni) | Eski telefon, e-posta, IBAN, vergi no, plaka, ad ve adreslerin tek biçime çevrilmesinden önceki değerleri: `shop_id?`, `table_name`, `record_id`, `column_name`, `old_value`, `new_value`, `created_at`. Kişisel veri taşır: müşteri ya da işletme silinince satırları da silinir. Eşitlenmez. |
| `shop_counters` (yeni) | `(shop_id, key)` → `value`: işletme başına sayaç. `plate_sku` stok kodu sırasını atomik tutar (`INSERT … ON CONFLICT DO UPDATE`). Eşitlenmez, günlüğe yazılmaz. |
| Stok kodu | `TÜR-000123` (tür kodu + işletme sırası; ~13–17 karakter). N kod tek sayaç güncellemesi + tek çakışma sorgusuyla ayrılır. Eski kodlara dokunulmaz; elle girilen kod yine geçerlidir. Alan dükkân kendi sayacından kod alır. |
| İndeksler | `material_plates (brand, color)` kaldırıldı (sorgular dükkân süzgeciyle ve katlanmış aramayla gelir, btree kullanılmaz); `material_templates (category_id)` eklendi. |

Ölçüm (300.000 kalem, yalnız ilgili sütunlar): eski biçim 120 MB (veri 69 + indeks 51) → yeni 62 MB (36 + 26), yani **%48 daha az**;
SKU ortalama 80 B → 13 B. Gerçek tabloda başka sütunlar da olduğundan oran daha küçük, kazanç kalem başına ~190 B civarıdır.

**İşletmeler arası yinelenen katalog.** Ad ve kod hiçbir yerde işletme adını içermez. Ancak katalog tabloları (tür, marka, renk, ebat,
kalınlık, ürün türü) işletmeye aittir; iki işletme aynı markayı eklediğinde her birinde ayrı satır vardır (örnek veritabanında 45 marka
satırı 8 farklı ad, 66 ebat satırı 5 farklı ebat). Bu **bilerek** korunur: her işletme kendi kataloğunu yeniden adlandırıp silebilir,
yalıtım ve yerel sunucu eşitlemesi dükkân başına çalışır; ortak satırlar bu hakları birbirine bağlardı. Yinelenen satırlar küçüktür
(kalem sayısından çok daha az) ve asıl büyük kalem, yani kalem başına tekrar eden metin, yukarıda kaldırıldı. İşletmeler arası benzerlik
ihtiyacı ("benzer ürün türleri") satırları paylaşarak değil, sorgu anında özellik anahtarıyla gruplayarak karşılanır.

## v6 Genişletme (merkez ↔ yerel sunucu eşitlemesi)

Ayrıntı: [`SYNC.md`](SYNC.md).

| Tablo / Kolon | Açıklama |
| ------------- | -------- |
| `sync_changes` | Değişiklik günlüğü: `seq` (bigint, PK), `table_name`, `row_id`, `shop_id`, `op` (I/U/D), `origin`, `changed_at` (clock_timestamp). Her iş tablosundaki `st_sync_capture` tetikleyicisi yazar (açılışta kurulur). `stocktrack.sync_origin = 'upstream'` ayarlı yazımlar girmez. |
| `sync_replicas` | Merkeze bağlanan yerel sunucular: `name`, `token_hash` (SHA-256), `token_prefix`, `shop_ids` (uuid[]; boş = hepsi), `is_active`, `last_seen_at`, `last_seq`, `last_push_at`, `pushed_ops`, `rejected_ops`. |
| `replica_outbox` | Yerel sunucunun giden kutusu: `seq` (PK), `id` (işlem kimliği = merkezde Idempotency-Key, unique), `state`, `actor`, `user_id`, `shop_id`, `method`, `path`, `body`, `occurred_at`, `created_ids` (jsonb), `doc_nos` (jsonb), `attempts`, `upstream_status`, `upstream_body`, `id_map`, `error`, `resolved_by_id`, `resolved_at`. |
| `replica_state` | Yerel sunucuda ajanın durumu (tek satır, `id=1`): `upstream_url`, `upstream_server_id`, `last_seq`, `rebased_seq`, `snapshot_at`, `last_pull_at`, `last_push_at`, `upstream_reachable`, `last_contact_at`, `last_error`, `agent_version`, `agent_heartbeat_at`, `writes_paused_until`. |
| `system_settings.instance_id` (+kolon) | Kurulumun kalıcı kimliği (`/sync/hello` → `serverId`). |
| `system_settings.sync_pruned_seq` (+kolon) | Günlüğün silindiği son sıra; daha gerisini isteyen replikaya 410. |

## v9 Genişletme (adlar özelliklerden üretilir, işletme başına katalog kipi)

| Değişiklik | Açıklama |
| ---------- | -------- |
| Adlar elle yazılmaz | Ürün türü ve stok kalemi adı her zaman özelliklerden üretilir. API'deki `name` / `templateName` alanları eski istemciler için kabul edilir ama **yok sayılır**. |
| Açılışta geçiş (`normalizeCatalogNames`) | 1) `material_plates.name` (eski elle yazılmış ad) silinir. 2) Hiç özelliği olmayan ürün türlerinde ayırt edici tek bilgi addı: adın tür öneki dışındaki kısmı **alt türe** taşınır ("Folyo 641" → alt tür "641"; görünen ad aynı kalır, türler karışmaz). 3) Bütün ürün türlerinin adı yeniden üretilir. Her açılışta, her iki rolde çalışır; tekrarı zararsızdır; günlüğe yazılmaz. Özelliği olan türlerin adındaki fazladan sözcükler (ör. "Vida M4" → "Vida X") düşer: gerekiyorsa alt tür alanına yazılır. |
| Ürün türü anahtarı | `templateKey` artık adı içermez: kategori + marka + renk + ebat + kalınlık + alt tür. |
| `shops.catalog_mode` (yeni) | `simple` (öntanımlı) \| `detailed`. Basit kipte stok kalemi ve ürün türü adı yalnız türün adıdır ("Alüminyum Kompozit"): API, teklif/satış belgeleri, stok listesi. Veri silinmez; ayrıntılıya dönülünce her şey görünür. Sütun eklenince var olan bütün işletmeler basit kipe geçer. Yalnız işletme yöneticisi ve sistem sahibi değiştirir (`PATCH /business-profile { catalogMode }`). Kip belleğe alınır (ad üreten kod eşzamanlıdır); kip değişince işletmenin önbelleği silinir. |

## v10 Genişletme (lisanslama, paketler, limitler)

Şema `DB_SYNCHRONIZE` ile eklenir; tüm yeni kolonlar varsayılanlıdır, mevcut işletmeler etkilenmez.

- `shops.parent_shop_id` (uuid, boş = ana dükkân, indeksli) — şube/alt işletme. `shops.limits` (jsonb, `{}`): işletmeye özel şube/çalışan/cihaz limiti (paketi ezer; `null` sınırsız).
- `plans`: `key` (tekil), `name`, `description`, `max_branches`, `max_employees`, `max_devices` (null = sınırsız; öntanımlı 1/1/2), `features` jsonb, `duration_days`, `price_text`, `is_active`, `sort_order`. Açılışta `deneme` ve `standard` ile işletmelerde geçen plan adları eklenir (tekrarı zararsız).
- `user_sessions`: `user_id`, `device_label`, `user_agent`, `ip`, `issued_at` (son yenileme), `expires_at`, `revoked_at`, `revoked_reason` (`self|admin|owner|limit|logout|password`), `revoked_by`. Eşitleme günlüğüne yazılmaz (`NO_CAPTURE_TABLES`); önbellek grubu `sessions`.
- `system_settings`: `license_key`, `product_name`, `product_logo_url`, `support_email`, `support_phone`, `support_url`.

Limit sayımları ham sorguyla yapılır ve ana dükkân satırı `FOR UPDATE` ile kilitlenerek (yarış güvenli) işlenir. Ayrıntı: `docs/LISANSLAMA.md`.

## v11 Genişletme (sistem sahibi onay akışları)

| Değişiklik | Açıklama |
| ---------- | -------- |
| `change_requests` (yeni tablo) | Onay bekleyen değişiklik talepleri. Kolonlar: `shop_id`, `type`, `subject_key` (aynı konu tekilleştirme anahtarı), `status` (`pending`/`approved`/`rejected`/`cancelled`), `title`, `proposed` (jsonb), `snapshot` (jsonb; talep anındaki mevcut veri: fark ve çakışma denetimi), `reason`, `attachment` (bytea, bekleyen logo; listelerde seçilmez) + `attachment_type`, `requested_by_id/name`, `decided_by_id/name`, `decision_note`, `decided_at`, `applied_result` (jsonb). Kısmi tekil dizin `uq_change_requests_pending_subject (shop_id, type, subject_key) WHERE status='pending'`: işletme başına tür+konu için tek bekleyen talep. Dükkâna bağlı varlık DEĞİLDİR (sistem sahibi tüm işletmelerinkini listeler; erişimi servis denetler). Yerel sunucuya **eşitlenmez** (`NOT_REPLICATED_TABLES`). |
| `app_settings` (+kolon) | `business_logo` (bytea, onaylı 512×512 PNG; listelerde seçilmez) ve `business_logo_at` (timestamptz). Boş = logo yok. Var olan satırlar etkilenmez. |

## v12 Genişletme (sektör dışı müşteri hesapları)
- `users.kind` varchar(16) öntanımlı `business` (`business|customer`).
- `system_settings.customer_registration` varchar(16) öntanımlı `open`.
- `system_settings.advanced_finance` boolean öntanımlı `false`: gelişmiş mali özellikler için platform varsayılanı (işletmenin `shops.features.advancedFinance` değeri varsa o geçer).
- `customer_accounts.explicit_consent_at` artık boş olabilir (açık rıza istenmiyor; yeni kayıtlarda null, eski kayıtlarda dolu kalır).
- `customer_accounts` (user_id benzersiz; ad/unvan, hesap türü, vergi/TC no, telefon, il/ilçe, KVKK/rıza zamanı ve sürümü, durum, yönetici notu). Dükkâna bağlı DEĞİL.
- `quote_requests` (dükkâna bağlı; `account_id` müşteri hesabı, `customer_id` cari kaydı, `quote_id` açılan teklif, durum `new|seen|converting|quoted|declined|cancelled`, iletişim kopyası).
- `quote_request_attachments` (dosya içeriği `bytea`; günlüğe yazılmaz).
- `customer_account_links` (hesap ↔ işletme cari kaydı; durum `invited|requested|active|declined|revoked`; davet kodunun yalnız SHA-256 özeti).
- `customer_quote_actions` (müşterinin teklife onay/ret/revizyon yanıtı).
- Müşteri tabloları yerel sunuculara eşitlenmez (`NOT_REPLICATED_TABLES`); `users` eşitlenirken `kind <> 'customer'` süzülür.

## v13 Genişletme (uyum: denetim kaydı, yasal metinler, KVKK)

Ayrıntı: [`UYUM.md`](UYUM.md).

| Tablo / Kolon | Açıklama |
| ------------- | -------- |
| `audit_logs` (yeni) | `id`, `created_at`, `occurred_at`, `shop_id` (boş olabilir), `user_id`, `user_name`, `actor_role` (owner/admin/member/system/corel/portal/anonymous), `action`, `entity`, `entity_id`, `summary`, `changes` (jsonb; hassas alanlar `[gizli]`), `method`, `path`, `status`, `ip`, `user_agent`, `replica_id`. Dizinler: `(shop_id, created_at)`, `(entity, entity_id)`, `(user_id, created_at)`. **Yalnız eklenir:** `audit_logs_guard` tetikleyicisi UPDATE/DELETE/TRUNCATE'i reddeder (açılışta kurulur; yalnız saklama temizliği ve KVKK karartması `stocktrack.audit_maintenance` bayrağıyla yapar). Dükkâna bağlı varlık DEĞİLDİR; eşitleme günlüğüne girmez. |
| `audit_archives` (yeni) | Bir yıldan eski denetim kayıtları: `shop_id`, `day` (Türkiye günü), `row_count`, `user_ids`, `worker_ids`, `data` (gzip, satır başına JSON). Yalnız eklenir, eşitlenmez. |
| `legal_documents` (yeni) | `kind` (privacy/terms/consent/cookie/marketing), `version`, `title`, `body`, `status` (draft/published/retired), `required`, `published_at`, `created_by_id`. `(kind, version)` benzersiz. Ayrık platform verisi (dükkânsız). İlk açılışta örnek şablonlar taslak eklenir. |
| `legal_acceptances` (yeni) | `user_id`, `document_id`, `kind`, `version`, `source` (register/gate/settings), `accepted_at`, `ip`, `user_agent`, `revoked_at` (isteğe bağlı rıza geri alınınca). Kişisel veri: replikalara dağıtılmaz. |
| `customers.anonymized_at` (+kolon) | Anonimleştirildiği an (boş = normal). Ad `Silinmiş müşteri #<kimlik>`, iletişim/vergi alanları boş, `is_active=false`; defter, ödeme, satış ve teklif kayıtları kalır. |

## Dosya klasörü (görseller ve ekler)

`field_attachments.data`, `field_proofs.data`, `quote_request_attachments.data`, `shop_profile_photos.data` ve
`shop_showcase_items.image` sütunlarında dosyanın kendisi yerine 51 baytlık **gösterge** durur: `stocktrack-dosya:1:` +
dosyanın SHA-256 özeti. Dosya `FILES_DIR/ab/<özet>` yerindedir; aynı dosya bir kez durur. Şema değişmez, sütun iki hâli de
taşıyabilir: klasör kullanılamıyorsa (kapalı, konteynerde birime bağlı değil, disk dolu) dosya sütuna yazılır.
Bu sütunları doğrudan okuyan kod `common/files/file-store.ts` `openFile`, yazan kod `keepFile` kullanır; yeni bir dosya sütunu
`FILE_COLUMNS` listesine eklenir. İşletme logosu yerel sunuculara eşitlendiği için `app_settings` içinde kalır.

- **Taşıma:** gece yedeği alındıktan sonra veritabanında kalan dosyalar klasöre taşınır (yazılır, geri okunur, sonra kayıt değişir).
- **Gece yedeği:** SQL göstergeleri taşır; dosyalar `BACKUP_DIR/dosyalar/` altına yalnız bir kez kopyalanır. `<yedek>.dosyalar`
  o yedeğin istediği dosyaların listesidir.
- **İndirilen ve Telegram yedeği:** dosyalar SQL'in sonunda açıklama satırı olarak durur; tek dosya yeter.
- **Temizlik:** hiçbir kaydın ve duran hiçbir yedeğin istemediği, iki günden eski dosya silinir.

## v14 Genişletme (mali belgeler: KDV, belge numarası, vade, çek/senet, taksit)

Ayrıntı: [MALI.md](MALI.md). Bütün yeni sütunlar varsayılanlıdır; var olan kayıtlar olduğu gibi kalır.

| Tablo | Değişiklik |
| ----- | ---------- |
| `app_settings` | `vat_enabled` (bool, **false**), `vat_default_rate` (numeric(5,2), 20), `vat_price_mode` (`excluded`\|`included`), `default_payment_term_days` (int, 0) |
| `quotes`, `sales`, `purchase_orders` | `vat_mode` (`none` varsayılan), `net_total`, `vat_total`, `withholding_total` (numeric(14,2), 0), `payment_term_days` (int, boş), `due_date` (date, boş). `sales` ve `purchase_orders`: `doc_no` (varchar(30), boş) + `UNIQUE (shop_id, doc_no)` (boşlar çakışmaz) |
| `quote_items`, `sale_items`, `purchase_order_items` | `vat_rate` (numeric(5,2), boş), `withholding_tenths` (smallint, 0), `net_amount`, `vat_amount` (numeric(14,2), boş) |
| `payments` | `vat_rate` (numeric(5,2), boş) ve `ledger_amount` (numeric(14,2), boş): KDV'li tahsilatta cariye işlenen KDV hariç tutar; boşsa `base_amount` işlenir (docs/MALI.md) |
| `quotes`, `quote_items`, `sale_items` | `machine_id` (uuid, boş): işin makinesi; yalnız makine kazancı raporu ve kuyruk. Kalemde boşsa teklifin makinesi geçerlidir |
| `quotes` | `version` (int, 1): kaçıncı hâl; `sent_at` (timestamptz, boş): güncel hâlin gönderildiği an; `customer_answers` (jsonb, boş): müşterinin güncel hâle verdiği bütün yanıtlar (`at`, `decision`, `note`, `name`) |
| `quotes` | `revision_reply` (accepted / rejected / new_quote), `revision_reply_note`, `revision_replied_at`: işletmenin değişiklik isteğine son yanıtı; `replaces_id` / `replaced_by_id`: yerine geçtiği ve yerine verilen teklif (gönderilince eskisi `rejected` + `lost_reason='replaced'` olur, bağlantı jetonu yenisine geçer) |
| `quotes` | `total_only` (bool, false): toplam fiyatlı teklif, kalem fiyatı müşteriye gitmez; `total_pending` (numeric(14,2), 0): işler bitince cariye yazılacak tutar (ana para birimi), yazılınca 0. Borç `customer_ledger_entries.source_type = 'quote'`, `source_id = quotes.id` ile tek hareket olarak yazılır |
| `processing_jobs`, `sales` | `in_total` (bool, false): toplam fiyatlı teklifin işi/satışı; tutarı iç paydır, cariye kendi başına yazılmaz ve müşteriye gösterilmez |
| `quote_versions` (yeni) | Müşteriye gönderilmiş ve sonra değiştirilmiş hâl: `quote_id` (CASCADE), `version` (teklifle birlikte tekil), `total`, `sent_at`, `replaced_at`, `replaced_by_id`, `accepted_at`, `answers`, `fields`, `items` (jsonb, o günkü alanlar ve kalemler). Taslak denemesi yazılmaz; müşteriye giden hiçbir çıktıda yer almaz |
| `customers` | `payment_term_days` (int, boş), `credit_limit` (numeric(14,2), boş = sınırsız) |
| `cheques` (yeni) | Müşteriden alınan çek/senet: `customer_id` (CASCADE), `kind`, `serial_no`, `bank_name`, `drawer`, `amount`, `received_date`, `due_date`, `status` (`in_portfolio`\|`collected`\|`endorsed`\|`bounced`), `status_date`, `endorsed_to`, `bank_account_id`, `note` |
| `installment_plans`, `installments` (yeni) | Taksit planı (`customer_id` CASCADE, `sale_id`, `total_amount`, `status`) ve taksitleri (`seq`, `due_date`, `amount`, `paid_amount`, `paid_at`, `payment_id`) |
| `shop_counters` | Yeni anahtarlar: `doc_TKF_<yıl>`, `doc_SAT_<yıl>`, `doc_ALS_<yıl>` (yıllık belge sırası) |

Boot geçişi yoktur: eski satış/alış kayıtları numarasız (`doc_no` boş) kalır. Yerel sunucu eşitlemesinde
`sales.doc_no` ve `purchase_orders.doc_no` teklif numarası gibi yeniden oynatmada korunur.


## v15 Genişletme (kimlik ve hesap güvenliği)

- `auth_tokens`: tek kullanımlık belirteçler — `user_id`, `purpose` (`password_reset|email_verify|two_factor_login`), `token_hash` (SHA-256, benzersiz; ham belirteç saklanmaz), `expires_at`, `used_at`, `attempts`, `verified_at` (2. adım kodu kabul edildi), `ip`. Eşitlenmez (`NO_CAPTURE_TABLES`); süresi geçenler zaman zaman silinir.
- `user_security` (kullanıcı başına bir satır): `email_verified_at`, `verified_email`, `totp_secret` (AES-256-GCM şifreli), `totp_pending_secret`, `totp_enabled_at`, `totp_last_step` (tekrar kullanım koruması), `recovery_hashes` (jsonb, kullanılmamış kurtarma kodlarının SHA-256 özetleri). Eşitlenmez; `users` tablosuna kolon eklenmedi. Satır yoksa hesap "doğrulanmamış, 2FA kapalı" sayılır.
- `user_sessions.revoked_reason` değerlerine `password` eklendi (şifre sıfırlama/değiştirme).

## Saha ve üretim (bkz. [SAHA.md](SAHA.md))
| Tablo | Değişiklik |
| ----- | ---------- |
| `field_attachments` (yeni) | Teklif/iş eki: `quote_id` ya da `job_id`, `file_name`, `mime_type`, `size_bytes`, `customer_visible` (**false**), `created_by_id`, `data` (bytea, `select: false`). **NO_CAPTURE**: yerel sunucuya eşitlenmez |
| `field_proofs` (yeni) | Müşteri onayına sunulan prova: `quote_id`/`job_id`, `version`, `title`, `note`, `status` (`pending`\|`approved`\|`revision`\|`withdrawn`), dosya alanları + `data`, `responded_at`, `response_note`, `response_ip`, `responded_via` (`panel`\|`portal`), `responded_by`. **NO_CAPTURE** |
| `field_appointments` (yeni) | Randevu: `job_id`, `quote_id`, `kind`, `title`, `starts_at`, `duration_minutes` (60), `address`, `assignee_ids` (uuid[]), `note`, `status` (`planned`) |
| `job_stages` (yeni) | İş aşaması: `name`, `position`. Dükkân başına; yoksa ilk okumada varsayılan beşi yazılır |
| `job_stage_history` (yeni) | Aşama değişimi geçmişi: `job_id`, `from_stage_name`, `to_stage_id`, `to_stage_name`, `changed_by_id`, `changed_by_name`, `note` |
| `processing_jobs` | `stage_id` (uuid, boş), `stage_changed_at` (timestamptz, boş); sonradan `promised_date` (date, boş: söz verilen teslim günü, yalnız işletme görür) |

Boot geçişi yoktur: eski işler aşamasız (`stage_id` boş) kalır, panoda "Aşamasız" sütununda görünür.

## v16 Genişletme (panelden lisans yönetimi, kullanım limitleri)

Şema `DB_SYNCHRONIZE` ile eklenir; yeni kolonlar varsayılanlıdır.

- `plans`: `max_stock_items` (öntanımlı 50), `max_pending_quotes` (2), `max_customers` (50); `null` = sınırsız. `shops.limits` jsonb artık `stockItems`, `pendingQuotes`, `customers` anahtarlarını da taşıyabilir (işletmeye özel değer).
- `issued_licenses` (yeni; dükkâna bağlı DEĞİL, yalnız sistem sahibi): `kind` (`business|installation`), `license_code` (sürümler arası sabit) + `version` (tekil çift), `previous_id`, `status` (`active|superseded|revoked`), `shop_id` (hedef ana işletme; kurulum lisansında boş), `licensee`, `plan_key`, `limits` jsonb, `features` jsonb, `max_businesses`, `expires_at` (date), `license_key` (imzalı STB1/STL1 metni; **özel anahtar yok**), `note`, `issued_by_id/name`, `revoked_at/by/reason`. Kısmi tekil indeks: işletme başına tek `active` işletme lisansı. Eşitleme günlüğüne yazılmaz (`NO_CAPTURE_TABLES`); önbellek grubu `platform`.
- Kullanım sayımı ham sorgudur (tanım: `common/licensing/usage-sql.ts`): `material_plates` (silinmemiş, `is_active`), `quotes` (taslak/gönderilmiş ve `valid_until` geçmemiş), `customers` (silinmemiş, `is_active`, `anonymized_at` boş).


## Stok defteri, sayım, kurulum sihirbazı (bkz. [STOK.md](STOK.md))
| Tablo | Açıklama |
| ----- | -------- |
| `stock_movements` (yeni) | Hareket defteri, yalnız eklenir: `plate_id` (CASCADE), `warehouse_id`, `owner_customer_id` (boş = işletme stoğu), `type`, `quantity` (numeric(14,2), işaretli), `balance_after`, `unit`, `ref_type`/`ref_id` (kaynak belge), `user_id`, `note`. İndeks: `(plate_id, created_at)`, `(ref_type, ref_id)`, `type`. Bakiye = (kalem, depo, sahip) hareket toplamı |
| `stock_counts` (yeni) | Sayım oturumu: `title`, `status` (`open`\|`approved`\|`cancelled`), `warehouse_id`/`category_id` (kapsam), `note`, `created_by_id`, `decided_by_id`, `decided_at` |
| `stock_count_lines` (yeni) | Sayım satırı: `count_id` (CASCADE), `plate_id` (CASCADE), `warehouse_id`, `expected_qty` (0), `counted_qty` (boş), `applied_delta`, `counted_by_id`, `note` |
| `shop_setups` (yeni) | Kurulum sihirbazı ilerlemesi (işletme başına bir satır): `status` (`pending`), `done_steps`, `skipped_steps` (jsonb), `finished_at` |

Hepsi dükkâna bağlıdır ve eşitlenir. Boot geçişi: `backfillStockOpening` (defter öncesi stoklar için `initial` açılış devri, tekrarı zararsız).

## Abonelik hatırlatmaları (v17)

`subscription_reminders`: gönderilmiş hatırlatmaların kaydı. `key` TEKİL (`<işletme>:<d14|d7|d1|expired>:<bitiş tarihi>` ya da
`owner:digest:<gün>`), `shop_id` (özetlerde boş), `kind`, `subscription_until`, `mails_sent`. Bitiş tarihi anahtarda olduğundan
süre uzatılınca yeni dönemin hatırlatmaları yeniden başlar. Dükkâna bağlı (`ShopScopedEntity`) değildir: zamanlayıcı tüm işletmeleri gezer.

## Müşteri bildirimleri
- `customer_notice_settings` (shop_id, type, channel, enabled, subject, body; tekil: shop+type+channel, `deleted_at IS NULL`).
- `customer_notice_log` (shop_id, customer_id, type, channel, status pending|retry|sent|failed|skipped, skip_reason, recipient_masked, attempts, next_attempt_at, idempotency_key, related_type/id, hata ayrıntısı; tekil: shop_id + idempotency_key).
- `shop_whatsapp_configs` (shop_id tekil, phone_number_id, `token_enc` AES-GCM, `select:false`, token_hint).
- Yeni sütunlar: `customers.notify_email/notify_whatsapp` (öntanım true), `customers.whatsapp_session_until`, `customer_accounts.notify_email/notify_whatsapp`, `shop_setups.never_show`.
- Eşitleme kararı: üç tablo `NO_CAPTURE` (yalnız merkez; jeton yerel kopyaya inmez); `customer_notice_log.customer_id` → `customers` PLAIN_REFERENCES (işletme ağı/dükkân referans taramasında yok sayılır); `customer_notice_log` önbellek `IGNORED_TABLES`'ta.
- Ham `query()` dükkân filtresi uygulamaz; günlük limit sayımı ve kuyruk talebi sorgularında `shop_id` elle yazılır.

## Vitrin: profil, yorum, öne çıkarma (v18)

Şema `DB_SYNCHRONIZE` ile eklenir; yeni kolonlar varsayılanlıdır. Yeni tablolar dükkâna bağlı (`ShopScopedEntity`) DEĞİLDİR: herkese açık uçlar
dükkân bağlamı olmadan okur, her sorgu `shop_id` koşulunu açıkça yazar. Hepsi yalnız merkezde yaşar (`NO_CAPTURE_TABLES`; fotoğraflar bytea olduğundan günlüğe de yazılmaz).

| Tablo | Açıklama |
| ----- | -------- |
| `shop_profiles` (yeni) | İşletme başına bir satır (`shop_id` TEKİL → `shops` CASCADE): `slug` (TEKİL, ≤60), `is_public` (öntanımlı false), `intro` (≤1000), `hours` (jsonb, 7 gün), `whatsapp`, `contact_show` (jsonb: phone/whatsapp/website), `reviews_enabled` (true), `can_review` (true), `moderation_hidden`/`moderation_note`/`moderated_at` |
| `shop_profile_photos` (yeni) | `shop_id`, `mime_type`, `file_name`, `size`, `data` (bytea, `select:false`), `sort_order`; soft-delete |
| `shop_reviews` (yeni) | `shop_id` (yorum alan), `author_kind` (`account`\|`shop`), `author_account_id` / `author_shop_id`, `author_user_id`, `author_name` (yazılırken kısaltılmış ad), `rating` (smallint 1-5), `body` (≤1000), `verified`, `status` (`visible`\|`hidden`), `hidden_note/at`, `reply_text/at/by_id`, `open_reports`. Kısmi TEKİL dizinler: `(shop_id, author_account_id)` ve `(shop_id, author_shop_id)` (`deleted_at` boşken) |
| `shop_review_reports` (yeni) | `review_id`, `reporter_user_id`, `reporter_shop_id`, `reason` (`abuse\|false\|spam\|other`), `note`, `status` (`open\|resolved`), `resolved_at/by_id`; TEKİL `(review_id, reporter_user_id)` |
| `shop_showcase_items` (yeni) | Öne çıkarılan öğe: `shop_id`, `kind` (`profile`\|`card`), `title`, `body`, `image`(bytea,`select:false`)/`image_mime`, `is_active`, `ends_at`, `created_by_id`, `removed_note`; soft-delete |
| `plans` | `max_showcase_featured` (öntanımlı 1; `null` sınırsız) |
| `system_settings` | `showcase_enabled` (true), `reviews_enabled` (true) |
| `system_settings` | `backup_keys` text (''): yedek şifre çözme anahtarlarının kopyası; yerel sunucuya gitmez, hiçbir yanıtta dönmez |

`shops.limits` jsonb `showcaseFeatured` anahtarını da taşıyabilir. Sayım tanımı: `common/licensing/usage-sql.ts › SHOWCASE_FEATURED_SQL` (silinmemiş, `is_active`, `ends_at` boş ya da gelecekte); limit şube başınadır.
Boot geçişi yoktur: profil satırı işletmenin ilk "Profil ve vitrin" açılışında (kısa ad üretilerek) oluşur.
