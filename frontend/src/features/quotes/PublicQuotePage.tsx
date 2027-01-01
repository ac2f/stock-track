import { LoadingBlock } from '../../components/ui/Loading';
import { shareQuoteNote } from '../../lib/disclaimer';
import { useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchPublicQuote, respondPublicQuote } from '../../api/quotes.api';
import { formatDate, formatMoney } from '../../lib/format';
import { ReplyNotice } from '../../components/ReplyNotice';
import { perUnitText, quoteLineMeasureText } from '../../lib/quoteLineMeasure';
import { SheetDiagram } from '../../components/SheetDiagram';
import { totalText } from '../../lib/money';

/**
 * Herkese açık teklif (oturumsuz): müşteri WhatsApp/e-postayla gelen bağlantıdan teklifi görür,
 * tek tıkla onaylar, reddeder ya da değişiklik ister. Onayda iş işletmenin kuyruğuna düşer.
 */
export function PublicQuotePage() {
  const { token = '' } = useParams();
  // İşletmenin kendi önizlemesi müşteri görüntülemesi sayılmaz.
  const preview = new URLSearchParams(useLocation().search).has('onizleme');
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['public-quote', token], queryFn: () => fetchPublicQuote(token, preview), retry: false, refetchOnWindowFocus: false });
  const [mode, setMode] = useState<null | 'reject' | 'revision' | 'note'>(null);
  const [note, setNote] = useState('');
  const [name, setName] = useState('');
  const [noteSent, setNoteSent] = useState(false);
  const mut = useMutation({
    mutationFn: (d: 'accept' | 'reject' | 'revision' | 'note') => respondPublicQuote(token, d, note, name, q.data?.revision),
    onSuccess: (data, d) => {
      qc.setQueryData(['public-quote', token], data);
      setNoteSent(d === 'note');
      if (d === 'note') setNote('');
      setMode(null);
    },
    // Teklif bu sırada değişmiş ya da yanıtlanmış olabilir: sayfa güncel hâlini göstersin.
    onError: () => void qc.invalidateQueries({ queryKey: ['public-quote', token] }),
  });

  if (q.isLoading) {
    return <div className="mx-auto min-h-screen max-w-2xl p-4"><LoadingBlock rows={4} label="Teklif yükleniyor…" /></div>;
  }
  if (q.isError || !q.data) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-center">
        <div>
          <div className="text-3xl">🔗</div>
          <p className="mt-2 font-semibold">Teklif açılamadı</p>
          <p className="text-sm text-slate-500">{(q.error as Error)?.message ?? 'Bağlantı geçersiz veya iptal edilmiş.'}</p>
        </div>
      </div>
    );
  }
  const d = q.data;
  const money = (n: number) => formatMoney(n, d.currency);
  const done =
    d.decision === 'accepted' || d.status === 'accepted' || d.status === 'converted'
      ? { tone: 'bg-emerald-50 text-emerald-800 border-emerald-200', text: '✅ Teklifi onayladınız. İşiniz sıraya alındı; teşekkür ederiz.' }
      : d.decision === 'rejected' || d.status === 'rejected'
        ? { tone: 'bg-slate-50 text-slate-700 border-slate-200', text: 'Teklifi reddettiniz. Fikriniz değişirse işletmeyi arayın.' }
        : d.decision === 'revision'
          ? { tone: 'bg-amber-50 text-amber-800 border-amber-200', text: '✏️ Değişiklik isteğiniz iletildi; güncel teklif size gönderilecek.' }
          : null;

  return (
    <div className="glass-page min-h-screen bg-slate-50 pb-28 dark:bg-slate-900">
      <header className="glass-bar mx-auto max-w-[calc(100%-1.25rem)] translate-y-2 rounded-[1.2rem] px-4 py-3 sm:max-w-2xl">
        <div className="mx-auto max-w-2xl">
          <div className="text-lg font-bold">{d.business.name}</div>
          <div className="text-xs text-slate-500">
            {[d.business.phone, d.business.address].filter(Boolean).join(' · ')}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-2xl space-y-3 p-4">
        {d.reply && !done && d.status === 'sent' && <ReplyNotice reply={d.reply} replacesNo={d.replacesNo} />}
        <div className="rounded-2xl bg-white p-4 shadow-sm dark:bg-slate-800">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h1 className="text-base font-semibold">Teklif {d.quoteNo}</h1>
            <span className="text-xs text-slate-500">
              {formatDate(d.date)}
              {d.validUntil && ` · geçerlilik ${formatDate(d.validUntil)}`}
            </span>
          </div>
          {d.customerName && <p className="text-sm text-slate-600">Sayın {d.customerName}</p>}
          {d.note && <p className="mt-2 rounded-lg bg-slate-50 p-2 text-sm dark:bg-slate-900/40">{d.note}</p>}
        </div>

        <div className="divide-y divide-slate-100 rounded-2xl bg-white shadow-sm dark:divide-slate-700 dark:bg-slate-800">
          {d.items.map((it, i) => (
            <div key={i} className="flex items-start justify-between gap-3 p-3">
              <div className="min-w-0">
                <div className="font-medium">{it.name}</div>
                <div className="text-xs text-slate-500">
                  {quoteLineMeasureText(it)}
                  {it.unitPrice != null && ` × ${formatMoney(it.unitPrice, d.currency, 4)}${perUnitText(it)}`}
                </div>
                {it.description && <div className="text-xs italic text-slate-500">{it.description}</div>}
                {it.strategyCode && <div className="text-xs text-slate-500">Fiyat stratejisi: {it.strategyCode}</div>}
                {it.sheetWidthMm && it.sheetHeightMm && (
                  <SheetDiagram
                    className="mt-2"
                    sheetWidthMm={it.sheetWidthMm}
                    sheetHeightMm={it.sheetHeightMm}
                    cutWidthMm={it.widthMm ?? it.sheetWidthMm}
                    cutHeightMm={it.heightMm ?? it.sheetHeightMm}
                    quantity={it.quantity}
                  />
                )}
              </div>
              {it.lineTotal != null && <div className="shrink-0 font-semibold">{money(it.lineTotal)}</div>}
            </div>
          ))}
          {d.discountAmount > 0 && (
            <div className="flex justify-between p-3 text-sm text-emerald-700">
              <span>{d.discountLabel ?? 'İndirim'}</span>
              <span>−{money(d.discountAmount)}</span>
            </div>
          )}
          {d.vatTotal > 0 && (
            <div className="flex justify-between p-3 text-sm text-slate-600">
              <span>KDV</span>
              <span>{money(d.vatTotal)}</span>
            </div>
          )}
          <div className="flex justify-between gap-3 p-3 text-lg font-bold">
            <span>Toplam</span>
            <span className="text-right">
              {money(d.total)}
              {d.equivalent && <span className="block text-xs font-normal text-slate-500">{totalText(d.equivalent)}, bilgi için</span>}
            </span>
          </div>
        </div>

        {noteSent && !mode && <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">💬 Notunuz işletmeye iletildi. Teklifi yine onaylayabilirsiniz.</div>}
        {done && <div className={`rounded-2xl border p-4 text-sm ${done.tone}`}>{done.text}</div>}
        {d.expired && !done && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            Bu teklifin geçerlilik süresi dolmuş. Güncel fiyat için “Değişiklik iste” ile işletmeye yazabilirsiniz.
          </div>
        )}

        {mode && (
          <div className="space-y-2 rounded-2xl bg-white p-4 shadow-sm dark:bg-slate-800">
            <label className="block">
              <span className="label">{mode === 'revision' ? 'Ne değişsin?' : mode === 'note' ? 'Notunuz ya da sorunuz' : 'Neden? (isteğe bağlı)'}</span>
              <textarea className="input min-h-[80px]" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
            </label>
            <label className="block">
              <span className="label">Adınız (isteğe bağlı)</span>
              <input className="input" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
            </label>
            <div className="flex gap-2">
              <button className="btn-secondary flex-1" onClick={() => setMode(null)}>
                Vazgeç
              </button>
              <button
                className={mode === 'reject' ? 'btn-danger flex-1' : 'btn-primary flex-1'}
                disabled={mut.isPending || (mode !== 'reject' && !note.trim())}
                onClick={() => mut.mutate(mode)}
              >
                {mode === 'reject' ? 'Reddet' : 'Gönder'}
              </button>
            </div>
          </div>
        )}
        {!done && !mode && d.status === 'sent' && (
          <button className="btn-ghost w-full" onClick={() => setMode('note')}>
            💬 Not ya da soru yaz
          </button>
        )}
        {mut.isError && <p className="text-sm text-red-600">{(mut.error as Error).message}</p>}
        <p className="px-2 text-center text-xs leading-snug text-slate-400">{shareQuoteNote(d.business.name || 'işletme')}</p>
      </main>

      {!done && !mode && (d.canRespond || d.status === 'sent') && (
        <div className="glass-bar glass-blur fixed inset-x-2.5 bottom-[calc(env(safe-area-inset-bottom)+0.5rem)] mx-auto max-w-2xl rounded-[1.2rem] p-3">
          <div className="mx-auto flex max-w-2xl gap-2">
            <button className="btn-secondary flex-1" onClick={() => setMode('revision')}>
              Değişiklik iste
            </button>
            <button className="btn-ghost" disabled={!d.canRespond} onClick={() => setMode('reject')}>
              Reddet
            </button>
            <button className="btn-success flex-[1.4] text-base" disabled={!d.canRespond || mut.isPending} onClick={() => mut.mutate('accept')}>
              ✓ Onaylıyorum
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
