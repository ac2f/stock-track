import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { rejectQuoteRevision } from '../../api/quotes.api';
import { Spinner } from '../../components/ui/Loading';
import { formatDateTime } from '../../lib/format';
import { replyMessage, type QuoteReply } from '../../lib/quoteReply';
import { apiErrorMessage } from '../../lib/toast';
import type { Quote } from '../../types';
import { ShareQuoteButton } from './QuoteFollowUp';

/** Verilen yanıt: müşteriye haber verme penceresi bununla açılır. */
export interface SentReply {
  q: Quote;
  kind: QuoteReply['kind'];
}

/** Kartta: müşterinin değişiklik isteği ve üç yanıt (kabul, ret, yeni teklif). */
export function RevisionRequestPanel({
  q,
  busy,
  onAccept,
  onNewQuote,
  onRejected,
  onFind,
}: {
  q: Quote;
  busy: boolean;
  onAccept: () => void;
  onNewQuote: () => void;
  onRejected: (saved: Quote) => void;
  onFind: (quoteNo: string) => void;
}) {
  const qc = useQueryClient();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const mut = useMutation({
    mutationFn: () => rejectQuoteRevision(q.id, note.trim()),
    onSuccess: (saved) => {
      void qc.invalidateQueries({ queryKey: ['quotes'] });
      onRejected({ ...saved, buyerCustomer: saved.buyerCustomer ?? q.buyerCustomer });
    },
  });
  return (
    <section
      aria-label="Müşterinin değişiklik isteği"
      className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200"
    >
      <p className="text-xs font-semibold">
        ✏️ Müşteri değişiklik istedi{q.customerDecidedAt && ` · ${formatDateTime(q.customerDecidedAt)}`}
      </p>
      {q.customerDecisionNote && <p className="whitespace-pre-line break-words">“{q.customerDecisionNote}”</p>}
      {q.replacedByNo ? (
        <p>
          Yerine{' '}
          <button type="button" className="font-semibold underline" onClick={() => onFind(q.replacedByNo!)}>
            {q.replacedByNo}
          </button>{' '}
          hazırlandı ama gönderilmedi; müşteri hâlâ bu teklifi görüyor.
        </p>
      ) : rejecting ? (
        <div className="space-y-2">
          <label className="block">
            <span className="label">Neden kabul edilmedi? (müşteri görür)</span>
            <textarea className="input min-h-[64px]" autoFocus maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Örn. bu ebatta tabaka gelmiyor" />
          </label>
          <p className="text-xs">Teklif bu haliyle geçerli kalır, müşteri yine onaylayabilir.</p>
          {mut.isError && <p role="alert" className="text-xs text-red-600">{apiErrorMessage(mut.error, 'Yanıt gönderilemedi.')}</p>}
          <div className="flex gap-2">
            <button type="button" className="btn-secondary btn-sm" onClick={() => setRejecting(false)}>
              Vazgeç
            </button>
            <button type="button" className="btn-danger btn-sm" disabled={!note.trim() || mut.isPending} onClick={() => mut.mutate()}>
              {mut.isPending && <Spinner />}
              İsteği reddet
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-success btn-sm" disabled={busy} title="Teklifi düzenlemeye açar; kaydedince müşteri isteğinin kabul edildiğini görür" onClick={onAccept}>
            İsteği kabul et
          </button>
          <button type="button" className="btn-secondary btn-sm" title="Nedenini yazarsınız; teklif bu haliyle geçerli kalır" onClick={() => setRejecting(true)}>
            Reddet
          </button>
          <button type="button" className="btn-secondary btn-sm" disabled={busy} title="Bu teklifin kopyasını yeni numarayla açar; gönderince müşterideki bağlantı onu gösterir" onClick={onNewQuote}>
            Yeni teklif ver
          </button>
        </div>
      )}
    </section>
  );
}

const DONE: Record<QuoteReply['kind'], string> = {
  accepted: 'İstek kabul edildi. Müşteri bağlantıyı açınca teklifin yeni halini görür.',
  rejected: 'İstek reddedildi. Müşteri bağlantıda nedenini görür, teklifi yine onaylayabilir.',
  new_quote: 'Yeni teklif hazır, henüz gönderilmedi. Gönderince müşterinin elindeki bağlantı bu teklifi gösterir.',
};

/** Yanıt kaydedildi: müşteriye haber vermek için tek dokunuş. */
export function ReplySentBar({ reply: { q, kind }, onClose }: { reply: SentReply; onClose: () => void }) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
    >
      <span className="min-w-0">
        <b>{q.quoteNo}</b>: {DONE[kind]}
      </span>
      <span className="flex items-center gap-3">
        <ShareQuoteButton
          key={q.id}
          q={q}
          className="btn-success btn-sm"
          label={kind === 'new_quote' ? 'Müşteriye gönder' : 'Müşteriye haber ver'}
          message={(url) => replyMessage(q, kind, url)}
        />
        <button type="button" className="underline" onClick={onClose}>
          Kapat
        </button>
      </span>
    </div>
  );
}
