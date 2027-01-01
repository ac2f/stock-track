import { createContext, useContext, useMemo, useState } from 'react';
import { CurrencySelect } from '../../components/Money';
import { useMoney } from '../../hooks/useMoney';
import type { ServiceCatalog } from '../../api/services.api';
import type { CutPricing } from '../../api/settings.api';
import { formatMoney } from '../../lib/format';
import { currencySymbol, LEDGER_CURRENCY } from '../../lib/money';

/** Çevrilen birim fiyat: 1'in altındakiler dört, diğerleri iki haneli. */
export const roundPrice = (n: number): number => {
  const k = Math.abs(n) < 1 ? 10_000 : 100;
  return Math.round((n + Number.EPSILON) * k) / k;
};

export interface QuoteMoney {
  /** Teklifin birimi. */
  currency: string;
  /** 1 birim kaç ₺; bilinmiyorsa null (fiyat önerilemez). */
  rate: number | null;
  format: (n: number) => string;
  /** Birim fiyat yazısı: kuruşun altı da görünür. */
  unit: (n: number | string | null | undefined) => string;
  /** ₺ tutulan fiyat (liste, katalog, ücret) → teklifin birimi. */
  fromBase: (n: number) => number;
  /** Teklifin birimi → ₺ (alış maliyetiyle karşılaştırmak için). */
  toBase: (n: number) => number;
}

export function quoteMoney(currency: string, rate: number | null): QuoteMoney {
  const same = currency === LEDGER_CURRENCY;
  return {
    currency,
    rate: same ? 1 : rate,
    format: (n) => formatMoney(n, currency),
    unit: (n) => formatMoney(n ?? 0, currency, 4),
    fromBase: (n) => (same ? n : rate ? roundPrice(n / rate) : 0),
    toBase: (n) => (same ? n : n * (rate ?? 0)),
  };
}

const Ctx = createContext<QuoteMoney>(quoteMoney(LEDGER_CURRENCY, 1));
export const QuoteMoneyProvider = Ctx.Provider;
/** Teklif formunun birimi ve kuru. */
export const useQuoteMoney = () => useContext(Ctx);

export function useQuoteCurrency(saved?: string) {
  const { main, rates } = useMoney();
  const [picked, setCurrency] = useState<string | undefined>(saved);
  const currency = picked ?? main;
  const rate = rates[currency] ?? null;
  return { qm: useMemo(() => quoteMoney(currency, rate), [currency, rate]), rates, setCurrency };
}

/** Kataloğun ₺ fiyatları ve sabit indirimleri teklifin biriminde. */
export function catalogIn(c: ServiceCatalog | undefined, qm: QuoteMoney): ServiceCatalog | undefined {
  if (!c || qm.currency === LEDGER_CURRENCY) return c;
  return {
    groups: c.groups.map((g) => ({
      ...g,
      types: g.types.map((t) => ({ ...t, tiers: t.tiers.map((x) => ({ ...x, price: qm.fromBase(Number(x.price)), currency: qm.currency })) })),
    })),
    bundles: c.bundles.map((b) => (b.discountKind === 'fixed' ? { ...b, discountValue: qm.fromBase(Number(b.discountValue)) } : b)),
  };
}

export function cutPricingIn(p: CutPricing | undefined, qm: QuoteMoney): CutPricing | undefined {
  if (!p || qm.currency === LEDGER_CURRENCY) return p;
  const of = (n: number) => (n ? qm.fromBase(Number(n)) : n);
  return { ...p, hourlyRate: of(p.hourlyRate), areaRate: of(p.areaRate), meterRate: of(p.meterRate), pieceRate: of(p.pieceRate), currency: qm.currency };
}

/**
 * Teklifin para birimi. Fiyat yazılmışken birim değişirse ne yapılacağı sorulur: fiyatlar kurla çevrilir ya da
 * rakamlar aynı kalır. İşletme tek birim kullanıyorsa görünmez.
 */
export function QuoteCurrencyField({
  hasPrices,
  onChange,
}: {
  hasPrices: boolean;
  /** `factor`: fiyatların çarpılacağı sayı; rakamlar aynı kalacaksa 1. */
  onChange: (currency: string, factor: number) => void;
}) {
  const { currencies, rates } = useMoney();
  const { currency, rate } = useQuoteMoney();
  const [next, setNext] = useState<string | null>(null);
  if (currencies.length < 2 && currencies.includes(currency)) return null;
  const from = rates[currency];
  const to = next ? rates[next] : undefined;
  const pick = (c: string) => {
    if (c === currency) return setNext(null);
    if (hasPrices) setNext(c);
    else onChange(c, 1);
  };
  const apply = (factor: number) => {
    onChange(next!, factor);
    setNext(null);
  };
  const line = (c: string) => `1 ${currencySymbol(c)} = ${formatMoney(rates[c], LEDGER_CURRENCY, 4)}`;
  return (
    <div className="space-y-2">
      <label className="block">
        <span className="label">Para birimi</span>
        <span className="flex flex-wrap items-center gap-2">
          <CurrencySelect className="input !w-28" label="Teklifin para birimi" value={next ?? currency} onChange={pick} />
          {currency !== LEDGER_CURRENCY && !next && (
            <span className="text-xs tabular-nums text-slate-500">{rate ? line(currency) : `${currency} kuru yok: fiyat önerilemez, kayıtta da kur gerekir (Ayarlar → Döviz)`}</span>
          )}
        </span>
      </label>
      {next && (
        <div role="alertdialog" aria-label="Yazılı fiyatlar ne olsun" className="space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-2 text-sm text-blue-900 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-200">
          <p>
            Yazdığınız fiyatlar {currencySymbol(next)} biriminde nasıl olsun?
            {from && to ? <span className="block text-xs tabular-nums">{[currency, next].filter((c) => c !== LEDGER_CURRENCY).map(line).join(' · ')}</span> : <span className="block text-xs">Kur bilinmediği için çevrilemez.</span>}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-primary btn-sm" disabled={!from || !to} onClick={() => apply(from / to!)}>
              Fiyatları kurla çevir
            </button>
            <button type="button" className="btn-secondary btn-sm" onClick={() => apply(1)}>
              Rakamları aynı bırak
            </button>
            <button type="button" className="btn-ghost btn-sm" onClick={() => setNext(null)}>
              Vazgeç
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
