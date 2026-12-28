import { useDeferredValue } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchSuggestedDay } from '../../api/quotes.api';
import { useMachines } from '../../hooks/useReferenceData';
import { daysAgoIso, formatDate, todayIso } from '../../lib/format';
import { dayWord, quoteWork } from '../../lib/machineLoad';

const QUICK: [string, number][] = [
  ['Bugün', 0],
  ['Yarın', 1],
  ['3 gün sonra', 3],
  ['1 hafta sonra', 7],
];

/** Teklif formunda söz verilen teslim günü: işlere geçer, müşteri görmez. */
export function QuotePromisedField({
  value,
  onChange,
  items,
  machineId,
  perLine,
}: {
  value: string;
  onChange: (day: string) => void;
  items: Parameters<typeof quoteWork>[0];
  machineId: string | null;
  perLine: boolean;
}) {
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
      <SuggestedDayButton value={value} onChange={onChange} items={items} machineId={machineId} perLine={perLine} />
      <p className="text-xs text-slate-500">Boş bırakılabilir. Teklif işe dönünce kuyruktaki işlerine geçer; müşteri görmez.</p>
    </div>
  );
}

/** "Önerilen: perşembe": makinenin önündeki işe bakar, dokununca yazılır. Makinenin günlük saati yazılmadıysa görünmez. */
function SuggestedDayButton({ value, onChange, items, machineId, perLine }: Parameters<typeof QuotePromisedField>[0]) {
  const { data: machines = [] } = useMachines();
  const { work, unknown } = quoteWork(items, machineId, perLine, machines);
  const asked = useDeferredValue(work);
  const { data } = useQuery({
    queryKey: ['queue', 'suggested-day', asked],
    queryFn: () => fetchSuggestedDay(asked),
    enabled: !!asked,
    placeholderData: (prev) => prev,
  });
  if (!work || !data?.day) return null;
  const day = data.day;
  const missing = unknown + data.unknownJobs;
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
      <button type="button" className="btn-secondary btn-sm" aria-pressed={value === day} onClick={() => onChange(day)}>
        💡 Önerilen: {dayWord(day, todayIso())} ({formatDate(day)})
      </button>
      <span>
        {data.machineName} kuyruğuna göre, bir gün payla
        {missing > 0 && ` · ${missing} işin süresi bilinmiyor, daha geç bitebilir`}
      </span>
    </p>
  );
}
