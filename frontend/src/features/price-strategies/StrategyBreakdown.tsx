import { formatMoney, formatNumber } from '../../lib/format';
import { inputValueText, isEdited } from '../../lib/lineStrategy';
import type { Quote, StrategyUsedInput } from '../../types';

const SOURCE: Record<StrategyUsedInput['source'], string> = { system: 'sistemden', manual: 'elle girildi', default: 'varsayılan' };

/** Hesabın adım adım dökümü: kullanılan girdiler ve her adımın sonucu. */
export function StrategyBreakdown({ inputs, steps, price, currency }: { inputs: StrategyUsedInput[]; steps: { name: string; value: number }[]; price?: number; currency?: string }) {
  return (
    <div className="space-y-2 text-xs">
      {inputs.length > 0 && (
        <dl className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
          {inputs.map((i) => (
            <div key={i.key} className="flex justify-between gap-2 border-b border-slate-100 py-1 dark:border-slate-700">
              <dt className="min-w-0 break-words text-slate-500">
                {i.name} <span className="text-[11px] text-slate-400">{SOURCE[i.source]}</span>
              </dt>
              <dd className="shrink-0 font-medium">{inputValueText(i)}</dd>
            </div>
          ))}
        </dl>
      )}
      <ol className="space-y-1">
        {steps.map((s, i) => (
          <li key={i} className="flex justify-between gap-2">
            <span className="min-w-0 break-words">
              {i + 1}. {s.name}
            </span>
            <b className="shrink-0 tabular-nums">{formatNumber(s.value, 4)}</b>
          </li>
        ))}
      </ol>
      {price !== undefined && (
        <p className="flex justify-between gap-2 border-t border-slate-200 pt-1 text-sm font-semibold dark:border-slate-600">
          <span>Hesaplanan fiyat</span>
          <span>{formatMoney(price, currency)}</span>
        </p>
      )}
    </div>
  );
}

/** Teklif kartında kullanılan stratejilerin kimlik numaraları; strateji yoksa hiçbir şey görünmez. */
export function QuoteStrategyBadges({ q, onOpen }: { q: Quote; onOpen: () => void }) {
  const used = q.items.filter((i) => i.strategy);
  if (!used.length) return null;
  const codes = [...new Set(used.map((i) => i.strategy!.code))];
  const edited = used.some((i) => i.strategy!.edited);
  return (
    <button type="button" className="badge bg-violet-100 text-violet-800 underline-offset-2 hover:underline dark:bg-violet-900/40 dark:text-violet-200" title="Fiyat stratejisi: hesabın dökümünü aç" onClick={onOpen}>
      🧮 {codes.join(', ')}
      {edited && ' · elle değiştirildi'}
    </button>
  );
}

export function QuoteStrategyDialog({ q, onClose }: { q: Quote; onClose: () => void }) {
  return (
    <div className="animate-fade fixed inset-0 z-[80] flex items-end justify-center bg-slate-900/60 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Fiyat hesabının dökümü" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="flex max-h-[90dvh] w-full max-w-xl flex-col gap-3 rounded-t-2xl bg-white p-4 shadow-2xl sm:rounded-2xl dark:bg-slate-800">
        <div className="flex items-center justify-between gap-2">
          <h2 className="min-w-0 truncate text-sm font-semibold">🧮 {q.quoteNo}: fiyat hesabı</h2>
          <button className="btn-ghost btn-sm" aria-label="Kapat" autoFocus onClick={onClose}>
            ✕
          </button>
        </div>
        <p className="text-xs text-slate-500">Teklif kaydedildiği andaki hesap. Strateji sonradan değişse ya da silinse de burası değişmez; müşteri yalnız kimlik numarasını görür.</p>
        <div className="min-h-0 space-y-3 overflow-y-auto">
          {q.items.map((it, i) =>
            it.strategy ? (
              <section key={it.id ?? i} className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                <p className="text-sm font-semibold">
                  {i + 1}. {it.displayName || it.itemName || 'İşleme'}
                </p>
                <p className="text-xs text-slate-500">
                  {it.strategy.name} · <b>{it.strategy.code}</b>
                </p>
                <StrategyBreakdown inputs={it.strategy.inputs} steps={it.strategy.steps} price={Number(it.strategy.price)} currency={q.currency} />
                {isEdited(Number(it.strategy.price), Number(it.lineTotal)) && (
                  <p className="rounded-lg bg-amber-50 px-2 py-1.5 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                    ✏️ Fiyat elle değiştirildi: kalemin tutarı <b>{formatMoney(it.lineTotal, q.currency)}</b>
                  </p>
                )}
              </section>
            ) : null,
          )}
        </div>
      </div>
    </div>
  );
}
