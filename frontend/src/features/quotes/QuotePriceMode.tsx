import type { ReactNode } from 'react';
import { currencySymbol } from '../../lib/money';
import { useQuoteMoney } from './quoteMoney';
import type { VatMode } from '../../lib/vatCalc';
import { formatMoney } from '../../lib/format';
import { NumberInput } from '../../components/ui/NumberInput';
import type { QuoteItem } from '../../types';

const VAT_SUFFIX: Record<VatMode, string> = { none: '', excluded: '+ KDV', included: 'KDV dahil' };

/** Teklifin fiyatı nasıl girilsin: her kaleme ayrı ya da bütün iş için tek toplam. */
export function QuotePriceMode({
  totalOnly,
  onMode,
  value,
  onValue,
  vatMode,
  children,
}: {
  totalOnly: boolean;
  onMode: (totalOnly: boolean) => void;
  value: string;
  onValue: (v: string) => void;
  vatMode: VatMode;
  /** Yanındaki alan (para birimi). */
  children?: ReactNode;
}) {
  const { currency } = useQuoteMoney();
  return (
    <div className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        <div>
          <span className="label">Fiyat</span>
          <div className="flex gap-1 text-sm" role="group" aria-label="Fiyat nasıl girilsin">
            {([false, true] as const).map((v) => (
              <button
                key={String(v)}
                type="button"
                aria-pressed={totalOnly === v}
                className={`min-h-[40px] rounded-lg px-3 font-medium ${
                  totalOnly === v
                    ? 'bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
                onClick={() => totalOnly !== v && onMode(v)}
              >
                {v ? 'Toplam fiyat' : 'Kalem kalem'}
              </button>
            ))}
          </div>
        </div>
        {children}
        {totalOnly && (
          <label className="block min-w-0">
            <span className="label">Toplam ({currencySymbol(currency)})</span>
            <span className="flex items-center gap-2">
              <NumberInput
                money
                className="input !w-44 text-lg font-semibold"
                inputMode="decimal"
                min={0}
                step="any"
                placeholder="örn. 12500"
                value={value}
                onChange={(e) => onValue(e.target.value)}
              />
              {VAT_SUFFIX[vatMode] && <span className="whitespace-nowrap text-sm text-slate-600 dark:text-slate-300">{VAT_SUFFIX[vatMode]}</span>}
            </span>
          </label>
        )}
      </div>
      {totalOnly && (
        <p className="text-xs text-slate-500">
          Kalemlere fiyat yazılmaz. Müşteri teklifte ve ekstrede yalnız içeriği ve toplamı görür. Borç, teklifteki işlerin hepsi bitince tek satır
          olarak yazılır.
        </p>
      )}
    </div>
  );
}

/** Toplamın kalemlere iç dağılımı (kâr raporları bunu kullanır); yalnız işletme sahibine gösterilir. */
export function QuoteTotalSplit({ items, currency }: { items: QuoteItem[]; currency: string }) {
  return (
    <details className="text-xs text-slate-600 dark:text-slate-300">
      <summary className="inline-flex min-h-[32px] cursor-pointer items-center">Kalemlere dağılım (yalnız siz görürsünüz)</summary>
      <ul className="mt-1 max-w-md space-y-0.5">
        {items.map((it) => (
          <li key={it.id} className="flex justify-between gap-3">
            <span className="min-w-0 break-words">{it.displayName || it.itemName || 'Kalem'}</span>
            <span className="shrink-0 tabular-nums">{formatMoney(Number(it.lineTotal), currency)}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
