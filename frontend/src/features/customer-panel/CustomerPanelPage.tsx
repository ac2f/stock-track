import { FormatInput } from '../../components/ui/FormatInput';
import { ReplyNotice } from '../../components/ReplyNotice';
import { perUnitText, quoteLineMeasureText } from '../../lib/quoteLineMeasure';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { DOC_DISCLAIMER } from '../../lib/disclaimer';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  customerPanel,
  openPanelFile,
  openRequestAttachment,
  type DirectoryShop,
  type PanelQuote,
  type PanelShop,
} from '../../api/customerPanel.api';
import { CustomerFileList, CustomerProofList } from '../field/CustomerProofs';
import { confirmDialog } from '../../components/ConfirmDialog';
import { LocationPicker } from '../../components/network/LocationPicker';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingBlock, Spinner } from '../../components/ui/Loading';
import { useUrlField } from '../../hooks/useUrlState';
import { balancesOf, balancesText, debtSign, totalText, type Balances } from '../../lib/money';
import { formatDate, formatMoney, formatNumber } from '../../lib/format';
import { apiErrorMessage, toast } from '../../lib/toast';
import { ACTION_LABEL, JOB_STATUS, QUOTE_STATUS, REQUEST_STATUS, requestLabel, requestQuoteText, validPhone } from './customerLabels';
import { SecurityPanel } from '../security/SecurityPanel';
import { EmailVerifyBanner } from '../security/EmailVerifyBanner';
import { OwnerMaterialsList } from '../customers/OwnerMaterialsList';
import { PendingJobsCard } from '../customers/PendingJobsCard';
import { StatementView } from '../customers/StatementView';

type Tab = 'requests' | 'quotes' | 'orders' | 'accounts' | 'profile';
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'requests', label: 'Taleplerim', icon: '✉️' },
  { id: 'quotes', label: 'Tekliflerim', icon: '📝' },
  { id: 'orders', label: 'Siparişlerim', icon: '📦' },
  { id: 'accounts', label: 'Hesaplarım', icon: '💳' },
  { id: 'profile', label: 'Profilim', icon: '👤' },
];

const Badge = ({ tone, children }: { tone: string; children: ReactNode }) => (
  <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>{children}</span>
);

/** Ayrıntı açılamadı (ör. işletme teklifi geri aldı, bağ kaldırıldı): sonsuz yükleme yerine neden ve geri dönüş. */
const DetailError = ({ error, onBack }: { error: unknown; onBack: () => void }) => (
  <section className="card space-y-2">
    <p className="text-sm">{apiErrorMessage(error)}</p>
    <button className="btn-secondary btn-sm" onClick={onBack}>
      ← Geri
    </button>
  </section>
);

const shopLine = (s: PanelShop) => [s.name, [s.district, s.province].filter(Boolean).join('/')].filter(Boolean).join(' · ');

/**
 * Müşteri paneli: sektör dışı müşteri hesabının tek ekranı (işletme ekranlarına erişimi yoktur).
 * Mobil öncelikli: alt çubukta beş sekme. Hiçbir ekranda maliyet, iç not ya da personel bilgisi yoktur.
 */
export function CustomerPanelPage() {
  const { user, logout } = useAuth();
  const [tab, setTab] = useUrlField<Tab>('tab', 'requests', TABS.map((t) => t.id));
  const { data: summary } = useQuery({ queryKey: ['cp', 'summary'], queryFn: customerPanel.summary, refetchInterval: 60_000 });
  useEffect(() => {
    document.title = 'Müşteri paneli';
  }, []);
  const badge = (t: Tab) => (t === 'quotes' ? summary?.quotesAwaiting : t === 'requests' ? summary?.openRequests : t === 'orders' ? summary?.proofsAwaiting : 0);

  return (
    <div className="mx-auto flex min-h-full max-w-3xl flex-col pb-24">
      <header className="flex items-center justify-between gap-2 px-4 py-3">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold">Müşteri paneli</h1>
          <p className="truncate text-xs text-slate-500">{user?.fullName}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Link to="/vitrin" className="btn-secondary btn-sm">
            🪪 Vitrin
          </Link>
          <button className="btn-secondary btn-sm" onClick={logout}>
            Çıkış
          </button>
        </div>
      </header>
      <div className="glass-notes mb-2">
        <EmailVerifyBanner />
      </div>
      <main className="flex-1 px-4">
        {tab === 'requests' && <RequestsTab />}
        {tab === 'quotes' && <QuotesTab />}
        {tab === 'orders' && <OrdersTab />}
        {tab === 'accounts' && <AccountsTab />}
        {tab === 'profile' && <ProfileTab />}
      </main>
      <nav className="glass-bar glass-blur fixed inset-x-2.5 bottom-[calc(env(safe-area-inset-bottom)+0.5rem)] z-20 mx-auto max-w-3xl rounded-[1.4rem]" aria-label="Müşteri paneli">
        <ul className="mx-auto grid max-w-3xl grid-cols-5">
          {TABS.map((t) => (
            <li key={t.id}>
              <button
                onClick={() => setTab(t.id)}
                aria-current={tab === t.id ? 'page' : undefined}
                className={`relative flex min-h-[56px] w-full flex-col items-center justify-center gap-0.5 text-[11px] ${tab === t.id ? 'font-semibold text-blue-700 dark:text-blue-300' : 'text-slate-600 dark:text-slate-300'}`}
              >
                <span className="text-lg leading-none" aria-hidden>
                  {t.icon}
                </span>
                {t.label}
                {!!badge(t.id) && <span className="absolute right-3 top-1.5 min-w-[18px] rounded-full bg-red-600 px-1 text-center text-[10px] font-bold text-white">{badge(t.id)}</span>}
              </button>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

// ── Talepler ─────────────────────────────────────────────────────────

function RequestsTab() {
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ['cp', 'requests'], queryFn: customerPanel.requests });
  if (creating) return <NewRequest onDone={() => setCreating(false)} />;
  if (openId) return <RequestDetail id={openId} onBack={() => setOpenId(null)} />;
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold">Taleplerim</h2>
        <button className="btn-primary btn-sm" onClick={() => setCreating(true)}>
          + Teklif iste
        </button>
      </div>
      {isLoading && <LoadingBlock rows={3} />}
      {data?.length === 0 && <EmptyState icon="✉️" title="Henüz talebiniz yok" hint="Bir işletme seçip ne istediğinizi yazın; işletme size teklif gönderir." />}
      <ul className="space-y-2">
        {data?.map((r) => (
          <li key={r.id}>
            <button className="card w-full text-left" onClick={() => setOpenId(r.id)}>
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium">{r.title}</span>
                <Badge tone={REQUEST_STATUS[r.status]?.tone ?? ''}>{requestLabel(r)}</Badge>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                {shopLine(r.shop)} · {formatDate(r.createdAt)}
              </p>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function RequestDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const qc = useQueryClient();
  const { data, error } = useQuery({ queryKey: ['cp', 'request', id], queryFn: () => customerPanel.request(id) });
  const cancel = useMutation({
    mutationFn: () => customerPanel.cancelRequest(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['cp'] });
      toast.success('Talep iptal edildi');
    },
    onError: (e) => toast.error('İptal edilemedi', apiErrorMessage(e)),
  });
  if (!data) return error ? <DetailError error={error} onBack={onBack} /> : <LoadingBlock rows={3} />;
  const open = data.status === 'new' || data.status === 'seen';
  return (
    <section className="space-y-3">
      <button className="text-sm text-blue-700 hover:underline" onClick={onBack}>
        ← Taleplerim
      </button>
      <div className="card space-y-2">
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-base font-semibold">{data.title}</h2>
          <Badge tone={REQUEST_STATUS[data.status]?.tone ?? ''}>{requestLabel(data)}</Badge>
        </div>
        <p className="text-sm text-slate-500">{shopLine(data.shop)}</p>
        <p className="whitespace-pre-wrap text-sm">{data.description}</p>
        <p className="text-xs text-slate-500">
          {data.quantity} adet
          {data.widthMm && data.heightMm ? ` · ${data.widthMm}×${data.heightMm} mm` : ''}
          {data.materialPreference ? ` · ${data.materialPreference}` : ''}
        </p>
        {data.declineReason && <p className="rounded-lg bg-slate-100 p-2 text-sm dark:bg-slate-800">İşletme notu: {data.declineReason}</p>}
        {data.quote && (
          <p className="rounded-lg bg-emerald-50 p-2 text-sm dark:bg-emerald-950/30">
            {requestQuoteText(data.quote)}
          </p>
        )}
        {!!data.attachments?.length && (
          <ul className="flex flex-wrap gap-2 text-sm">
            {data.attachments.map((a) => (
              <li key={a.id}>
                <button className="btn-secondary btn-sm" onClick={() => void openRequestAttachment(data.id, a.id)}>
                  📎 {a.fileName}
                </button>
              </li>
            ))}
          </ul>
        )}
        {open && (
          <button
            className="btn-secondary btn-sm"
            disabled={cancel.isPending}
            onClick={async () => {
              if (await confirmDialog({ title: 'Talep iptal edilsin mi?', message: 'İşletme bu talebi artık görmez.', confirmText: 'İptal et' })) cancel.mutate();
            }}
          >
            Talebi iptal et
          </button>
        )}
      </div>
    </section>
  );
}

function NewRequest({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient();
  const { data: profile } = useQuery({ queryKey: ['cp', 'profile'], queryFn: customerPanel.profile });
  const [province, setProvince] = useState('');
  const [district, setDistrict] = useState('');
  const [search, setSearch] = useState('');
  const [shop, setShop] = useState<DirectoryShop | null>(null);
  const [f, setF] = useState({ title: '', description: '', width: '', height: '', quantity: '1', material: '', shareBilling: false });
  const [files, setFiles] = useState<File[]>([]);
  // Profildeki yer yalnız bir kez önerilir; "Tüm iller" seçilince geri dönmez.
  const placed = useRef(false);
  useEffect(() => {
    if (!profile || placed.current) return;
    placed.current = true;
    setProvince(profile.province);
    setDistrict(profile.district);
  }, [profile]);
  const dir = useQuery({
    queryKey: ['cp', 'directory', search, province, district],
    queryFn: () => customerPanel.directory({ search: search || undefined, province: province || undefined, district: district || undefined }),
    enabled: !shop,
  });
  const send = useMutation({
    mutationFn: async () => {
      const r = await customerPanel.createRequest({
        shopId: shop!.id,
        title: f.title.trim(),
        description: f.description.trim(),
        quantity: Number(f.quantity) || 1,
        widthMm: f.width ? Number(f.width) : undefined,
        heightMm: f.height ? Number(f.height) : undefined,
        materialPreference: f.material.trim() || undefined,
        shareBilling: f.shareBilling || undefined,
      });
      for (const file of files) {
        try {
          await customerPanel.uploadAttachment(r.id, file);
        } catch (e) {
          toast.error(`${file.name} eklenemedi`, apiErrorMessage(e));
        }
      }
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['cp'] });
      toast.success('Talebiniz gönderildi');
      onDone();
    },
    onError: (e) => toast.error('Gönderilemedi', apiErrorMessage(e)),
  });
  const ready = !!shop && f.title.trim().length >= 3 && f.description.trim().length >= 5;
  return (
    <section className="space-y-3">
      <button className="text-sm text-blue-700 hover:underline" onClick={onDone}>
        ← Taleplerim
      </button>
      <h2 className="text-base font-semibold">Teklif iste</h2>
      {!shop ? (
        <div className="card space-y-3">
          <p className="text-sm font-medium">1. İşletme seçin</p>
          <input className="input" placeholder="İşletme ara…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <LocationPicker province={province} district={district} allowAll idPrefix="rq" onChange={(p, d) => ((placed.current = true), setProvince(p), setDistrict(d))} />
          {dir.isLoading && <LoadingBlock rows={2} />}
          {dir.data?.items.length === 0 && <p className="text-sm text-slate-500">Bu bölgede talep alan işletme bulunamadı.</p>}
          <ul className="space-y-2">
            {dir.data?.items.map((s) => (
              <li key={s.id}>
                <button className="w-full rounded-xl border border-slate-200 p-3 text-left hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800" onClick={() => setShop(s)}>
                  <span className="font-medium">{s.name}</span>
                  <span className="block text-xs text-slate-500">{[s.district, s.province].filter(Boolean).join('/')}</span>
                  {s.description && <span className="mt-1 block text-xs text-slate-600 dark:text-slate-300">{s.description}</span>}
                  {!!s.labels.length && <span className="mt-1 block text-xs text-slate-500">{s.labels.join(' · ')}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <form
          className="card space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (ready && !send.isPending) send.mutate();
          }}
        >
          <p className="text-sm">
            <b>{shop.name}</b>{' '}
            <button type="button" className="text-blue-700 hover:underline" onClick={() => setShop(null)}>
              değiştir
            </button>
          </p>
          <label className="block">
            <span className="label">Ne yaptırmak istiyorsunuz? *</span>
            <input className="input" maxLength={120} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Örn. Dükkân tabelası" />
          </label>
          <label className="block">
            <span className="label">Açıklama *</span>
            <textarea className="input min-h-[96px]" maxLength={4000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          </label>
          <div className="grid grid-cols-3 gap-2">
            <label className="block">
              <span className="label">En (mm)</span>
              <input className="input" inputMode="numeric" value={f.width} onChange={(e) => setF({ ...f, width: e.target.value.replace(/\D/g, '') })} />
            </label>
            <label className="block">
              <span className="label">Boy (mm)</span>
              <input className="input" inputMode="numeric" value={f.height} onChange={(e) => setF({ ...f, height: e.target.value.replace(/\D/g, '') })} />
            </label>
            <label className="block">
              <span className="label">Adet</span>
              <input className="input" inputMode="numeric" value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value.replace(/\D/g, '') })} />
            </label>
          </div>
          <label className="block">
            <span className="label">Malzeme tercihi (ops.)</span>
            <input className="input" maxLength={300} value={f.material} onChange={(e) => setF({ ...f, material: e.target.value })} placeholder="Örn. 3 mm beyaz pleksi, folyo" />
          </label>
          <label className="block">
            <span className="label">Fotoğraf / PDF (en çok 5 dosya, her biri 5 MB)</span>
            <input type="file" multiple accept="image/png,image/jpeg,image/webp,application/pdf" onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 5))} />
          </label>
          {profile?.taxId && (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1 h-4 w-4" checked={f.shareBilling} onChange={(e) => setF({ ...f, shareBilling: e.target.checked })} />
              Vergi bilgilerimi (vergi/TC no) bu işletmeyle paylaş
            </label>
          )}
          <p className="text-xs text-slate-500">Adınız, telefonunuz ve e-postanız bu işletmeye iletilir.</p>
          <button type="submit" className="btn-primary w-full" disabled={!ready || send.isPending}>
            {send.isPending && <Spinner />} Talebi gönder
          </button>
        </form>
      )}
    </section>
  );
}

// ── Teklifler ────────────────────────────────────────────────────────

function QuotesTab() {
  const [openId, setOpenId] = useState<string | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ['cp', 'quotes'], queryFn: customerPanel.quotes });
  if (openId) return <QuoteDetail id={openId} onBack={() => setOpenId(null)} />;
  return (
    <section className="space-y-3">
      <h2 className="text-base font-semibold">Tekliflerim</h2>
      {isLoading && <LoadingBlock rows={3} />}
      {data?.length === 0 && <EmptyState icon="📝" title="Henüz teklif yok" hint="İşletmeler size teklif gönderince burada görünür." />}
      <ul className="space-y-2">
        {data?.map((q) => (
          <li key={q.id}>
            <button className="card w-full text-left" onClick={() => setOpenId(q.id)}>
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium">{q.quoteNo}</span>
                <Badge tone={QUOTE_STATUS[q.status]?.tone ?? ''}>{q.replaced ? 'Yerine yenisi verildi' : q.revisionPending ? 'Revizyon bekleniyor' : (QUOTE_STATUS[q.status]?.label ?? q.status)}</Badge>
              </div>
              <p className="text-sm">{formatMoney(q.total, q.currency)}</p>
              <p className="text-xs text-slate-500">
                {shopLine(q.shop)} · {formatDate(q.date)}
              </p>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function QuoteDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const qc = useQueryClient();
  const { data, error } = useQuery({ queryKey: ['cp', 'quote', id], queryFn: () => customerPanel.quote(id) });
  const [note, setNote] = useState('');
  const [mode, setMode] = useState<'revision' | null>(null);
  const act = useMutation({
    mutationFn: (v: { a: 'accept' | 'reject' | 'revision'; seen?: string }) => customerPanel.decide(id, v.a, note.trim(), v.seen),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['cp'] });
      toast.success('Yanıtınız iletildi');
      setMode(null);
      setNote('');
    },
    onError: (e) => {
      // Teklif bu sırada değişmiş olabilir: güncel hâli gösterilsin.
      void qc.invalidateQueries({ queryKey: ['cp', 'quote', id] });
      toast.error('Yanıt gönderilemedi', apiErrorMessage(e));
    },
  });
  if (!data) return error ? <DetailError error={error} onBack={onBack} /> : <LoadingBlock rows={4} />;
  return (
    <section className="space-y-3">
      <button className="text-sm text-blue-700 hover:underline" onClick={onBack}>
        ← Tekliflerim
      </button>
      {data.reply && data.status === 'sent' && !data.revisionPending && <ReplyNotice reply={data.reply} replacesNo={data.replacesNo} />}
      <QuoteBody q={data} />
      {data.status === 'sent' && (
        <div className="card space-y-2">
          {mode === 'revision' ? (
            <>
              <label className="block">
                <span className="label">Neyin değişmesini istersiniz? *</span>
                <textarea className="input min-h-[72px]" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
              </label>
              <div className="flex gap-2">
                <button className="btn-primary flex-1" disabled={note.trim().length < 3 || act.isPending} onClick={() => act.mutate({ a: 'revision' })}>
                  Revizyon iste
                </button>
                <button className="btn-secondary" onClick={() => setMode(null)}>
                  Vazgeç
                </button>
              </div>
            </>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button
                className="btn-primary"
                disabled={act.isPending}
                onClick={async () => {
                  if (await confirmDialog({ title: 'Teklifi onaylıyor musunuz?', message: `${formatMoney(data.total, data.currency)} tutarındaki teklif onaylanacak.`, confirmText: 'Onayla' })) act.mutate({ a: 'accept', seen: data.revision });
                }}
              >
                ✓ Onayla
              </button>
              <button className="btn-secondary" disabled={act.isPending} onClick={() => setMode('revision')}>
                ✎ Revizyon iste
              </button>
              <button
                className="btn-secondary"
                disabled={act.isPending}
                onClick={async () => {
                  if (await confirmDialog({ title: 'Teklif reddedilsin mi?', message: 'İşletmeye bildirilir.', confirmText: 'Reddet' })) act.mutate({ a: 'reject', seen: data.revision });
                }}
              >
                ✕ Reddet
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function QuoteBody({ q }: { q: PanelQuote }) {
  // İşletme birim fiyatı göstermiyorsa sütun hiç çizilmez.
  const priced = q.items.some((i) => i.unitPrice != null);
  // Toplam fiyatlı teklifte kalem tutarı yoktur.
  const amounts = q.items.some((i) => i.lineTotal != null);
  return (
    <div className="card space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">{q.quoteNo}</h2>
          <p className="text-xs text-slate-500">
            {shopLine(q.shop)} · {formatDate(q.date)}
            {q.validUntil ? ` · geçerlilik ${formatDate(q.validUntil)}` : ''}
          </p>
        </div>
        <Badge tone={QUOTE_STATUS[q.status]?.tone ?? ''}>{q.replaced ? 'Yerine yenisi verildi' : (QUOTE_STATUS[q.status]?.label ?? q.status)}</Badge>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-slate-500">
              <th className="py-1 pr-2">Kalem</th>
              <th className="py-1 pr-2 text-right">Miktar</th>
              {priced && <th className="py-1 pr-2 text-right">Birim</th>}
              {amounts && <th className="py-1 text-right">Tutar</th>}
            </tr>
          </thead>
          <tbody>
            {q.items.map((i, n) => (
              <tr key={n} className="border-b border-slate-100 align-top dark:border-slate-800">
                <td className="py-1 pr-2">
                  {i.name}
                  {i.description && <span className="block text-xs text-slate-500">{i.description}</span>}
                  {i.strategyCode && <span className="block text-xs text-slate-500">Fiyat stratejisi: {i.strategyCode}</span>}
                </td>
                <td className="py-1 pr-2 text-right">{quoteLineMeasureText(i)}</td>
                {priced && <td className="py-1 pr-2 text-right">{formatMoney(i.unitPrice, q.currency, 4)}{perUnitText(i)}</td>}
                {amounts && <td className="py-1 text-right">{formatMoney(i.lineTotal, q.currency)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="space-y-0.5 text-right text-sm">
        {q.discountAmount > 0 && <p>{q.discountLabel || 'İndirim'}: −{formatMoney(q.discountAmount, q.currency)}</p>}
        <p className="text-base font-semibold">Toplam: {formatMoney(q.total, q.currency)}</p>
      </div>
      {q.note && <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-2 text-sm dark:bg-slate-800/60">{q.note}</p>}
      {!!q.history.length && (
        <ul className="text-xs text-slate-500">
          {q.history.map((h, n) => (
            <li key={n}>
              {formatDate(h.at)} — {ACTION_LABEL[h.action] ?? h.action}
              {h.note ? `: ${h.note}` : ''}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ── Siparişler ───────────────────────────────────────────────────────

/** Onayınızı bekleyen tasarım provaları ve işletmenin sizinle paylaştığı dosyalar. */
function ProofsBlock() {
  const qc = useQueryClient();
  const { data: proofs } = useQuery({ queryKey: ['cp', 'proofs'], queryFn: customerPanel.proofs, refetchInterval: 60_000 });
  const { data: files } = useQuery({ queryKey: ['cp', 'job-files'], queryFn: customerPanel.jobFiles });
  const respond = useMutation({
    mutationFn: (v: { id: string; decision: 'approve' | 'revision'; note: string }) => customerPanel.respondProof(v.id, v.decision, v.note),
    onSuccess: (_r, v) => {
      void qc.invalidateQueries({ queryKey: ['cp'] });
      toast.success(v.decision === 'approve' ? 'Prova onaylandı' : 'Düzeltme isteğiniz iletildi');
    },
    onError: (e) => toast.error('İşlem tamamlanamadı', apiErrorMessage(e)),
  });
  if (!proofs?.length && !files?.length) return null;
  return (
    <div className="space-y-3">
      {!!proofs?.length && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Tasarım / prova onayı</h3>
          <CustomerProofList
            proofs={proofs}
            busy={respond.isPending}
            onOpen={(p) => void openPanelFile('proof', p.id).catch((e) => toast.error('Açılamadı', apiErrorMessage(e)))}
            onRespond={(p, decision, note) => respond.mutate({ id: p.id, decision, note })}
          />
        </div>
      )}
      {!!files?.length && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Paylaşılan dosyalar</h3>
          <CustomerFileList files={files} onOpen={(f) => void openPanelFile('job', f.id).catch((e) => toast.error('Açılamadı', apiErrorMessage(e)))} />
        </div>
      )}
    </div>
  );
}

function OrdersTab() {
  const { data, isLoading } = useQuery({ queryKey: ['cp', 'orders'], queryFn: customerPanel.orders });
  if (isLoading || !data) return <LoadingBlock rows={3} />;
  const empty = !data.jobs.length && !data.sales.length;
  return (
    <section className="space-y-3">
      <h2 className="text-base font-semibold">Siparişlerim</h2>
      <ProofsBlock />
      {empty && <EmptyState icon="📦" title="Henüz sipariş yok" hint="Onayladığınız tekliflerin üretim ve satış durumu burada görünür." />}
      <ul className="space-y-2">
        {data.jobs.map((j) => (
          <li key={j.id} className="card">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{j.name}</span>
              <Badge tone="bg-indigo-100 text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200">{JOB_STATUS[j.status] ?? j.status}</Badge>
            </div>
            <p className="text-xs text-slate-500">
              {shopLine(j.shop)} · {formatNumber(j.quantity)} {j.quantityUnit ?? 'adet'} · {formatDate(j.date)}
              {j.quoteNo ? ` · ${j.quoteNo}` : ''}
            </p>
            {j.stage && <p className="mt-1 text-xs">Aşama: <strong>{j.stage}</strong></p>}
          </li>
        ))}
        {data.sales.map((s) => (
          <li key={s.id} className="card">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{s.items || 'Satış'}</span>
              {s.total != null && <span className="text-sm">{formatMoney(s.total, s.currency)}</span>}
            </div>
            <p className="text-xs text-slate-500">
              {shopLine(s.shop)} · {formatDate(s.date)}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ── Hesaplarım (cari) ────────────────────────────────────────────────

function AccountsTab() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['cp', 'links'], queryFn: customerPanel.links });
  const [code, setCode] = useState('');
  const [stmtId, setStmtId] = useState<string | null>(null);
  const [matId, setMatId] = useState<string | null>(null);
  const redeem = useMutation({
    mutationFn: () => customerPanel.redeem(code),
    onSuccess: () => {
      setCode('');
      void qc.invalidateQueries({ queryKey: ['cp', 'links'] });
      toast.success('Hesabınız bağlandı');
    },
    onError: (e) => toast.error('Kod kabul edilmedi', apiErrorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => customerPanel.removeLink(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['cp', 'links'] }),
    onError: (e) => toast.error('Kaldırılamadı', apiErrorMessage(e)),
  });
  if (matId) return <Materials id={matId} onBack={() => setMatId(null)} />;
  if (stmtId) return <Statement id={stmtId} onBack={() => setStmtId(null)} />;
  return (
    <section className="space-y-3">
      <h2 className="text-base font-semibold">Hesaplarım</h2>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        Bir işletmeyle cari hesabınız varsa, işletmenin verdiği davet koduyla hesabınızı bağlayın; bakiye ve ekstre burada görünür. Bağlama işletme tarafından da
        onaylanmadan açılmaz.
      </p>
      <form
        className="card flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (code.length === 8 && !redeem.isPending) redeem.mutate();
        }}
      >
        <input className="input flex-1 uppercase tracking-widest" placeholder="Davet kodu (8 hane)" maxLength={12} value={code} onChange={(e) => setCode(e.target.value.replace(/[\s-]/g, '').toUpperCase())} />
        <button className="btn-primary" disabled={code.length !== 8 || redeem.isPending}>
          Bağla
        </button>
      </form>
      {isLoading && <LoadingBlock rows={2} />}
      <ul className="space-y-2">
        {data?.map((l) => (
          <li key={l.id} className="card">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{l.shop.name}</span>
              <Badge tone={l.status === 'active' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'}>
                {l.status === 'active' ? 'Bağlı' : l.status === 'requested' ? 'İşletme onayı bekleniyor' : 'Reddedildi'}
              </Badge>
            </div>
            {l.status === 'active' && l.balance != null && (
              <p className="text-sm">
                Bakiye: <AccountBalance balances={l.balances ?? balancesOf({ currentBalance: l.balance })} />
              </p>
            )}
            <div className="mt-2 flex gap-2">
              {l.status === 'active' && (
                <button className="btn-secondary btn-sm" onClick={() => setStmtId(l.id)}>
                  Ekstre
                </button>
              )}
              {l.showMaterials && (
                <button className="btn-secondary btn-sm" onClick={() => setMatId(l.id)}>
                  📦 Malzemem
                </button>
              )}
              <button
                className="btn-secondary btn-sm"
                onClick={async () => {
                  if (await confirmDialog({ title: 'Bağ kaldırılsın mı?', message: 'Bu işletmenin cari bilgisini artık göremezsiniz.', confirmText: 'Kaldır' })) remove.mutate(l.id);
                }}
              >
                Kaldır
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "₺500,00 (borcunuz)"; birimler farklı yöndeyse işaretleriyle yazılır. */
function AccountBalance({ balances }: { balances: Balances }) {
  const v = Object.values(balances);
  const sign = debtSign(balances);
  const mixed = v.some((x) => x > 0) && v.some((x) => x < 0);
  const shown = mixed ? balances : Object.fromEntries(Object.entries(balances).map(([c, x]) => [c, Math.abs(x)]));
  return (
    <>
      <b className={sign > 0 ? 'text-red-700' : ''}>{balancesText(shown)}</b> {mixed ? '(artı: borcunuz, eksi: alacağınız)' : sign > 0 ? '(borcunuz)' : sign < 0 ? '(alacağınız)' : ''}
    </>
  );
}

const PANEL_SOURCE_LABELS: Record<string, string> = {
  opening: 'Açılış',
  processing: 'İşleme',
  sale: 'Satış',
  quote: 'Teklif',
  payment: 'Ödeme',
  discount: 'İndirim',
  manual_adjustment: 'Düzeltme',
};
const PANEL_SOURCE_BADGES: Record<string, string> = {
  opening: 'bg-slate-100 text-slate-700',
  processing: 'bg-blue-100 text-blue-800',
  sale: 'bg-indigo-100 text-indigo-800',
  quote: 'bg-blue-100 text-blue-800',
  payment: 'bg-emerald-100 text-emerald-800',
  discount: 'bg-amber-100 text-amber-800',
  manual_adjustment: 'bg-purple-100 text-purple-800',
};

function Statement({ id, onBack }: { id: string; onBack: () => void }) {
  const { data, error } = useQuery({ queryKey: ['cp', 'statement', id], queryFn: () => customerPanel.statement(id) });
  if (!data) return error ? <DetailError error={error} onBack={onBack} /> : <LoadingBlock rows={4} />;
  const balances = data.balances ?? balancesOf({ currentBalance: data.balance });
  return (
    <section className="space-y-3">
      <button className="text-sm text-blue-700 hover:underline" onClick={onBack}>
        ← Hesaplarım
      </button>
      <div className="card space-y-2">
        <h2 className="text-base font-semibold">{data.shop.name} — ekstre</h2>
        <p className="text-sm">
          Bakiye: <b>{balancesText(balances)}</b>
          {data.total && <span className="block text-xs text-slate-500">{totalText(data.total)}</span>}
        </p>
        <StatementView
          statement={{
            entries: data.entries.map((e, n) => ({
              id: e.id ?? String(n),
              occurredAt: e.date,
              entryType: e.type,
              sourceType: e.sourceType ?? 'manual_adjustment',
              amount: e.amount,
              balanceAfter: e.balanceAfter,
              currency: e.currency,
              description: e.description ?? undefined,
            })) as never,
            openingBalance: 0,
            closingBalance: data.balance,
            lastSettledAt: null,
            from: null,
            to: null,
            scope: 'all',
            hasEarlier: false,
            totalCount: data.entries.length,
            details: data.details,
            days: data.days,
          }}
          labels={PANEL_SOURCE_LABELS}
          badges={PANEL_SOURCE_BADGES}
        />
        {!data.entries.length && <p className="text-sm text-slate-500">Henüz hareket yok.</p>}
        {data.pending && <PendingJobsCard pending={data.pending} balances={balances} />}
        <p className="mt-3 text-xs text-slate-400">{DOC_DISCLAIMER}</p>
      </div>
    </section>
  );
}

/** Müşterinin o işletmedeki malzemesi (işletme açtıysa). */
function Materials({ id, onBack }: { id: string; onBack: () => void }) {
  const { data, error } = useQuery({ queryKey: ['cp', 'materials', id], queryFn: () => customerPanel.materials(id), refetchOnMount: 'always' });
  if (!data) return error ? <DetailError error={error} onBack={onBack} /> : <LoadingBlock rows={4} />;
  return (
    <section className="space-y-3">
      <button className="text-sm text-blue-700 hover:underline" onClick={onBack}>
        ← Hesaplarım
      </button>
      <div className="card space-y-4">
        <h2 className="text-base font-semibold">{data.shop.name} — malzemem</h2>
        {data.remaining.length || data.entries.length ? (
          <OwnerMaterialsList data={data} title="Kalan malzemem" />
        ) : (
          <p className="text-sm text-slate-500">Bu işletmede kayıtlı malzemeniz yok.</p>
        )}
      </div>
    </section>
  );
}

// ── Profil ───────────────────────────────────────────────────────────

function ProfileTab() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['cp', 'profile'], queryFn: customerPanel.profile });
  const [f, setF] = useState({ fullName: '', companyName: '', phone: '', taxId: '', taxOffice: '', province: '', district: '', notifyEmail: true, notifyWhatsapp: true });
  useEffect(() => {
    if (data) setF({ fullName: data.fullName, companyName: data.companyName ?? '', phone: data.phone, taxId: data.taxId ?? '', taxOffice: data.taxOffice ?? '', province: data.province, district: data.district, notifyEmail: data.notifyEmail, notifyWhatsapp: data.notifyWhatsapp });
  }, [data]);
  const save = useMutation({
    mutationFn: () =>
      customerPanel.updateProfile({ fullName: f.fullName.trim(), companyName: f.companyName.trim() || null, phone: f.phone.trim(), taxId: f.taxId.trim() || null, taxOffice: f.taxOffice.trim() || null, province: f.province, district: f.district, notifyEmail: f.notifyEmail, notifyWhatsapp: f.notifyWhatsapp }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['cp', 'profile'] });
      toast.success('Profil kaydedildi');
    },
    onError: (e) => toast.error('Kaydedilemedi', apiErrorMessage(e)),
  });
  if (!data) return <LoadingBlock rows={4} />;
  return (
    <section className="space-y-3">
      <h2 className="text-base font-semibold">Profilim</h2>
      <form
        className="card space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (f.fullName.trim().length >= 2 && validPhone(f.phone)) save.mutate();
        }}
      >
        <p className="text-xs text-slate-500">{data.email}</p>
        <label className="block">
          <span className="label">Ad soyad</span>
          <input className="input" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} />
        </label>
        {data.accountType === 'corporate' && (
          <label className="block">
            <span className="label">Unvan</span>
            <input className="input" value={f.companyName} onChange={(e) => setF({ ...f, companyName: e.target.value })} />
          </label>
        )}
        <label className="block">
          <span className="label">Telefon</span>
          <FormatInput kind="phone" className="input" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        </label>
        <LocationPicker province={f.province} district={f.district} idPrefix="pf" onChange={(province, district) => setF((x) => ({ ...x, province, district }))} />
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="label">Vergi / T.C. no (isteğe bağlı)</span>
            <input className="input" inputMode="numeric" maxLength={11} value={f.taxId} onChange={(e) => setF({ ...f, taxId: e.target.value.replace(/\D/g, '') })} />
          </label>
          <label className="block">
            <span className="label">Vergi dairesi</span>
            <input className="input" value={f.taxOffice} onChange={(e) => setF({ ...f, taxOffice: e.target.value })} />
          </label>
        </div>
        <fieldset className="space-y-1">
          <span className="label">Bildirim tercihlerim</span>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={f.notifyEmail} onChange={(e) => setF({ ...f, notifyEmail: e.target.checked })} /> İş ve randevu bilgilendirmelerini e-posta ile al
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={f.notifyWhatsapp} onChange={(e) => setF({ ...f, notifyWhatsapp: e.target.checked })} /> WhatsApp ile al
          </label>
          <p className="text-xs text-slate-400">Yalnız siparişinizle ilgili bilgilendirmeler gönderilir; kampanya/reklam mesajı gönderilmez. WhatsApp iletileri yurt dışındaki sunuculardan geçer.</p>
        </fieldset>
        <button className="btn-primary w-full" disabled={save.isPending}>
          {save.isPending && <Spinner />} Kaydet
        </button>
      </form>
      {/* Parola, iki adımlı doğrulama ve e-posta doğrulaması: işletme hesaplarıyla aynı bileşen ve kural. */}
      <SecurityPanel />
    </section>
  );
}

