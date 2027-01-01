import { api } from './client';

/** Arayüz üst şeridinde gösterilen tek bir kur. */
export interface TickerRate {
  currency: string;
  /** 1 birim döviz kaç baz para birimi eder; tanımlı değilse null. */
  rate: number | null;
  /** Kurun geçerli olduğu an (ISO); yoksa null. */
  asOf: string | null;
  /** 'api' (webden çekildi) veya 'manual' (elle girildi). */
  source: string | null;
}

export interface CurrencyTicker {
  baseCurrency: string;
  rates: TickerRate[];
}

/** Sürekli gösterilecek kurlar (varsayılan USD, EUR). */
export async function fetchCurrencyTicker(
  quotes?: string[],
): Promise<CurrencyTicker> {
  const { data } = await api.get<CurrencyTicker>('/exchange-rates/ticker', {
    params: quotes?.length ? { quotes: quotes.join(',') } : undefined,
  });
  return data;
}

/** Kurları webden şimdi çeker (zamanlanmışı beklemeden). */
export async function syncCurrencyRates(): Promise<{ updated: number }> {
  const { data } = await api.post<{ updated: number }>('/exchange-rates/sync');
  return data;
}

/** İşletmenin döviz tercihleri ve kurlar (1 birim = kaç TRY). */
export interface CurrencySettings {
  main: string;
  currencies: string[];
  /** Müşteri belgelerinde tutarın karşılığı (≈) yazılsın mı. */
  showEquivalent: boolean;
  base: string;
  rates: { currency: string; rate: number | null; auto: number | null; own: number | null; asOf: string | null }[];
}

export async function fetchCurrencySettings(): Promise<CurrencySettings> {
  const { data } = await api.get<CurrencySettings>('/settings/currency');
  return data;
}

export async function updateCurrencySettings(input: {
  main?: string;
  currencies?: string[];
  showEquivalent?: boolean;
  /** `rate: null`: otomatik kura dön. */
  rates?: { currency: string; rate: number | null }[];
}): Promise<CurrencySettings> {
  const { data } = await api.put<CurrencySettings>('/settings/currency', input);
  return data;
}

/** Bir günün kurları (geçmiş tarihli tahsilat için). */
export async function fetchDayRates(date: string): Promise<Record<string, number>> {
  const { data } = await api.get<Record<string, number>>('/settings/currency/rates', { params: { date } });
  return data;
}
