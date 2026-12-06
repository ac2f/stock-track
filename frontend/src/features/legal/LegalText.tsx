import type { LegalDoc } from '../../api/legal.api';

/** Yasal metni açılır kutuda, satır sonları korunarak gösterir. */
export function LegalText({ doc }: { doc: Pick<LegalDoc, 'title' | 'version' | 'body'> }) {
  return (
    <details className="rounded-xl border border-slate-200 dark:border-slate-700">
      <summary className="cursor-pointer px-3 py-2 text-sm font-semibold">
        {doc.title} <span className="font-normal text-slate-500">(sürüm {doc.version})</span>
      </summary>
      <div className="max-h-64 overflow-y-auto whitespace-pre-wrap border-t border-slate-200 px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:text-slate-300">
        {doc.body}
      </div>
    </details>
  );
}
