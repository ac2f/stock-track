import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchQuote, fetchQuoteVersions, type QuoteHistory, type QuoteVersion } from '../../api/quotes.api';
import { Can } from '../../components/Can';
import { Spinner } from '../../components/ui/Loading';
import { formatDate, formatDateTime, formatMoney } from '../../lib/format';
import { acceptedVersion, lineName, lineSize, quoteDiff, type QuoteState } from '../../lib/quoteDiff';
import { apiErrorMessage } from '../../lib/toast';
import type { Quote, QuoteAnswer, QuoteItem } from '../../types';

const ANSWER: Record<QuoteAnswer['decision'], string> = {
  accepted: '✅ Müşteri onayladı',
  rejected: '✖ Müşteri reddetti',
  revision: '✏️ Müşteri değişiklik istedi',
  note: '💬 Müşteri not yazdı',
  reply_accepted: '↩ İsteği kabul ettiniz',
  reply_rejected: '↩ İsteği reddettiniz',
  reply_new: '↩ Yerine yeni teklif gönderdiniz',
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

function Lines({ items, currency, totalOnly }: { items: QuoteItem[]; currency: string; totalOnly?: boolean }) {
  return (
    <ul className="divide-y divide-slate-100 text-xs dark:divide-slate-700">
      {items.map((it, i) => (
        <li key={i} className="flex items-start justify-between gap-3 py-1.5">
          <span className="min-w-0 break-words">
            {lineName(it)}
            {it.description && <span className="text-slate-500"> · {it.description}</span>}
            <span className="block text-slate-500">
              {lineSize(it)}
              {!totalOnly && ` · birim ${formatMoney(it.unitPrice, currency, 4)}`}
              {it.strategy && ` · fiyat stratejisi ${it.strategy.code}${it.strategy.edited ? ' (elle değiştirildi)' : ''}`}
            </span>
          </span>
          {!totalOnly && <b className="shrink-0">{formatMoney(it.lineTotal, currency)}</b>}
        </li>
      ))}
    </ul>
  );
}

interface HistoryRow {
  version: number;
  state: QuoteState;
  answers: QuoteAnswer[];
  when: string;
  /** Bir önceki hâle göre değişenler. */
  changes: string[];
  /** Onaylanan hâlse rozet yazısı. */
  approved: string | null;
  source?: QuoteVersion;
}

function historyRows({ current, versions, quote }: QuoteHistory & { quote: Quote }): HistoryRow[] {
  const accepted = quote.status === 'accepted' || quote.status === 'converted';
  const approved = acceptedVersion(current.version, quote.acceptedAt, accepted, versions);
  const all: Omit<HistoryRow, 'changes' | 'approved'>[] = [
    { version: current.version, state: quote, answers: current.answers, when: current.sentAt ? `${formatDateTime(current.sentAt)} gönderildi` : accepted ? '' : 'henüz gönderilmedi' },
    ...versions.map((v) => ({
      version: v.version,
      state: { ...v.fields, total: v.total, currency: v.fields.currency ?? 'TRY', items: v.items },
      answers: v.answers,
      when: [v.sentAt && `${formatDate(v.sentAt)} gönderildi`, `${formatDateTime(v.replacedAt)} değiştirildi${v.replacedBy ? ` (${v.replacedBy})` : ''}`].filter(Boolean).join(' · '),
      source: v,
    })),
  ];
  return all.map((r, i) => ({
    ...r,
    changes: all[i + 1] ? quoteDiff(all[i + 1].state, r.state) : [],
    approved: r.version !== approved ? null : r.answers.some((a) => a.decision === 'accepted') ? '✅ Müşterinin onayladığı hal' : '✅ Onaylanan hal',
  }));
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
  const rows = data ? historyRows(data) : [];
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
                    {r.approved && <span className="badge my-0.5 bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200">{r.approved}</span>}
                    <p className="text-xs text-slate-500">{r.when}</p>
                  </div>
                  <b className="shrink-0">{formatMoney(r.state.total, r.state.currency)}</b>
                </div>
                {r.changes.length > 0 && (
                  <div className="text-xs">
                    <p className="font-medium text-slate-500">{r.version - 1}. hale göre</p>
                    <ul className="list-disc space-y-0.5 pl-4">
                      {r.changes.map((c, k) => (
                        <li key={k} className="break-words">
                          {c}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {r.answers.length > 0 && <Answers list={r.answers} />}
                {open === r.version && (
                  <>
                    <Lines items={r.state.items} currency={r.state.currency} totalOnly={r.state.totalOnly} />
                    {r.state.note && <p className="whitespace-pre-line break-words text-xs text-slate-500">Not: {r.state.note}</p>}
                  </>
                )}
                <div className="flex flex-wrap gap-2">
                  <button className="btn-ghost btn-sm" aria-expanded={open === r.version} onClick={() => setOpen(open === r.version ? null : r.version)}>
                    {open === r.version ? 'Kalemleri gizle' : `Kalemler (${r.state.items.length})`}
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
