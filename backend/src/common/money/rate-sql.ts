import { LEDGER_CURRENCY } from './currency';

/** SQL içine yazılan değerler yalnız bu biçimlerde olabilir. */
const code = (c: string): string => {
  if (!/^[A-Z]{3}$/.test(c)) throw new Error(`Geçersiz para birimi: ${c}`);
  return c;
};
const uuid = (id: string): string => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error('Geçersiz işletme kimliği');
  return id;
};

/**
 * `at` anında 1 `cur` kaç hesap birimi (TRY) eder; `cur` ve `at` SQL ifadesidir. İşletmenin kendi kuru, yoksa o andaki
 * genel kur, o da yoksa bilinen en eski genel, sonra en eski kendi kuru (CurrencyService.findRate ile aynı kural).
 */
export function rateAtSql(cur: string, at: string, shopId: string): string {
  const global = `SELECT r.rate FROM exchange_rates r WHERE r.base_currency = '${code(LEDGER_CURRENCY)}' AND r.quote_currency = ${cur} AND r.deleted_at IS NULL`;
  return `(CASE WHEN ${cur} = '${LEDGER_CURRENCY}' THEN 1 ELSE COALESCE(
    (SELECT r.rate FROM shop_exchange_rates r WHERE r.shop_id = '${uuid(shopId)}' AND r.currency = ${cur} AND r.deleted_at IS NULL AND r.as_of <= ${at} ORDER BY r.as_of DESC LIMIT 1),
    (${global} AND r.as_of <= ${at} ORDER BY r.as_of DESC LIMIT 1),
    (${global} ORDER BY r.as_of ASC LIMIT 1),
    (SELECT r.rate FROM shop_exchange_rates r WHERE r.shop_id = '${uuid(shopId)}' AND r.currency = ${cur} AND r.deleted_at IS NULL AND r.rate IS NOT NULL ORDER BY r.as_of ASC LIMIT 1)) END)`;
}

/**
 * Geçmiş bir kaydın rapor birimindeki tutarı: kayıt zaten o birimdeyse kendi tutarı, değilse işlem günündeki hesap birimi
 * karşılığı o günün kuruyla. Rapor hesap birimindeyse yalnız `base` (sorgu eskisiyle aynı).
 */
export function reportAmountSql(to: string, x: { currency: string; amount: string; base: string; at: string }, shopId: string): string {
  if (to === LEDGER_CURRENCY) return x.base;
  return `(CASE WHEN ${x.currency} = '${code(to)}' THEN ${x.amount} ELSE (${x.base}) / ${rateAtSql(`'${to}'`, x.at, shopId)} END)`;
}

/** Hesap biriminden rapor birimine bölen: hesap biriminde 1. */
export const reportDivisorSql = (to: string, at: string, shopId: string): string =>
  to === LEDGER_CURRENCY ? '1' : rateAtSql(`'${code(to)}'`, at, shopId);

/** Cari hareketinin rapor birimindeki tutarı: hareketin kendi birimi, işlem günü kuruyla. */
export function reportLedgerSql(to: string, x: { currency: string; amount: string; at: string }, shopId: string): string {
  const base = `${x.amount} * ${rateAtSql(x.currency, x.at, shopId)}`;
  return to === LEDGER_CURRENCY ? `(${base})` : `(CASE WHEN ${x.currency} = '${code(to)}' THEN ${x.amount} ELSE ${base} / ${rateAtSql(`'${to}'`, x.at, shopId)} END)`;
}
