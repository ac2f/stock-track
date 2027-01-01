import { waLink } from '../../lib/phone';
import { linesToTemplate } from '../../lib/quoteTemplate';
import { flipList } from '../../components/motion/flipList';
import { useState } from 'react';
import { PERIODS, periodStart, readChoice, TOTALS, writeChoice, type SummaryChoice, type SummaryPeriod, type SummaryTotal } from './quoteSummary';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  deleteQuoteTemplate,
  fetchQuoteStats,
  fetchQuoteTemplates,
  LOST_REASONS,
  markQuoteReminded,
  markQuoteTemplateUsed,
  quoteShareUrl,
  rejectQuote,
  saveQuoteTemplate,
  shareQuote,
  unshareQuote,
  type LostReason,
  type QuoteTemplate,
} from '../../api/quotes.api';
import { formatDate, formatDateTime, formatMoney } from '../../lib/format';
import { apiErrorMessage, toast, undoToast } from '../../lib/toast';
import { Spinner } from '../../components/ui/Loading';
import type { Quote, QuoteItemInput } from '../../types';
import { Approx } from '../../components/Money';

/** Gönderilmiş ve yanıt bekleyen teklifin kaç gündür beklediği (paylaşım ya da son güncellemeden). */
export function waitingDays(q: Pick<Quote, 'status' | 'sharedAt' | 'updatedAt' | 'createdAt'>, now = Date.now()): number | null {
  if (q.status !== 'sent') return null;
  const ref = q.sharedAt ?? q.updatedAt ?? q.createdAt;
  if (!ref) return null;
  return Math.floor((now - Date.parse(ref)) / 86_400_000);
}

const DECISION: Record<string, { text: string; cls: string }> = {
  accepted: { text: '✅ müşteri online onayladı', cls: 'bg-emerald-100 text-emerald-800' },
  rejected: { text: '✖ müşteri reddetti', cls: 'bg-slate-200 text-slate-700' },
  revision: { text: '✏️ müşteri değişiklik istedi', cls: 'bg-amber-100 text-amber-800' },
};

/** Kart başlığındaki takip rozetleri: müşteri yanıtı, görüldü, yanıtsız gün, kayıp nedeni. */
export function QuoteFollowBadges({ q }: { q: Quote }) {
  const days = waitingDays(q);
  const dec = q.customerDecision ? DECISION[q.customerDecision] : null;
  const lost = q.status === 'rejected' && q.lostReason ? LOST_REASONS.find((r) => r.value === q.lostReason)?.label : null;
  return (
    <>
      {dec && (
        <span className={`badge ${dec.cls}`} title={q.customerDecisionNote ?? undefined}>
          {dec.text}
        </span>
      )}
      {(q.customerLastViewedAt ?? q.customerViewedAt) && q.status !== 'draft' && (
        <span className="badge bg-sky-100 text-sky-800" title={q.customerViewCount ? `${q.customerViewCount} kez açtı · ilk: ${formatDateTime(q.customerViewedAt)}` : undefined}>
          👁 {q.customerViewedVersion && q.customerViewedVersion < (q.version ?? 1) ? 'son değişikliği görmedi · ' : ''}son görüntüleme {formatDateTime(q.customerLastViewedAt ?? q.customerViewedAt)}
        </span>
      )}
      {days != null && days >= 3 && <span className="badge bg-orange-100 text-orange-800">⏰ {days} gündür yanıtsız</span>}
      {q.replacesNo && <span className="badge bg-indigo-100 text-indigo-800">↩ {q.replacesNo} yerine</span>}
      {q.status === 'rejected' && q.replacedByNo && <span className="badge bg-indigo-100 text-indigo-800">→ yerine {q.replacedByNo} verildi</span>}
      {lost && (
        <span className="badge bg-slate-100 text-slate-600" title={q.lostNote ?? undefined}>
          Kayıp: {lost}
        </span>
      )}
    </>
  );
}

export interface SharedQuote {
  url: string;
  date: string;
  /** Gönderildikten sonra değiştiyse. */
  revisedAt: string | null;
}

export function shareText(q: Pick<Quote, 'quoteNo' | 'total' | 'currency' | 'buyerCustomer'>, { url, date, revisedAt }: SharedQuote): string {
  const state = revisedAt ? `teklifiniz ${formatDate(revisedAt)} tarihinde güncellendi` : `${formatDate(date)} tarihli teklifiniz hazır`;
  return `Merhaba${q.buyerCustomer?.name ? ` ${q.buyerCustomer.name}` : ''}, ${q.quoteNo} numaralı ${state} (${formatMoney(
    Number(q.total),
    q.currency,
  )}). Teklifi görüp tek tıkla onaylayabilirsiniz: ${url}`;
}

/** "🔗 Bağlantı": paylaşım bağlantısı oluşturur; kopyala / WhatsApp / iptal. */
export function ShareQuoteButton({
  q,
  className = 'btn-secondary btn-sm',
  label = 'Bağlantı',
  message,
}: {
  q: Quote;
  className?: string;
  label?: string;
  /** WhatsApp mesajı; verilmezse "teklifiniz hazır". */
  message?: (url: string) => string;
}) {
  const qc = useQueryClient();
  const [shared, setShared] = useState<SharedQuote | null>(null);
  const url = shared?.url;
  const share = useMutation({
    mutationFn: () => shareQuote(q.id),
    onSuccess: (r) => {
      setShared({ url: quoteShareUrl(r.token), date: r.date, revisedAt: r.revisedAt });
      void qc.invalidateQueries({ queryKey: ['quotes'] });
    },
    onError: (e) => toast.error(apiErrorMessage(e, 'Bağlantı oluşturulamadı.')),
  });
  const cancel = useMutation({
    mutationFn: () => unshareQuote(q.id),
    onSuccess: () => {
      setShared(null);
      toast.success('Bağlantı iptal edildi; eski bağlantı artık açılmaz.');
    },
  });
  return (
    <>
      <button className={className} disabled={share.isPending} title="Teklifi bağlantıyla gönder: müşteri online onaylasın" onClick={() => share.mutate()}>
        {share.isPending ? <Spinner /> : <span className="st-row-icon">🔗</span>} {label}
      </button>
      {shared && url && (
        <div className="animate-fade fixed inset-0 z-[80] flex items-end justify-center bg-slate-900/60 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Teklif bağlantısı">
          <div className="w-full max-w-lg space-y-3 rounded-t-2xl bg-white p-4 shadow-2xl sm:rounded-2xl dark:bg-slate-800">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">🔗 {q.quoteNo} — müşteri bağlantısı</h2>
              <button className="btn-ghost btn-sm" aria-label="Kapat" onClick={() => setShared(null)}>
                ✕
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Müşteri bu bağlantıdan teklifi görür; <b>Onaylıyorum</b> derse teklif kabul edilip satış/kuyruğa kendiliğinden
              aktarılır, size bildirim gelir. Reddeder ya da değişiklik isterse not da düşer.
            </p>
            <input className="input font-mono text-xs" readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
            <div className="flex flex-wrap gap-2">
              <button
                className="btn-secondary flex-1"
                onClick={() => {
                  void navigator.clipboard?.writeText(url).then(() => toast.success('Bağlantı kopyalandı.'));
                }}
              >
                Kopyala
              </button>
              <a className="btn-success flex-1" href={waLink(q.buyerCustomer?.phone, message ? message(url) : shareText(q, shared))} target="_blank" rel="noreferrer">
                WhatsApp ile gönder
              </a>
              <a className="btn-ghost" href={`${url}?onizleme=1`} target="_blank" rel="noreferrer">
                Önizle
              </a>
            </div>
            <button className="btn-ghost btn-sm text-red-600" disabled={cancel.isPending} onClick={() => cancel.mutate()}>
              Bağlantıyı iptal et
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/** Yanıtsız teklif için WhatsApp hatırlatması (bağlantı varsa yeniden kullanılır) + hatırlatma kaydı. */
export function RemindQuoteButton({ q, className = 'btn-warning btn-sm' }: { q: Quote; className?: string }) {
  const qc = useQueryClient();
  const mut = useMutation({
    mutationFn: async () => {
      const r = await shareQuote(q.id);
      await markQuoteReminded(q.id);
      return quoteShareUrl(r.token);
    },
    onSuccess: (url) => {
      const text = `Merhaba${q.buyerCustomer?.name ? ` ${q.buyerCustomer.name}` : ''}, ${q.quoteNo} numaralı teklifimizi hatırlatmak isteriz. Sorunuz varsa yazabilirsiniz; uygunsa bağlantıdan tek tıkla onaylayabilirsiniz: ${url}`;
      window.open(waLink(q.buyerCustomer?.phone, text), '_blank', 'noopener');
      void qc.invalidateQueries({ queryKey: ['quotes'] });
    },
    onError: (e) => toast.error(apiErrorMessage(e, 'Hatırlatma hazırlanamadı.')),
  });
  return (
    <button className={className} disabled={mut.isPending} title="WhatsApp'tan hatırlatma mesajı aç" onClick={() => mut.mutate()}>
      <span className="st-row-icon">⏰</span> Hatırlat
    </button>
  );
}

/** Reddet: kayıp nedeni seçilir (dönüşüm raporunda görünür). */
export function RejectQuoteDialog({ q, onClose }: { q: Quote; onClose: () => void }) {
  const qc = useQueryClient();
  const [reason, setReason] = useState<LostReason>('price');
  const [note, setNote] = useState('');
  const mut = useMutation({
    mutationFn: () => rejectQuote(q.id, reason, note.trim() || undefined),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['quotes'] });
      toast.success(`${q.quoteNo} reddedildi.`);
      onClose();
    },
    onError: (e) => toast.error(apiErrorMessage(e, 'Reddedilemedi.')),
  });
  return (
    <div className="animate-fade fixed inset-0 z-[80] flex items-end justify-center bg-slate-900/60 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Teklifi reddet">
      <div className="w-full max-w-md space-y-3 rounded-t-2xl bg-white p-4 shadow-2xl sm:rounded-2xl dark:bg-slate-800">
        <h2 className="text-sm font-semibold">{q.quoteNo} — neden kaybedildi?</h2>
        <div className="grid grid-cols-2 gap-2">
          {LOST_REASONS.map((r) => (
            <button
              key={r.value}
              type="button"
              aria-pressed={reason === r.value}
              className={`btn btn-sm border ${reason === r.value ? 'border-blue-500 bg-blue-50 text-blue-800 dark:bg-blue-950/40 dark:text-blue-200' : 'border-slate-200 dark:border-slate-600'}`}
              onClick={() => setReason(r.value)}
            >
              {r.label}
            </button>
          ))}
        </div>
        <label className="block">
          <span className="label">Not (isteğe bağlı)</span>
          <input className="input" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="Örn. rakip %10 ucuz verdi" />
        </label>
        <div className="flex gap-2">
          <button className="btn-secondary flex-1" onClick={onClose}>
            Vazgeç
          </button>
          <button className="btn-danger flex-1" disabled={mut.isPending} onClick={() => mut.mutate()}>
            {mut.isPending && <Spinner />}
            Reddet
          </button>
        </div>
      </div>
    </div>
  );
}

/** Teklif özeti: seçilen dönemin seçilen toplamı, dönüşüm oranı ve kayıp nedenleri. Seçim cihazda kalır. */
export function QuoteStatsPanel() {
  const [choice, setChoice] = useState(readChoice);
  const from = periodStart(choice.period);
  const { data } = useQuery({ queryKey: ['quotes', 'stats', from], queryFn: () => fetchQuoteStats(from), staleTime: 60_000, placeholderData: keepPreviousData });
  const pick = (patch: Partial<SummaryChoice>) => {
    const next = { ...choice, ...patch };
    writeChoice(next);
    setChoice(next);
  };
  if (!data || (data.total === 0 && choice.period === 'all')) return null;
  const amount = choice.total === 'all' ? data.won.amount + data.open.amount + data.lost.amount : data[choice.total].amount;
  const count = choice.total === 'all' ? data.won.count + data.open.count + data.lost.count : data[choice.total].count;
  return (
    <div className="card space-y-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0">
          <div className="text-xs text-slate-500">
            {TOTALS.find((t) => t.key === choice.total)?.label} teklif toplamı · {count} teklif
          </div>
          <div className="text-xl font-bold tabular-nums">{formatMoney(amount)}</div>
          <Approx amount={amount} />
        </div>
        <div className="flex w-full gap-2 sm:ml-auto sm:w-auto">
          <select className="input min-w-0 flex-1" aria-label="Özet dönemi" value={choice.period} onChange={(e) => pick({ period: e.target.value as SummaryPeriod })}>
            {PERIODS.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>
          <select className="input min-w-0 flex-1" aria-label="Gösterilecek toplam" value={choice.total} onChange={(e) => pick({ total: e.target.value as SummaryTotal })}>
            {TOTALS.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <details className="group">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <span>
          Dönüşüm <b>{data.conversionRate != null ? `%${data.conversionRate}` : '—'}</b>
        </span>
        <span className="text-emerald-700">
          Kazanılan {data.won.count} · {formatMoney(data.won.amount)}
        </span>
        <span className="text-slate-500">
          Kaybedilen {data.lost.count} · {formatMoney(data.lost.amount)}
        </span>
        <span className="text-slate-500">Bekleyen {data.open.count}</span>
        <span className="ml-auto text-xs text-slate-400 group-open:hidden">ayrıntı ▾</span>
      </summary>
      <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <div className="text-xs font-semibold uppercase text-slate-500">Kayıp nedenleri</div>
          {data.lostReasons.length === 0 && <p className="text-xs text-slate-500">Kayıp yok.</p>}
          {data.lostReasons.map((r) => (
            <div key={r.reason} className="flex items-center gap-2">
              <span className="w-32 shrink-0">{r.label}</span>
              <span className="h-2 rounded bg-slate-300" style={{ width: `${Math.max(6, (r.count / Math.max(1, data.lost.count)) * 160)}px` }} />
              <span className="text-xs text-slate-500">{r.count}</span>
            </div>
          ))}
        </div>
        <div className="text-xs text-slate-500">
          {data.avgDaysToAccept != null && (
            <p>
              Onay süresi ortalaması: <b>{data.avgDaysToAccept} gün</b>
            </p>
          )}
          <p>Bekleyen teklif tutarı: {formatMoney(data.open.amount)}</p>
          <p className="mt-1">Reddederken neden seçin; rapor bu nedenlerle oluşur.</p>
        </div>
      </div>
      </details>
    </div>
  );
}

/** Teklif formunda: şablondan doldur / şablon olarak kaydet. */
export function QuoteTemplateBar({
  items,
  note,
  onApply,
}: {
  items: QuoteItemInput[];
  note?: string;
  onApply: (tpl: QuoteTemplate) => void;
}) {
  const qc = useQueryClient();
  const { data: allTemplates = [] } = useQuery({ queryKey: ['quotes', 'templates'], queryFn: fetchQuoteTemplates, staleTime: 60_000 });
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const save = useMutation({
    mutationFn: () =>
      saveQuoteTemplate({
        name: name.trim(),
        note: note?.trim() || undefined,
        items: linesToTemplate(items),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['quotes', 'templates'] });
      toast.success('Şablon kaydedildi.');
      setSaving(false);
      setName('');
    },
    onError: (e) => toast.error(apiErrorMessage(e, 'Şablon kaydedilemedi.')),
  });
  // 13 Geri alınabilir silme: şablon listeden hemen kalkar, 5 sn içinde geri alınabilir.
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const unhide = (id: string) =>
    setHidden((h) => {
      const n = new Set(h);
      n.delete(id);
      return n;
    });
  const del = useMutation({
    mutationFn: (id: string) => deleteQuoteTemplate(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['quotes', 'templates'] }),
    onError: (e, id) => {
      unhide(id);
      toast.error(apiErrorMessage(e, 'Şablon silinemedi.'));
    },
  });
  const templates = allTemplates.filter((t) => !hidden.has(t.id));
  const [pick, setPick] = useState('');
  return (
    <div className="flex flex-wrap items-end gap-2 rounded-xl border border-dashed border-slate-300 p-2 dark:border-slate-600">
      {/* Ad yazılırken dar ekranda seçim kutusu kendi satırında kalır (yoksa harf harf sıkışır). */}
      <label className={saving ? 'min-w-0 flex-1 basis-full sm:basis-0' : 'min-w-0 flex-1'}>
        <span className="label">📋 Hazır şablon / paket</span>
        <select
          className="input"
          value={pick}
          onChange={async (e) => {
            const id = e.target.value;
            setPick('');
            const tpl = templates.find((t) => t.id === id);
            if (!tpl) return;
            onApply(tpl);
            void markQuoteTemplateUsed(tpl.id).catch(() => undefined);
          }}
        >
          <option value="">{templates.length ? 'Şablon seçin — kalemler eklenir…' : 'Henüz şablon yok'}</option>
          {templates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name} ({t.items.length} kalem)
            </option>
          ))}
        </select>
      </label>
      {saving ? (
        <>
          <input className="input w-full sm:w-48" autoFocus placeholder="Şablon adı" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
          <button className="btn-primary btn-sm" disabled={name.trim().length < 2 || !items.length || save.isPending} onClick={() => save.mutate()}>
            Kaydet
          </button>
          <button className="btn-ghost btn-sm" onClick={() => setSaving(false)}>
            Vazgeç
          </button>
        </>
      ) : (
        <button className="btn-secondary btn-sm" disabled={!items.length} title="Bu teklifin kalemlerini şablon olarak sakla" onClick={() => setSaving(true)}>
          Şablon olarak kaydet
        </button>
      )}
      {templates.length > 0 && (
        <details className="w-full text-xs text-slate-500">
          <summary className="cursor-pointer">Şablonları yönet</summary>
          <ul ref={flipList} className="mt-1 space-y-1">
            {templates.map((t) => (
              <li key={t.id} className="flex items-center gap-2">
                <span className="flex-1">
                  {t.name} · {t.items.length} kalem · {t.usageCount} kez kullanıldı
                </span>
                <button
                  className="btn-ghost btn-sm text-red-600"
                  onClick={() => {
                    setHidden((h) => new Set(h).add(t.id));
                    undoToast(`"${t.name}" şablonu silindi`, { commit: () => del.mutate(t.id), undo: () => unhide(t.id) });
                  }}
                >
                  Sil
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
