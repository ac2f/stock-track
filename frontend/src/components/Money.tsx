import { useMoney } from '../hooks/useMoney';
import { balancesText, currencyName, currencySymbol, sortCurrencies, type Balances } from '../lib/money';

/** Tutarın görüntüleme birimindeki karşılığı ("≈ $100,00"); aynı birimdeyse hiçbir şey çizmez. */
export function Approx({ amount, currency, className = '' }: { amount: number | string | null | undefined; currency?: string | null; className?: string }) {
  const text = useMoney().approx(amount, currency);
  return text ? <span className={`whitespace-nowrap text-xs font-normal tabular-nums text-slate-500 dark:text-slate-400 ${className}`}>{text}</span> : null;
}

/** Bütün birimlerdeki bakiye ve altında tek birimdeki toplamı. */
export function BalanceText({ balances, className = '' }: { balances: Balances; className?: string }) {
  const { approxTotal } = useMoney();
  const total = approxTotal(balances);
  return (
    <span className={`inline-block align-top ${className}`}>
      {balancesText(balances)}
      {total && <span className="block text-xs font-normal tabular-nums text-slate-500 dark:text-slate-400">{total}</span>}
    </span>
  );
}

/** Para birimi seçimi: işletmenin kullandığı birimler (kayıttaki birim listede yoksa o da). */
export function CurrencySelect({
  value,
  onChange,
  className = 'input',
  disabled,
  label = 'Para birimi',
}: {
  value: string;
  onChange: (c: string) => void;
  className?: string;
  disabled?: boolean;
  label?: string;
}) {
  const { currencies } = useMoney();
  const list = currencies.includes(value) ? currencies : sortCurrencies([...currencies, value]);
  return (
    <select className={className} value={value} disabled={disabled} aria-label={label} onChange={(e) => onChange(e.target.value)}>
      {list.map((c) => (
        <option key={c} value={c}>
          {currencySymbol(c)} {c}
        </option>
      ))}
    </select>
  );
}

/** Kur şeridinin yanındaki ₺ / $ / € seçimi: ekranlar hangi birimde karşılık göstersin. */
export function ViewCurrencyToggle({ className = '', compact = false }: { className?: string; compact?: boolean }) {
  const { viewable, view, setView } = useMoney();
  if (viewable.length < 2) return null;
  // Telefonda tek düğme: dokundukça sıradaki birime geçer.
  if (compact) {
    const next = viewable[(viewable.indexOf(view) + 1) % viewable.length];
    return (
      <button
        type="button"
        onClick={() => setView(next)}
        aria-label={`Tutarlar ${currencyName(view)} olarak gösteriliyor; ${currencyName(next)} için dokunun`}
        className={`flex h-10 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-base font-bold text-blue-700 dark:bg-slate-800 dark:text-blue-300 ${className}`}
      >
        {currencySymbol(view)}
      </button>
    );
  }
  return (
    <div className={`inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800 ${className}`} role="group" aria-label="Tutarları görüntüleme birimi">
      {viewable.map((c) => (
        <button
          key={c}
          type="button"
          aria-pressed={c === view}
          title={`Karşılıkları ve raporları ${currencyName(c)} olarak göster (kayıtlar değişmez)`}
          onClick={() => setView(c)}
          className={`min-w-[1.75rem] rounded-md px-1.5 py-0.5 text-xs font-semibold ${
            c === view ? 'bg-white text-blue-700 shadow-sm dark:bg-slate-600 dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:text-slate-300'
          }`}
        >
          {currencySymbol(c)}
        </button>
      ))}
    </div>
  );
}
