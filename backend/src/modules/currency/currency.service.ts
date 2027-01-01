import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, LessThanOrEqual, Not, Repository } from 'typeorm';
import { roundMoney } from '../../common/utils/area.util';
import { trDayEndOf } from '../../common/utils/tr-day.util';
import { BalanceTotal, Balances, CURRENCIES, LEDGER_CURRENCY, sortCurrencies } from '../../common/money/currency';
import { ShopContext } from '../../common/shop/shop-context';
import { ShopExchangeRate } from './entities/shop-exchange-rate.entity';
import { ExchangeRate } from './entities/exchange-rate.entity';
import { CreateExchangeRateDto } from './dto/create-exchange-rate.dto';

export interface CurrencyPrefs {
  main: string;
  currencies: string[];
  showEquivalent: boolean;
}

export function prefsOf(main?: string | null, currencies?: string[] | null, show?: boolean | null): CurrencyPrefs {
  const m = main || LEDGER_CURRENCY;
  const list = currencies?.length ? currencies : ['TRY', 'USD', 'EUR'];
  return { main: m, currencies: sortCurrencies([...new Set([...list, m, LEDGER_CURRENCY])]), showEquivalent: show ?? true };
}

export const equivalentCurrency = (currency: string, main: string): string | null =>
  currency !== main ? main : main !== LEDGER_CURRENCY ? LEDGER_CURRENCY : null;

export interface ConversionResult {
  amount: number; // hedef para birimindeki tutar
  rate: number; // uygulanan kur (from→to)
  from: string;
  to: string;
}

/** Kur önbelleğinde bir kaydın ömrü (ms). */
const RATE_TTL_MS = 30_000;
/** Önbellek bu kadar kaydı aşınca süresi geçenler temizlenir. */
const RATE_CACHE_MAX = 500;

/**
 * Kurun arandığı an. Ekranlar tarihi yalnız gün olarak gönderir (UTC gece yarısı); o günün sabahı girilen kur da
 * geçerli olsun diye günün sonuna bakılır. Saat verilmişse o an.
 */
function rateMoment(at: Date): Date {
  return at.getTime() % 86_400_000 === 0 ? trDayEndOf(at.toISOString().slice(0, 10)) : at;
}

@Injectable()
export class CurrencyService {
  private readonly logger = new Logger(CurrencyService.name);
  readonly baseCurrency: string;
  /**
   * Kısa ömürlü kur önbelleği (para birimi + tarih → kur). Fiyat önerisi,
   * çatı listesi, maliyet hesabı gibi döngüler her çevrimde ayrı sorgu
   * atmasın diye. Kur yazılınca (upsert) tamamen boşaltılır; sonuç
   * önbelleksiz hesapla aynıdır. Kur bulunamaması da (null) saklanır.
   */
  private readonly rateCache = new Map<string, { at: number; rate: Promise<number | null> }>();

  constructor(
    @InjectRepository(ExchangeRate)
    private readonly ratesRepo: Repository<ExchangeRate>,
    configService: ConfigService,
  ) {
    this.baseCurrency =
      configService.get<string>('currency.base') ??
      configService.get<string>('business.defaultCurrency') ??
      'TRY';
  }

  /** Manuel kur girişi/güncelleme. */
  upsert(dto: CreateExchangeRateDto, source = 'manual'): Promise<ExchangeRate> {
    this.rateCache.clear();
    const rate = this.ratesRepo.create({
      baseCurrency: (dto.baseCurrency ?? this.baseCurrency).toUpperCase(),
      quoteCurrency: dto.quoteCurrency.toUpperCase(),
      rate: dto.rate,
      asOf: dto.asOf ? new Date(dto.asOf) : new Date(),
      source,
    });
    return this.ratesRepo.save(rate).finally(() => this.rateCache.clear());
  }

  list(): Promise<ExchangeRate[]> {
    return this.ratesRepo.find({ order: { asOf: 'DESC' } });
  }

  /**
   * `amount`'u `from` → `to` çevirir. Kurlar baz para birimine göre tutulur:
   * baseUnitsPer(X) = 1 X kaç baz birim eder. amountBase = amount × baseUnitsPer(from),
   * sonuç = amountBase / baseUnitsPer(to).
   */
  async convert(
    amount: number,
    from: string,
    to: string,
    atDate?: Date,
  ): Promise<ConversionResult> {
    const f = from.toUpperCase();
    const t = to.toUpperCase();
    if (f === t) {
      return { amount: roundMoney(amount), rate: 1, from: f, to: t };
    }
    const [basePerFrom, basePerTo] = await Promise.all([
      this.baseUnitsPer(f, atDate),
      this.baseUnitsPer(t, atDate),
    ]);
    const rate = basePerFrom / basePerTo;
    return {
      amount: roundMoney(amount * rate),
      rate,
      from: f,
      to: t,
    };
  }

  /** Kısa yol: tutarı sistem baz para birimine çevirir, yalnızca sayı döner. */
  async toBase(amount: number, from: string, atDate?: Date): Promise<number> {
    const { amount: converted } = await this.convert(
      amount,
      from,
      this.baseCurrency,
      atDate,
    );
    return converted;
  }

  /** 1 birim `currency` kaç baz para birimi eder. */
  private async baseUnitsPer(currency: string, atDate?: Date): Promise<number> {
    if (currency === this.baseCurrency.toUpperCase()) {
      return 1;
    }
    const rate = await this.cachedRate(currency, atDate);
    if (rate == null) {
      throw new BadRequestException(
        `${this.baseCurrency}/${currency} için tanımlı bir döviz kuru bulunamadı.`,
      );
    }
    return rate;
  }

  /** `currency` için geçerli kur (önbellekten; yoksa veritabanından). */
  private cachedRate(currency: string, atDate?: Date): Promise<number | null> {
    const at = atDate ? rateMoment(new Date(atDate)) : undefined;
    const shopId = ShopContext.shopId() ?? '';
    const key = `${shopId}|${currency}|${at ? at.getTime() : 'latest'}`;
    const now = Date.now();
    const hit = this.rateCache.get(key);
    if (hit && now - hit.at <= RATE_TTL_MS) return hit.rate;

    if (this.rateCache.size >= RATE_CACHE_MAX) {
      for (const [k, v] of this.rateCache) {
        if (now - v.at > RATE_TTL_MS) this.rateCache.delete(k);
      }
      if (this.rateCache.size >= RATE_CACHE_MAX) this.rateCache.clear();
    }
    const entry = {
      at: now,
      rate: this.findRate(currency, at, !!shopId),
    };
    this.rateCache.set(key, entry);
    // Sorgu hatası saklanmaz: sonraki çağrı yeniden dener.
    entry.rate.catch(() => {
      if (this.rateCache.get(key) === entry) this.rateCache.delete(key);
    });
    return entry.rate;
  }

  /** İşletmenin kendi kuru varsa o, yoksa genel kur. O tarihten önce kur hiç yoksa bilinen en eski kur. */
  private async findRate(currency: string, at: Date | undefined, inShop: boolean): Promise<number | null> {
    if (inShop) {
      const own = await this.ratesRepo.manager?.getRepository(ShopExchangeRate).findOne({
        where: { currency, ...(at ? { asOf: LessThanOrEqual(at) } : {}) },
        order: { asOf: 'DESC' },
      });
      if (own?.rate != null) return Number(own.rate);
    }
    const where = { baseCurrency: this.baseCurrency.toUpperCase(), quoteCurrency: currency };
    const row =
      (await this.ratesRepo.findOne({ where: { ...where, ...(at ? { asOf: LessThanOrEqual(at) } : {}) }, order: { asOf: 'DESC' } })) ??
      (at ? await this.ratesRepo.findOne({ where, order: { asOf: 'ASC' } }) : null);
    if (row) return Number(row.rate);
    // Yalnız işletmenin kendi kuru varsa ve kayıt ondan eskiyse: bilinen en eski kendi kuru.
    const first = inShop && at ? await this.ratesRepo.manager?.getRepository(ShopExchangeRate).findOne({ where: { currency, rate: Not(IsNull()) }, order: { asOf: 'ASC' } }) : null;
    return first?.rate != null ? Number(first.rate) : null;
  }

  /** Bütün birimlerin kuru: 1 birim = kaç hesap birimi. Kuru bilinmeyen birim yoktur. */
  async rates(at?: Date): Promise<Record<string, number>> {
    const out: Record<string, number> = { [this.baseCurrency.toUpperCase()]: 1 };
    await Promise.all(
      CURRENCIES.filter((c) => !(c in out)).map(async (c) => {
        const r = await this.cachedRate(c, at);
        if (r) out[c] = r;
      }),
    );
    return out;
  }

  /** Birden çok birimdeki bakiyenin tek birimde (varsayılan hesap birimi) toplamı, güncel kurla. */
  async total(b: Balances, to: string = this.baseCurrency): Promise<number> {
    const parts = await Promise.all(Object.entries(b).map(([c, v]) => this.convert(v, c, to)));
    return roundMoney(parts.reduce((s, p) => s + p.amount, 0));
  }

  /** İşletmenin para tercihleri: ana birim, kullandığı birimler, müşteri belgelerinde karşılık yazılsın mı. */
  async shopPrefs(): Promise<CurrencyPrefs> {
    const shopId = ShopContext.shopId();
    const [row] = shopId
      ? ((await this.ratesRepo.manager.query(
          `SELECT main_currency, currencies, show_equivalent FROM app_settings WHERE shop_id = $1 AND deleted_at IS NULL LIMIT 1`,
          [shopId],
        )) as { main_currency: string | null; currencies: string[] | null; show_equivalent: boolean }[])
      : [];
    return prefsOf(row?.main_currency, row?.currencies, row?.show_equivalent);
  }

  /**
   * Raporun birimi: istenen ya da ana birim. Kuru bilinmeyen birim istenirse hata verilir (çevrilmemiş tutar o
   * birimdeymiş gibi görünmesin); ana birimin kuru yoksa rapor hesap biriminde kalır.
   */
  async reportUnit(wanted?: string): Promise<string> {
    const to = (wanted ?? (await this.shopPrefs()).main).toUpperCase();
    if (to === LEDGER_CURRENCY || (await this.rates())[to]) return to;
    if (wanted) throw new BadRequestException(`${to} için kur yok. Ayarlar → Döviz bölümünden kur yazabilirsiniz.`);
    return LEDGER_CURRENCY;
  }

  /**
   * Müşterinin gördüğü belgede tutarın altına yazılacak karşılık: belge ana birimden başkaysa ana birimde, ana birim
   * TRY değilken ana birimdeki belgede TRY. Ayar kapalıysa, gerek yoksa ya da kur bilinmiyorsa null.
   */
  async equivalent(amount: number, currency: string, prefs?: CurrencyPrefs): Promise<BalanceTotal | null> {
    const p = prefs ?? (await this.shopPrefs());
    const to = p.showEquivalent ? equivalentCurrency(currency, p.main) : null;
    if (!to) return null;
    const r = await this.convert(amount, currency, to).catch(() => null);
    return r ? { amount: r.amount, currency: to, rates: { [currency]: r.rate } } : null;
  }

  /**
   * Cari bakiyenin tek tutarı: birden çok birim varsa ana birimde toplam (ayardan bağımsız), tek birimse
   * {@link equivalent}. Bakiye yoksa ya da kur bilinmiyorsa null.
   */
  async balanceTotal(b: Balances, prefs?: CurrencyPrefs): Promise<BalanceTotal | null> {
    const list = Object.keys(b);
    if (!list.length) return null;
    const p = prefs ?? (await this.shopPrefs());
    if (list.length === 1) return this.equivalent(b[list[0]], list[0], p);
    const parts = await Promise.all(list.map((c) => this.convert(b[c], c, p.main))).catch(() => null);
    if (!parts) return null;
    return {
      amount: roundMoney(parts.reduce((s, x) => s + x.amount, 0)),
      currency: p.main,
      rates: Object.fromEntries(parts.filter((x) => x.from !== x.to).map((x) => [x.from, x.rate])),
    };
  }

  /** İşletmenin kendi kurunu yazar; `null` otomatik kura döndürür. */
  async setShopRate(currency: string, rate: number | null): Promise<void> {
    const cur = currency.toUpperCase();
    // Aynı kur yeniden kaydedilmez: geçmiş gereksiz uzamasın.
    if (((await this.ownRates())[cur] ?? null) === rate) return;
    const repo = this.ratesRepo.manager.getRepository(ShopExchangeRate);
    await repo.save(repo.create({ currency: cur, rate, asOf: new Date() }));
    this.rateCache.clear();
  }

  /** Ekrandaki kur listesi: geçerli kur, otomatik kur ve (varsa) işletmenin kendi kuru. */
  async rateList(): Promise<{ currency: string; rate: number | null; auto: number | null; own: number | null; asOf: string | null }[]> {
    const list = CURRENCIES.filter((c) => c !== this.baseCurrency.toUpperCase());
    const [own, auto] = await Promise.all([this.ownRates(), this.ticker([...list])]);
    return auto.rates.map((r) => ({ currency: r.currency, rate: own[r.currency] ?? r.rate, auto: r.rate, own: own[r.currency] ?? null, asOf: r.asOf }));
  }

  /** İşletmenin şu an kendi yazdığı kurlar. */
  async ownRates(): Promise<Record<string, number>> {
    const rows = await this.ratesRepo.manager.getRepository(ShopExchangeRate).find({ order: { asOf: 'ASC' } });
    const out: Record<string, number> = {};
    for (const r of rows) {
      if (r.rate == null) delete out[r.currency];
      else out[r.currency] = Number(r.rate);
    }
    return out;
  }

  /**
   * Kur sağlayıcıları — ANAHTAR GEREKTİRMEZ, kayıt istemez.
   *
   *  1) open.er-api.com — exchangerate-api'nin ücretsiz uçları; her para
   *     birimini taban alabilir, günlük güncellenir.
   *  2) frankfurter.app — Avrupa Merkez Bankası verisi (yedek).
   *
   * `{BASE}` yerine sistemin baz para birimi yazılır. Sıradaki adres yalnızca
   * bir öncekine ulaşılamazsa denenir.
   */
  static readonly DEFAULT_API_URLS = [
    'https://open.er-api.com/v6/latest/{BASE}',
    'https://api.frankfurter.app/latest?from={BASE}',
  ];

  /**
   * Harici API'den kur çeker. Birden çok adres virgülle verilebilir; ilki
   * başarısız olursa sıradaki denenir. Adres verilmezse yerleşik açık
   * sağlayıcılar kullanılır.
   *
   * Beklenen yanıt (her iki sağlayıcı da bunu verir):
   *   { base|base_code: 'TRY', rates: { USD: 0.031, EUR: 0.029 } }
   * Yani 1 baz birim = rates[X] adet X. Veritabanında bunun TERSİ saklanır
   * (1 X kaç baz birim eder) — çevrim hep "1 döviz = N TL" yönünde okunur.
   *
   * Ağ/erişim yoksa sessizce 0 döner; iş akışını bozmaz.
   */
  async syncFromApi(apiUrl?: string): Promise<number> {
    const urls = (apiUrl ? apiUrl.split(',') : CurrencyService.DEFAULT_API_URLS)
      .map((u) => u.trim())
      .filter(Boolean)
      .map((u) => u.replace(/\{BASE\}/g, this.baseCurrency.toUpperCase()));

    for (const url of urls) {
      const count = await this.syncFromSingle(url);
      if (count > 0) return count;
    }
    this.logger.warn('Hiçbir kur sağlayıcısından veri alınamadı.');
    return 0;
  }

  /** Tek bir adresten kurları çeker; başarısızlıkta 0 döner (hata fırlatmaz). */
  private async syncFromSingle(url: string): Promise<number> {
    try {
      const res = await fetch(url, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        this.logger.warn(`Kur API yanıtı başarısız (${url}): ${res.status}`);
        return 0;
      }
      const data = (await res.json()) as {
        base?: string;
        base_code?: string;
        result?: string;
        rates?: Record<string, number>;
      };
      if (data.result && data.result !== 'success') {
        this.logger.warn(`Kur API hata bildirdi (${url}): ${data.result}`);
        return 0;
      }

      const base = (data.base ?? data.base_code ?? this.baseCurrency).toUpperCase();
      if (base !== this.baseCurrency.toUpperCase()) {
        // Sağlayıcı başka bir tabanla döndüyse ters çevrim yanlış olurdu.
        this.logger.warn(
          `Kur API beklenen tabanı vermedi (${url}): ${base} ≠ ${this.baseCurrency}`,
        );
        return 0;
      }

      const rates = data.rates ?? {};
      let count = 0;
      for (const [quote, perBase] of Object.entries(rates)) {
        if (!perBase || perBase <= 0) continue;
        if (quote.toUpperCase() === this.baseCurrency.toUpperCase()) continue;
        // Altı haneye sığmayacak kadar küçük kur 0 olur; tutarları sıfırlamasın.
        if (1 / perBase < 5e-7) continue;
        await this.upsert(
          {
            quoteCurrency: quote.toUpperCase(),
            // 1 quote kaç baz birim eder. Kolon 6 haneli ondalık tutar; küçük
            // kurlarda (ör. JPY) hassasiyet kaybolmasın diye roundMoney (2 hane)
            // yerine 6 haneye yuvarlanır.
            rate: Math.round((1 / perBase) * 1e6) / 1e6,
          },
          'api',
        );
        count += 1;
      }
      this.logger.log(`${count} döviz kuru güncellendi (${url}).`);
      return count;
    } catch (err) {
      this.logger.warn(
        `Kur senkronizasyonu atlandı (${url}): ${(err as Error).message}`,
      );
      return 0;
    }
  }

  /**
   * Arayüzde sürekli gösterilen kurlar (varsayılan USD ve EUR).
   * Kur yoksa `rate: null` döner — ekran "—" gösterir, hata vermez.
   */
  async ticker(
    quotes: string[] = ['USD', 'EUR'],
  ): Promise<{
    baseCurrency: string;
    rates: {
      currency: string;
      rate: number | null;
      asOf: string | null;
      source: string | null;
    }[];
  }> {
    const rows = await Promise.all(
      quotes.map(async (currency) => {
        const row = await this.ratesRepo.findOne({
          where: {
            baseCurrency: this.baseCurrency.toUpperCase(),
            quoteCurrency: currency.toUpperCase(),
          },
          order: { asOf: 'DESC' },
        });
        return {
          currency: currency.toUpperCase(),
          rate: row ? Number(row.rate) : null,
          asOf: row ? new Date(row.asOf).toISOString() : null,
          source: row?.source ?? null,
        };
      }),
    );
    return { baseCurrency: this.baseCurrency.toUpperCase(), rates: rows };
  }
}
