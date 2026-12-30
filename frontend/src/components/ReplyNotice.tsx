import { replyText, type QuoteReply } from '../lib/quoteReply';

/** Müşteriye: işletmenin değişiklik isteğine yanıtı. */
export function ReplyNotice({ reply, replacesNo }: { reply: QuoteReply; replacesNo?: string | null }) {
  const t = replyText(reply, replacesNo);
  return (
    <div
      role="status"
      className={`rounded-2xl border p-4 text-sm ${
        t.good
          ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
          : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200'
      }`}
    >
      <p className="font-medium">{t.title}</p>
      {t.note && <p className="mt-1 whitespace-pre-line break-words">“{t.note}”</p>}
    </div>
  );
}
