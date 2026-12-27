import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { fetchWaste } from '../../api/reports.api';
import { formatMoney, formatNumber } from '../../lib/format';

const m2 = (n: number) => `${formatNumber(n, 2)} m²`;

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
  const priced = t ? t.wasteM2 - t.unknownCostM2 > 0.005 || t.wasteM2 === 0 : false;
  return (
    <section className="card space-y-4" aria-label="Fire">
      <button type="button" className="flex w-full items-center justify-between text-left" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <h2 className="font-semibold">♻️ Fire</h2>
        <span className="text-sm text-indigo-600">{open ? 'Gizle' : 'Göster'}</span>
      </button>
      {open &&
        (isLoading ? (
          <p className="text-sm text-slate-500">Hesaplanıyor…</p>
        ) : isError || !t ? (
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
              {stat('Boşa gidenin parası', priced ? formatMoney(t.wasteCost) : '—', wasteTone)}
            </div>
            {t.unknownCostM2 > 0 && (
              <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
                {m2(t.unknownCostM2)} firenin alış fiyatı bilinmiyor (satın alma kaydı yok); parası hesaba katılmadı.
              </p>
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
