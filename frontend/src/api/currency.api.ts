import { api } from './client';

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
