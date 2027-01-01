import { formatMoney } from '../../lib/format';
import { priceWithoutVat } from '../../lib/vatCalc';
import { NumberInput } from '../../components/ui/NumberInput';

/** "KDV'li" işaretlenince gelen oran. */
export const DEFAULT_COLLECTION_VAT = 20;

/** Tahsilatın bakiyeden düşecek kısmı: KDV'li ise KDV hariç, değilse tamamı (sunucuyla aynı kural). */
export function ledgerAmountOf(amount: number, vatRate?: number | null): number {
  if (!vatRate || vatRate <= 0 || !(amount > 0)) return amount;
  return priceWithoutVat(amount, Math.min(100, vatRate));
}

/**
 * Tahsilatta "KDV'li" seçeneği: cari KDV hariç işlediği için alınan tutarın yalnız KDV hariç
 * kısmı bakiyeden düşer (1.200 KDV'li %20 → 1.000). `rate` boşsa seçenek kapalıdır.
 */
export function VatIncludedField({
  amount,
  rate,
  onChange,
  currency,
}: {
  currency?: string;
  amount: number;
  rate: number | undefined;
  onChange: (rate: number | undefined) => void;
}) {
  const on = rate !== undefined;
  const net = ledgerAmountOf(amount, rate);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <label className="flex min-h-[36px] cursor-pointer items-center gap-2 font-medium text-slate-700">
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => onChange(e.target.checked ? DEFAULT_COLLECTION_VAT : undefined)}
        />
        KDV&apos;li
      </label>
      {on && (
        <label className="flex items-center gap-1.5 text-slate-600">
          <span>KDV %</span>
          <NumberInput
            className="input !w-20 !py-1"
            inputMode="decimal"
            min={0}
            max={100}
            aria-label="KDV oranı (yüzde)"
            value={rate || ''}
            onChange={(e) => onChange(Math.min(100, Math.max(0, Math.round((Number(e.target.value) || 0) * 100) / 100)))}
          />
        </label>
      )}
      {on && amount > 0 && (
        <span className="w-full text-xs text-slate-500 tabular-nums" aria-live="polite">
          {rate ? (
            <>
              KDV {formatMoney(amount - net, currency)} · bakiyeden düşecek{' '}
              <span className="font-semibold text-slate-800">{formatMoney(net, currency)}</span>
            </>
          ) : (
            'KDV oranını girin; boşsa tutarın tamamı bakiyeden düşer.'
          )}
        </span>
      )}
    </div>
  );
}
