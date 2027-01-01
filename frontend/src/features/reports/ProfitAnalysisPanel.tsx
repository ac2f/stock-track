import { AnimatedNumber } from '../../components/motion/AnimatedNumber';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { fetchProfitAnalysis, type ProfitRow } from '../../api/reports.api';
import { useReportMoney } from './reportUnit';
import { useMoney } from '../../hooks/useMoney';

/** Kâr marjı (%): maliyeti bilinen ciro üzerinden. */
export function marginPct(r: Pick<ProfitRow, 'revenue' | 'unknownCostRevenue' | 'profit'>): number | null {
  const known = r.revenue - r.unknownCostRevenue;
  return known > 0 ? Math.round((r.profit / known) * 1000) / 10 : null;
}

function Bar({ value, max }: { value: number; max: number }) {
  const w = max > 0 ? Math.max(2, Math.round((Math.max(0, value) / max) * 100)) : 0;
  return (
    <div className="h-1.5 w-full rounded bg-slate-100 dark:bg-slate-800" aria-hidden>
      <div className="h-1.5 rounded bg-emerald-500" style={{ width: `${w}%` }} />
    </div>
  );
}

function Table({ title, rows }: { title: string; rows: ProfitRow[] }) {
  const formatMoney = useReportMoney();
  const max = Math.max(0, ...rows.map((r) => r.profit));
  return (
    <div className="min-w-0 space-y-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">Bu dönemde kayıt yok.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => {
            const m = marginPct(r);
            return (
              <li key={r.key} className="text-sm">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 truncate">{r.name}</span>
                  <span className="shrink-0 tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">{formatMoney(r.profit)}</span>
                </div>
                <Bar value={r.profit} max={max} />
                <p className="text-xs text-slate-500 tabular-nums">
                  ciro {formatMoney(r.revenue)} · maliyet {formatMoney(r.cost)}
                  {m != null && ` · marj %${m}`}
                  {!!r.discount && ` · indirim ${formatMoney(r.discount)}`}
                  {r.unknownCostRevenue > 0 && ` · maliyetsiz ${formatMoney(r.unknownCostRevenue)}`}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/**
 * 📈 Kâr analizi: satışların malzeme maliyeti (son alış fiyatından) düşülmüş brüt kârı,
 * tamamlanan işlerin geliri ve giderler; en kârlı müşteriler ve ürün türleri.
 */
export function ProfitAnalysisPanel({ range }: { range: { from?: string; to?: string } }) {
  const [open, setOpen] = useState(true);
  const formatMoney = useReportMoney();
  const { view } = useMoney();
  const { data, isLoading, isError } = useQuery({
    queryKey: ['profit-analysis', range.from ?? '', range.to ?? '', view],
    queryFn: () => fetchProfitAnalysis({ ...range, currency: view }),
    enabled: open,
  });
  const t = data?.totals;
  const stat = (label: string, value: number, tone = '') => (
    <div className="st-spotlight rounded-xl border border-slate-200 p-3 dark:border-slate-700">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`text-lg font-bold tabular-nums ${tone}`}>
        <AnimatedNumber value={value} format={formatMoney} fromZero />
      </p>
    </div>
  );
  return (
    <section className="card space-y-4" aria-label="Kâr analizi">
      <button type="button" className="flex w-full items-center justify-between text-left" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <h2 className="font-semibold">📈 Kâr analizi</h2>
        <span className="text-sm text-indigo-600">{open ? 'Gizle' : 'Göster'}</span>
      </button>
      {open &&
        (isLoading ? (
          <p className="text-sm text-slate-500">Hesaplanıyor…</p>
        ) : isError || !t || !data ? (
          <p className="text-sm text-slate-500">Kâr analizi yüklenemedi.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-3 xl:grid-cols-6">
              {stat('Ciro', t.revenue)}
              {stat('Malzeme maliyeti', t.materialCost)}
              {stat(`Brüt kâr${t.grossMarginPct != null ? ` · %${t.grossMarginPct}` : ''}`, t.grossProfit, 'text-emerald-700 dark:text-emerald-400')}
              {stat('Giderler', t.expenses)}
              {stat('Yapılan indirimler', t.discounts)}
              {stat('Net kâr', t.netProfit, t.netProfit < 0 ? 'text-red-600' : 'text-emerald-700 dark:text-emerald-400')}
            </div>
            {t.unknownCostRevenue > 0 && (
              <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
                {formatMoney(t.unknownCostRevenue)} tutarındaki satışın alış maliyeti bilinmiyor (satın alma kaydı yok); kâra sayılmadı. Satın almaları girdikçe analiz netleşir.
              </p>
            )}
            <div className="grid gap-6 lg:grid-cols-2">
              <Table title="En kârlı müşteriler" rows={data.byCustomer} />
              <Table title="Ürün türü / hizmete göre" rows={data.byCategory} />
            </div>
            <p className="text-xs text-slate-500">
              Satış maliyeti son alış fiyatından; konsinye satışta sahibin payıdır. İşleme/hizmet gelirinde malzeme maliyeti yoktur. Giderler gider kayıtlarından,
              indirimler cari ekstrelerinden (borç kapatma indirimi dahil) gelir.
            </p>
          </>
        ))}
    </section>
  );
}
