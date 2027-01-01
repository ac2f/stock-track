import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { fetchWaste, type WasteRanking, type WasteTotals } from '../../api/reports.api';
import { Approx } from '../../components/Money';
import { formatDate, formatMoney, formatNumber } from '../../lib/format';

const m2 = (n: number) => `${formatNumber(n, 2)} m²`;

/** Firenin parası; alış fiyatı hiç bilinmiyorsa null. */
const costOf = (t: WasteTotals) => (t.wasteM2 - t.unknownCostM2 > 0.005 || t.wasteM2 === 0 ? formatMoney(t.wasteCost) : null);

function RankList<T extends WasteTotals>({
  title,
  data,
  more,
  render,
}: {
  title: string;
  data: WasteRanking<T>;
  more: string;
  render: (row: T) => { key: string; name: ReactNode; detail: string };
}) {
  const max = data.rows[0]?.wasteM2 || 1;
  return (
    <div className="min-w-0">
      <h3 className="mb-1 text-sm font-semibold text-slate-600 dark:text-slate-300">{title}</h3>
      <ol className="divide-y divide-slate-100 dark:divide-slate-800">
        {data.rows.map((row, i) => {
          const r = render(row);
          return (
            <li key={`${r.key}-${i}`} className="py-2 text-sm">
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0 break-words font-medium">{r.name}</span>
                <span className="shrink-0 text-right font-semibold tabular-nums">{m2(row.wasteM2)}</span>
              </div>
              <div className="flex items-start justify-between gap-3 text-xs text-slate-500">
                <span className="min-w-0">{r.detail}</span>
                <span className="shrink-0 text-right tabular-nums">
                  {costOf(row) ?? 'alış fiyatı yok'}
                  {costOf(row) && <Approx amount={row.wasteCost} className="block" />}
                </span>
              </div>
              <div className="mt-1 h-1 rounded-full bg-slate-100 dark:bg-slate-800" aria-hidden="true">
                <div className="h-1 rounded-full bg-amber-500" style={{ width: `${Math.max(2, (row.wasteM2 / max) * 100)}%` }} />
              </div>
            </li>
          );
        })}
      </ol>
      {data.moreCount > 0 && (
        <p className="pt-1 text-xs text-slate-500">
          ve {data.moreCount} {more} daha: {m2(data.moreM2)}
        </p>
      )}
    </div>
  );
}

/**
 * ♻️ Fire: dönemde kendi tabakalarınızdan stoktan düşen, satılan ya da işlenen ve boşa giden alan.
 * Kârdan düşülmez, yalnız gösterilir.
 */
export function WastePanel({ range }: { range: { from?: string; to?: string } }) {
  const [open, setOpen] = useState(true);
  const { data, isLoading, isError } = useQuery({
    queryKey: ['waste', range.from ?? '', range.to ?? ''],
    queryFn: () => fetchWaste(range),
    enabled: open,
  });
  const t = data?.totals;
  const stat = (label: string, value: string, tone = '') => (
    <div className="st-spotlight rounded-xl border border-slate-200 p-3 dark:border-slate-700">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`text-lg font-bold tabular-nums ${tone}`}>{value}</p>
    </div>
  );
  const wasteTone = t && t.wasteM2 > 0 ? 'text-amber-700 dark:text-amber-400' : '';
  return (
    <section className="card space-y-4" aria-label="Fire">
      <button type="button" className="flex w-full items-center justify-between text-left" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <h2 className="font-semibold">♻️ Fire</h2>
        <span className="text-sm text-indigo-600">{open ? 'Gizle' : 'Göster'}</span>
      </button>
      {open &&
        (isLoading ? (
          <p className="text-sm text-slate-500">Hesaplanıyor…</p>
        ) : isError || !data || !t ? (
          <p className="text-sm text-slate-500">Fire hesabı yüklenemedi.</p>
        ) : t.cuts === 0 ? (
          <p className="text-sm text-slate-500">Bu dönemde kendi tabakanızdan kesim yok.</p>
        ) : (
          <>
            <div className={`grid grid-cols-2 gap-2 ${t.offcutM2 > 0 ? 'lg:grid-cols-5' : 'lg:grid-cols-4'}`}>
              {stat('Stoktan düşen', m2(t.removedM2))}
              {stat('Satılan ya da işlenen', m2(t.usedM2))}
              {t.offcutM2 > 0 && stat('Stoğa geri eklenen', m2(t.offcutM2))}
              {stat(`Boşa giden${t.wastePct != null ? ` · %${formatNumber(t.wastePct, 1)}` : ''}`, m2(t.wasteM2), wasteTone)}
              {stat('Boşa gidenin parası', costOf(t) ?? '—', wasteTone)}
            </div>
            {t.unknownCostM2 > 0 && (
              <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
                {m2(t.unknownCostM2)} firenin alış fiyatı bilinmiyor (satın alma kaydı yok); parası hesaba katılmadı.
              </p>
            )}
            {data.materials.rows.length > 0 && (
              <div className="grid gap-x-8 gap-y-4 lg:grid-cols-2">
                <RankList
                  title="En çok fire veren malzemeler"
                  data={data.materials}
                  more="malzeme"
                  render={(r) => ({
                    key: r.name,
                    name: r.name,
                    detail: `${formatNumber(r.cuts, 0)} kesim, düşen ${m2(r.removedM2)}${r.wastePct != null ? `, %${formatNumber(r.wastePct, 1)} fire` : ''}`,
                  })}
                />
                <RankList
                  title="En çok fire veren işler"
                  data={data.jobs}
                  more="kesim"
                  render={(r) => ({
                    key: r.refId,
                    name:
                      r.kind === 'job' ? (
                        <Link className="text-blue-700 hover:underline dark:text-blue-300" to={`/is/${r.refId}`}>
                          {r.name}
                        </Link>
                      ) : (
                        r.name
                      ),
                    detail: [r.kind === 'job' ? 'İş' : 'Satış', r.customerName, formatDate(r.day), `düşen ${m2(r.removedM2)}`]
                      .filter(Boolean)
                      .join(' · '),
                  })}
                />
              </div>
            )}
            <p className="text-xs text-slate-500">
              Yalnız kendi tabakalarınız; para son alış fiyatıyla. Kârdan düşülmez. İş bitirirken stoğa eklediğiniz kalan parça fire
              sayılmaz; "tabakanın tamamı kullanıldı" seçili kalemde artan kısım fire sayılır.
            </p>
          </>
        ))}
    </section>
  );
}
