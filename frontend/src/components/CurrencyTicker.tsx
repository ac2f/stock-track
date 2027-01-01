import { FX_HINT } from '../lib/disclaimer';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { syncCurrencyRates } from '../api/currency.api';
import { useMoney } from '../hooks/useMoney';
import { currencySymbol } from '../lib/money';
import { useAuth } from '../context/AuthContext';

/** Kurun ne kadar eski olduğunu insan diliyle söyler. */
function ageLabel(asOf: string | null): string {
  if (!asOf) return 'kur yok';
  const hours = (Date.now() - new Date(asOf).getTime()) / 3_600_000;
  if (hours < 1) return 'az önce';
  if (hours < 24) return `${Math.round(hours)} saat önce`;
  return `${Math.round(hours / 24)} gün önce`;
}

/**
 * Üst şeritte sürekli görünen döviz kurları (işletmenin kullandığı birimler).
 *
 * Kurlar sunucuda günlük olarak açık bir API'den çekilir; burada yalnızca
 * gösterilir ve 10 dakikada bir tazelenir. İşletme Sahibi kur rozetine
 * tıklayarak anında yeniden çekilmesini isteyebilir.
 */
export function CurrencyTicker({ className = '', compact = false }: { className?: string; compact?: boolean }) {
  const qc = useQueryClient();
  const { hasRole } = useAuth();
  // İşletmenin kullandığı birimler; kendi yazdığı kur varsa o (useMoney 10 dakikada bir tazelenir).
  const { settings } = useMoney();
  const shown = (settings?.rates ?? []).filter((r) => settings!.currencies.includes(r.currency));

  const syncMut = useMutation({
    mutationFn: syncCurrencyRates,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['currency-settings'] });
    },
  });

  if (!shown.length) return null;

  const isOwner = hasRole('owner');
  const stale = (r: (typeof shown)[number]) => r.own == null && (!r.asOf || Date.now() - new Date(r.asOf).getTime() > 48 * 3_600_000);

  return (
    <div
      className={`flex items-center gap-1.5 ${compact ? 'flex-col items-end gap-0.5' : 'flex-wrap'} ${className}`}
      title={
        isOwner
          ? `Kurları şimdi güncellemek için tıklayın. ${FX_HINT}`
          : `Güncel döviz kurları. ${FX_HINT}`
      }
    >
      {shown.map((r) => (
        <button
          key={r.currency}
          type="button"
          disabled={!isOwner || syncMut.isPending}
          onClick={() => isOwner && syncMut.mutate()}
          className={`rounded-lg font-semibold tabular-nums ${compact ? 'px-1.5 py-0.5 text-[11px]' : 'px-2 py-1 text-xs'} ${
            stale(r)
              ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'
              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
          } ${isOwner ? 'hover:bg-slate-200 dark:hover:bg-slate-700' : ''}`}
          title={r.own != null ? `1 ${r.currency} = kendi kurunuz (Ayarlar → Döviz)` : `${r.currency}/${settings!.base} · ${ageLabel(r.asOf)} · ${FX_HINT}`}
        >
          {compact ? currencySymbol(r.currency) : r.currency}{' '}
          {r.rate != null ? (
            <span className="font-bold">
              {r.rate.toLocaleString('tr-TR', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </span>
          ) : (
            <span className="text-slate-400">—</span>
          )}
          {r.own != null && <span aria-label="kendi kurunuz"> ✎</span>}
        </button>
      ))}
      {syncMut.isPending && (
        <span className="text-[10px] text-slate-400">güncelleniyor…</span>
      )}
    </div>
  );
}
