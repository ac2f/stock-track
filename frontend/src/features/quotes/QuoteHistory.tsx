import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchQuote, fetchQuoteVersions, type QuoteVersion } from '../../api/quotes.api';
import { Can } from '../../components/Can';
import { Spinner } from '../../components/ui/Loading';
import { formatDate, formatDateTime, formatMoney, formatNumber } from '../../lib/format';
import { UNIT_LABEL } from '../../lib/quoteCalc';
import { apiErrorMessage } from '../../lib/toast';
import type { Quote, QuoteAnswer, QuoteItem } from '../../types';

const ANSWER: Record<QuoteAnswer['decision'], string> = {
  accepted: '✅ Müşteri onayladı',
  rejected: '✖ Müşteri reddetti',
  revision: '✏️ Müşteri değişiklik istedi',
};

/** Kart rozeti: kaçıncı hâl ve geçmişi açan düğme; değişmemiş, yanıtlanmamış teklifte görünmez. */
export function QuoteHistoryBadge({ q, onOpen }: { q: Quote; onOpen: () => void }) {
  const version = q.version ?? 1;
  if (version < 2 && !q.customerAnswers?.length) return null;
  return (
    <button
      type="button"
      className="badge bg-indigo-100 text-indigo-800 underline-offset-2 hover:underline dark:bg-indigo-900/40 dark:text-indigo-200"
      onClick={onOpen}
    >
      🕘 {version > 1 ? `${version}. hali · geçmiş` : 'geçmiş'}
    </button>
  );
}

/** Kalemin ölçüsü: "1000×2000 mm", "2,5 m", "3 adet". */
export function lineSize(it: Pick<QuoteItem, 'billingUnit' | 'widthMm' | 'heightMm' | 'lengthMeters' | 'durationMinutes' | 'quantity' | 'lineKind'>): string {
  const unit = it.billingUnit ?? 'piece';
  const q = Number(it.quantity) || 0;
  const times = q !== 1 ? `${formatNumber(q)} × ` : '';
  if (it.lineKind !== 'service') {
    if (unit === 'area' && it.widthMm && it.heightMm) return `${times}${Number(it.widthMm)}×${Number(it.heightMm)} mm`;
    if (unit === 'length' && it.lengthMeters) return `${times}${formatNumber(it.lengthMeters)} m`;
    if (unit === 'time' && it.durationMinutes) return `${times}${formatNumber(it.durationMinutes)} dk`;
  }
  return `${formatNumber(q)} ${UNIT_LABEL[unit]}`;
}

function Answers({ list }: { list: QuoteAnswer[] }) {
  return (
    <ul className="space-y-1">
      {list.map((a, i) => (
        <li key={i} className="rounded-lg bg-amber-50 px-2 py-1.5 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          <b>{ANSWER[a.decision]}</b>
          {a.name && ` (${a.name})`} · {formatDateTime(a.at)}
          {a.note && <p className="mt-0.5 whitespace-pre-line break-words">“{a.note}”</p>}
        </li>
      ))}
    </ul>
  );
}

function Lines({ items, currency }: { items: QuoteItem[]; currency: string }) {
  return (
    <ul className="divide-y divide-slate-100 text-xs dark:divide-slate-700">
      {items.map((it, i) => (
        <li key={i} className="flex items-start justify-between gap-3 py-1.5">
          <span className="min-w-0 break-words">
            {it.displayName || it.itemName || 'Kalem'}
            {it.description && <span className="text-slate-500"> · {it.description}</span>}
            <span className="block text-slate-500">
              {lineSize(it)} · birim {formatMoney(it.unitPrice, currency)}
            </span>
          </span>
          <b className="shrink-0">{formatMoney(it.lineTotal, currency)}</b>
        </li>
      ))}
    </ul>
  );
}

/** Teklifin müşteriye gönderilmiş bütün hâlleri: tutar, kalemler, müşterinin yazdıkları. Müşteri bunu görmez. */
export function QuoteHistoryDialog({ q, onClose, onCopy }: { q: Quote; onClose: () => void; onCopy: (v?: QuoteVersion) => void }) {
  const { data, error } = useQuery({
    queryKey: ['quotes', 'versions', q.id],
    queryFn: async () => {
      const [history, quote] = await Promise.all([fetchQuoteVersions(q.id), fetchQuote(q.id)]);
      return { ...history, quote };
    },
    staleTime: 0,
  });
  const [open, setOpen] = useState<number | null>(null);
  const rows = data
    ? [
        {
          version: data.current.version, total: data.quote.total, currency: data.quote.currency, items: data.quote.items, note: data.quote.note,
          answers: data.current.answers, when: data.current.sentAt ? `${formatDateTime(data.current.sentAt)} gönderildi` : 'henüz gönderilmedi', source: undefined,
        },
        ...data.versions.map((v) => ({
          version: v.version, total: v.total, currency: v.fields.currency ?? 'TRY', items: v.items, note: v.fields.note, answers: v.answers,
          when: [v.sentAt && `${formatDate(v.sentAt)} gönderildi`, `${formatDateTime(v.replacedAt)} değiştirildi${v.replacedBy ? ` (${v.replacedBy})` : ''}`].filter(Boolean).join(' · '),
          source: v as QuoteVersion | undefined,
        })),
      ]
    : [];
  return (
    <div
      className="animate-fade fixed inset-0 z-[80] flex items-end justify-center bg-slate-900/60 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Teklif geçmişi"
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <div className="flex max-h-[90dvh] w-full max-w-xl flex-col gap-3 rounded-t-2xl bg-white p-4 shadow-2xl sm:rounded-2xl dark:bg-slate-800">
        <div className="flex items-center justify-between gap-2">
          <h2 className="min-w-0 truncate text-sm font-semibold">🕘 {q.quoteNo}: teklif geçmişi</h2>
          <button className="btn-ghost btn-sm" aria-label="Kapat" autoFocus onClick={onClose}>
            ✕
          </button>
        </div>
        <p className="text-xs text-slate-500">Müşteriye gönderdiğiniz haller. Müşteri eski halleri görmez, bağlantıda yalnız son hali vardır.</p>
        <div className="min-h-0 space-y-3 overflow-y-auto">
          {error ? (
            <p className="text-sm text-red-600">{apiErrorMessage(error, 'Geçmiş açılamadı.')}</p>
          ) : !data ? (
            <Spinner />
          ) : (
            rows.map((r) => (
              <section key={r.version} className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">
                      {r.version}. hal{!r.source && ' (şimdiki)'}
                    </p>
                    <p className="text-xs text-slate-500">{r.when}</p>
                  </div>
                  <b className="shrink-0">{formatMoney(r.total, r.currency)}</b>
                </div>
                {r.answers.length > 0 && <Answers list={r.answers} />}
                {open === r.version && (
                  <>
                    <Lines items={r.items} currency={r.currency} />
                    {r.note && <p className="whitespace-pre-line break-words text-xs text-slate-500">Not: {r.note}</p>}
                  </>
                )}
                <div className="flex flex-wrap gap-2">
                  <button className="btn-ghost btn-sm" aria-expanded={open === r.version} onClick={() => setOpen(open === r.version ? null : r.version)}>
                    {open === r.version ? 'Kalemleri gizle' : `Kalemler (${r.items.length})`}
                  </button>
                  <Can module="quotes" level="write">
                    <button className="btn-secondary btn-sm" onClick={() => onCopy(r.source)}>
                      Bu hali kopyala
                    </button>
                  </Can>
                </div>
              </section>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
