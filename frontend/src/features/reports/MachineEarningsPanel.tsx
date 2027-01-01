import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchMachineEarnings, type MachineEarningRow } from '../../api/reports.api';
import { useReportMoney } from './reportUnit';
import { useMoney } from '../../hooks/useMoney';

type Figures = Omit<MachineEarningRow, 'machineId' | 'name'>;

/** Toplam kazançtaki pay (%); kazanç yoksa boş. */
export function earningShare(earning: number, total: number): number | null {
  return total > 0 && earning > 0 ? Math.round((earning / total) * 1000) / 10 : null;
}

const columnsOf = (formatMoney: (n: number) => string): { label: string; get: (f: Figures) => string; note?: (f: Figures) => string | null }[] => [
  { label: 'Teklif', get: (f) => String(f.quotes) },
  { label: 'İşleme / hizmet', get: (f) => formatMoney(f.processing) },
  {
    label: 'Malzeme satışı',
    get: (f) => formatMoney(f.sales),
    // Kazanç sütunu satırda da toplansın: maliyeti bilinmeyen satış kazanca katılmaz.
    note: (f) => (f.unknownCostRevenue > 0 ? `${formatMoney(f.unknownCostRevenue)} maliyetsiz` : null),
  },
  { label: 'Malzeme maliyeti', get: (f) => (f.materialCost > 0 ? `−${formatMoney(f.materialCost)}` : formatMoney(0)) },
];

function Earning({ value, share }: { value: number; share: number | null }) {
  const formatMoney = useReportMoney();
  return (
    <>
      <span className={`font-semibold ${value < 0 ? 'text-red-600' : 'text-emerald-700 dark:text-emerald-400'}`}>
        {formatMoney(value)}
      </span>
      {share != null && <span className="block text-xs text-slate-500">payı %{share.toLocaleString('tr-TR')}</span>}
    </>
  );
}

/**
 * 🛠️ Makine kazancı: dönemde cariye yansıyan işler ve malzeme satışları, teklifte (ya da kalemde) seçilen makineye göre.
 */
export function MachineEarningsPanel({ range }: { range: { from?: string; to?: string } }) {
  const [open, setOpen] = useState(true);
  const formatMoney = useReportMoney();
  const COLUMNS = columnsOf(formatMoney);
  const { view } = useMoney();
  const { data, isLoading, isError } = useQuery({
    queryKey: ['machine-earnings', range.from ?? '', range.to ?? '', view],
    queryFn: () => fetchMachineEarnings({ ...range, currency: view }),
    enabled: open,
  });
  const rows = data ? [...data.machines, ...(data.unassigned ? [data.unassigned] : [])] : [];
  const total = data?.totals.earning ?? 0;
  return (
    <section className="card space-y-4" aria-label="Makine kazancı">
      <button type="button" className="flex w-full items-center justify-between text-left" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <h2 className="font-semibold">🛠️ Makine kazancı</h2>
        <span className="text-sm text-indigo-600">{open ? 'Gizle' : 'Göster'}</span>
      </button>
      {open &&
        (isLoading ? (
          <p className="text-sm text-slate-500">Hesaplanıyor…</p>
        ) : isError || !data ? (
          <p className="text-sm text-slate-500">Makine kazancı yüklenemedi.</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-slate-500">Bu dönemde cariye yansıyan iş ya da satış yok.</p>
        ) : (
          <>
            {/* Geniş ekran: tablo */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-700">
                    <th className="py-2 pr-3 text-left font-medium">Makine</th>
                    {COLUMNS.map((c) => (
                      <th key={c.label} className="px-3 py-2 text-right font-medium">
                        {c.label}
                      </th>
                    ))}
                    <th className="py-2 pl-3 text-right font-medium">Kazanç</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {rows.map((r) => (
                    <tr key={r.machineId ?? '-'} className="border-b border-slate-100 dark:border-slate-800">
                      <td className={`py-2 pr-3 ${r.machineId ? 'font-medium' : 'italic text-slate-500'}`}>{r.name}</td>
                      {COLUMNS.map((c) => (
                        <td key={c.label} className="px-3 py-2 text-right">
                          {c.get(r)}
                          {c.note?.(r) && <span className="block text-xs text-amber-700 dark:text-amber-300">{c.note(r)}</span>}
                        </td>
                      ))}
                      <td className="py-2 pl-3 text-right">
                        <Earning value={r.earning} share={earningShare(r.earning, total)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="tabular-nums">
                  <tr className="font-semibold">
                    <td className="py-2 pr-3">Toplam</td>
                    {COLUMNS.map((c) => (
                      <td key={c.label} className="px-3 py-2 text-right">
                        {c.get(data.totals)}
                      </td>
                    ))}
                    <td className="py-2 pl-3 text-right">
                      <Earning value={total} share={null} />
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
            {/* Telefon: makine başına kart */}
            <ul className="space-y-3 md:hidden">
              {rows.map((r) => (
                <li key={r.machineId ?? '-'} className="rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-700">
                  <div className="flex items-start justify-between gap-2">
                    <span className={`min-w-0 ${r.machineId ? 'font-medium' : 'italic text-slate-500'}`}>{r.name}</span>
                    <span className="shrink-0 text-right tabular-nums">
                      <Earning value={r.earning} share={earningShare(r.earning, total)} />
                    </span>
                  </div>
                  <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs tabular-nums">
                    {COLUMNS.map((c) => (
                      <div key={c.label} className="flex justify-between gap-2">
                        <dt className="text-slate-500">{c.label}</dt>
                        <dd className="text-right">
                          {c.get(r)}
                          {c.note?.(r) && <span className="block text-amber-700 dark:text-amber-300">{c.note(r)}</span>}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </li>
              ))}
            </ul>
            {data.totals.unknownCostRevenue > 0 && (
              <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
                {formatMoney(data.totals.unknownCostRevenue)} tutarındaki satışın alış maliyeti bilinmiyor (satın alma kaydı yok); kazanca sayılmadı.
              </p>
            )}
            <p className="text-xs text-slate-500">
              Yalnız cariye yansıyan tutarlar sayılır: satışlar satış tarihine, işler tamamlanma tarihine göre. Makineye bağlı olmayan
              teklifleri, teklif kartındaki “🛠️ Makine” ile sonradan bağlayabilirsiniz.
            </p>
          </>
        ))}
    </section>
  );
}
