import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { downloadFile, openPdf } from '../../api/documents.api';
import { fetchComparison, type ComparisonMetric, type ComparisonPeriod, type ComparisonQuery, type ComparisonReport, type MoverRow } from '../../api/reports.api';
import { DateRangeFilter, type DateRange } from '../../components/ui/DateRangeFilter';
import { formatMoney, formatNumber } from '../../lib/format';
import { useMoney } from '../../hooks/useMoney';
import { ReportUnit, useReportMoney } from './reportUnit';
import { TrendChart } from './TrendChart';

const PERIODS: [ComparisonPeriod, string][] = [
  ['week', 'Bu hafta'],
  ['month', 'Bu ay'],
  ['year', 'Bu yıl'],
  ['custom', 'Tarih seç'],
];

/** Kalemin yazısı: adet ya da rapor birimindeki tutar. */
function useValue() {
  const formatMoney = useReportMoney();
  const value = (n: number, kind: ComparisonMetric['kind']) => (kind === 'count' ? formatNumber(n, 0) : formatMoney(n));
  return { value, signed: (n: number, kind: ComparisonMetric['kind'] = 'money') => `${n > 0 ? '+' : ''}${value(n, kind)}` };
}
const tone = (good: boolean | null) =>
  good == null ? 'text-slate-500' : good ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400';

function Change({ m }: { m: Pick<ComparisonMetric, 'diff' | 'pct' | 'lowerIsBetter'> }) {
  const good = m.diff === 0 ? null : m.diff > 0 !== m.lowerIsBetter;
  return (
    <span className={`whitespace-nowrap font-semibold tabular-nums ${tone(good)}`}>
      {m.diff > 0 ? '▲' : m.diff < 0 ? '▼' : '='} {m.pct == null ? (m.diff === 0 ? '' : 'yeni') : `%${formatNumber(Math.abs(m.pct), 1)}`}
    </span>
  );
}

function MetricTable({ r }: { r: ComparisonReport }) {
  const { value, signed } = useValue();
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs tabular-nums sm:text-sm">
        <thead className="text-xs text-slate-500">
          <tr className="align-bottom">
            <th className="py-1.5 pr-2 text-left font-medium">Kalem</th>
            <th className="px-1.5 py-1.5 text-right font-medium">{r.current.label}</th>
            <th className="px-1.5 py-1.5 text-right font-medium">{r.previous.label}</th>
            <th className="py-1.5 pl-1.5 text-right font-medium">Fark</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
          {r.metrics.map((m) => (
            <tr key={m.key} className={m.key === 'revenue' || m.key === 'netProfit' ? 'font-semibold' : ''}>
              <td className="py-2 pr-2">{m.label}</td>
              <td className="whitespace-nowrap px-1.5 py-2 text-right">{value(m.current, m.kind)}</td>
              <td className="whitespace-nowrap px-1.5 py-2 text-right text-slate-500">{value(m.previous, m.kind)}</td>
              <td className="py-2 pl-1.5 text-right">
                <Change m={m} />
                <span className="block whitespace-nowrap text-xs font-normal text-slate-500">{signed(m.diff, m.kind)}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Bütün aylar (ya da haftalar) alt alta; satıra dokununca o dönem açılır. */
function PeriodTable({ r, onPick }: { r: ComparisonReport; onPick: (date: string) => void }) {
  const formatMoney = useReportMoney();
  const { points, total, unit } = r.trend;
  const cells = ['revenue', 'materialCost', 'expenses', 'netProfit', 'payments'] as const;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs tabular-nums sm:text-sm">
        <thead className="text-xs text-slate-500">
          <tr>
            <th className="sticky left-0 bg-white py-1.5 pr-2 text-left font-medium dark:bg-slate-800">{unit === 'week' ? 'Hafta' : 'Ay'}</th>
            {['Ciro', 'Maliyet', 'Gider', 'Net kâr', 'Tahsilat', 'İş'].map((h) => (
              <th key={h} className="px-2 py-1.5 text-right font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
          {[...points].reverse().map((p) => (
            <tr key={p.from} className={r.current.from === p.from ? 'bg-indigo-50 dark:bg-indigo-950' : ''}>
              <td className={`sticky left-0 whitespace-nowrap py-1 pr-2 ${r.current.from === p.from ? 'bg-indigo-50 dark:bg-indigo-950' : 'bg-white dark:bg-slate-800'}`}>
                <button type="button" className="py-1 text-left text-indigo-600 hover:underline dark:text-indigo-400" onClick={() => onPick(p.from)}>
                  {p.title}
                </button>
              </td>
              {cells.map((c) => (
                <td key={c} className={`whitespace-nowrap px-2 py-1 text-right ${p[c] < 0 ? 'text-red-600 dark:text-red-400' : ''}`}>
                  {formatMoney(p[c])}
                </td>
              ))}
              <td className="px-2 py-1 text-right">{formatNumber(p.jobs, 0)}</td>
            </tr>
          ))}
          <tr className="font-semibold">
            <td className="sticky left-0 bg-white py-2 pr-2 dark:bg-slate-800">Toplam</td>
            {cells.map((c) => (
              <td key={c} className="whitespace-nowrap px-2 py-2 text-right">
                {formatMoney(total[c])}
              </td>
            ))}
            <td className="px-2 py-2 text-right">{formatNumber(total.jobs, 0)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function Movers({ title, rows }: { title: string; rows: MoverRow[] }) {
  const formatMoney = useReportMoney();
  const { signed } = useValue();
  return (
    <div className="min-w-0 space-y-1.5">
      <h4 className="text-xs font-semibold text-slate-500">{title}</h4>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">Değişen yok.</p>
      ) : (
        <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-700">
          {rows.map((m) => (
            <li key={m.key} className="py-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 truncate" title={m.name}>
                  {m.name}
                </span>
                <span className={`shrink-0 font-semibold tabular-nums ${tone(m.diff > 0)}`}>
                  {m.diff > 0 ? '▲' : '▼'} {signed(m.diff)}
                </span>
              </div>
              <p className="text-xs tabular-nums text-slate-500">
                {formatMoney(m.previous)} → {formatMoney(m.current)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** 📅 Dönem karşılaştırması: hafta, ay, yıl ya da seçilen aralık bir öncekiyle; aylar arasında gezilir. */
export function ComparisonPanel() {
  const [period, setPeriod] = useState<ComparisonPeriod>('month');
  const [date, setDate] = useState<string>();
  const [range, setRange] = useState<DateRange>({});
  const { view } = useMoney();
  const query: ComparisonQuery = { ...(period === 'custom' ? { period, from: range.from, to: range.to } : { period, date }), currency: view };
  const waiting = period === 'custom' && !range.from;
  const { data: r, isError, isFetching } = useQuery({
    queryKey: ['comparison', query],
    queryFn: () => fetchComparison(query),
    enabled: !waiting,
    placeholderData: keepPreviousData,
  });
  const params = new URLSearchParams(Object.entries(query).filter((e): e is [string, string] => !!e[1])).toString();
  const pick = (p: ComparisonPeriod, d?: string) => {
    setPeriod(p);
    setDate(d);
  };

  return (
    <section className="card space-y-4" aria-label="Dönem karşılaştırması" aria-busy={isFetching}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">📅 Dönem karşılaştırması</h2>
        <div className="flex gap-2">
          <button className="btn-secondary btn-sm" disabled={waiting} onClick={() => openPdf(`/reports/comparison/print?${params}`)}>
            🖨 Yazdır / PDF
          </button>
          <button className="btn-secondary btn-sm" disabled={waiting} onClick={() => downloadFile(`/reports/comparison.xlsx?${params}`, 'karsilastirma.xlsx')}>
            ⬇ Excel
          </button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Dönem">
          {PERIODS.map(([p, label]) => (
            <button key={p} type="button" aria-pressed={period === p} className={`${period === p ? 'btn-primary' : 'btn-secondary'} btn-sm`} onClick={() => pick(p)}>
              {label}
            </button>
          ))}
        </div>
        {period !== 'custom' && r && r.period === period && (
          <div className="flex items-center gap-1">
            <button type="button" className="btn-secondary btn-sm" aria-label="Önceki dönem" disabled={!r.prevDate} onClick={() => setDate(r.prevDate ?? undefined)}>
              ‹
            </button>
            <span className="min-w-[8.5rem] text-center text-sm font-semibold" aria-live="polite">
              {r.current.label}
            </span>
            <button type="button" className="btn-secondary btn-sm" aria-label="Sonraki dönem" disabled={!r.nextDate} onClick={() => setDate(r.nextDate ?? undefined)}>
              ›
            </button>
          </div>
        )}
      </div>
      {period === 'custom' && <DateRangeFilter value={range} onChange={setRange} hint="Seçilen günler, kendinden önceki aynı sayıda günle karşılaştırılır." />}
      {waiting ? (
        <p className="text-sm text-slate-500">Karşılaştırmak için başlangıç günü seçin.</p>
      ) : isError ? (
        <p className="text-sm text-slate-500">Karşılaştırma yüklenemedi.</p>
      ) : !r ? (
        <p className="text-sm text-slate-500">Hesaplanıyor…</p>
      ) : (
        <ReportUnit value={r.currency ?? 'TRY'}>
          {r.partial && <p className="text-xs text-slate-500">Dönem sürüyor: önceki dönemin aynı günleriyle karşılaştırılıyor.</p>}
          <div className="grid gap-5 xl:grid-cols-2">
            <div className="min-w-0 space-y-2">
              <MetricTable r={r} />
              {(r.unknownCost.current > 0 || r.unknownCost.previous > 0) && (
                <p className="text-xs text-slate-500">
                  Alış maliyeti bilinmeyen satış ciroya girer, kâra katılmaz: {formatMoney(r.unknownCost.current, r.currency)} (önceki{' '}
                  {formatMoney(r.unknownCost.previous, r.currency)}).
                </p>
              )}
            </div>
            <div className="min-w-0 space-y-2">
              <h3 className="text-sm font-semibold">{r.trend.unit === 'week' ? 'Haftalara göre' : 'Aylara göre'}</h3>
              <TrendChart points={r.trend.points} unit={r.trend.unit} />
            </div>
          </div>
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">{r.trend.unit === 'week' ? 'Bütün haftalar' : 'Bütün aylar'}</h3>
            <PeriodTable r={r} onPick={(d) => pick(r.trend.unit, d)} />
          </div>
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Değişenler (ciro)</h3>
            <div className="grid gap-5 md:grid-cols-3">
              <Movers title="Müşteriler" rows={r.movers.customers} />
              <Movers title="Malzemeler" rows={r.movers.materials} />
              <Movers title="İşlemeler" rows={r.movers.processes} />
            </div>
          </div>
        </ReportUnit>
      )}
    </section>
  );
}
