import { daysAgoIso } from '../../lib/format';

const QUICK: [string, number][] = [
  ['Bugün', 0],
  ['Yarın', 1],
  ['3 gün sonra', 3],
  ['1 hafta sonra', 7],
];

/** Teklif formunda söz verilen teslim günü: işlere geçer, müşteri görmez. */
export function QuotePromisedField({ value, onChange }: { value: string; onChange: (day: string) => void }) {
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-end gap-2">
        <label className="w-44 shrink-0">
          <span className="label">📅 Söz verilen gün</span>
          <input className="input" type="date" value={value} onChange={(e) => onChange(e.target.value)} />
        </label>
        <div className="flex flex-wrap gap-1 pb-0.5 text-xs">
          {QUICK.map(([label, ahead]) => {
            const day = daysAgoIso(-ahead);
            return (
              <button
                key={label}
                type="button"
                aria-pressed={value === day}
                className={`min-h-[36px] rounded-lg px-2.5 font-medium ${
                  value === day
                    ? 'bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
                onClick={() => onChange(day)}
              >
                {label}
              </button>
            );
          })}
          {value && (
            <button type="button" className="btn-ghost btn-sm" onClick={() => onChange('')}>
              Günü kaldır
            </button>
          )}
        </div>
      </div>
      <p className="text-xs text-slate-500">Boş bırakılabilir. Teklif işe dönünce kuyruktaki işlerine geçer; müşteri görmez.</p>
    </div>
  );
}
