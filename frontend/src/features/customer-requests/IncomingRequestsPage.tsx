import { SlideIn } from '../../components/motion/SlideIn';
import { slideTabs } from '../../components/motion/slideTabs';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { customerRequests, type AccountLink, type IncomingRequest } from '../../api/customerRequests.api';
import { openRequestAttachment } from '../../api/customerPanel.api';
import { MaterialsShareToggle } from '../customers/MaterialsShareToggle';
import { Can, NoAccess } from '../../components/Can';
import { confirmDialog } from '../../components/ConfirmDialog';
import { CustomerPicker } from '../../components/CustomerPicker';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingBlock, Spinner } from '../../components/ui/Loading';
import { PageHeader } from '../../components/ui/PageHeader';
import { useAuth } from '../../context/AuthContext';
import { useUrlField } from '../../hooks/useUrlState';
import { formatDate, formatDateTime, formatMoney } from '../../lib/format';
import { apiErrorMessage, toast } from '../../lib/toast';

type Tab = 'requests' | 'links' | 'activity';
const STATUS_LABEL: Record<string, string> = {
  new: 'Yeni',
  seen: 'Görüldü',
  converting: 'Çevriliyor',
  quoted: 'Teklif verildi',
  declined: 'Reddedildi',
  cancelled: 'Müşteri iptal etti',
};
const ACTION_LABEL: Record<string, string> = { accepted: 'onayladı', rejected: 'reddetti', revision: 'revizyon istedi' };

/**
 * Gelen talepler: sisteme kayıtlı müşteri hesaplarından gelen teklif talepleri, müşterilerin teklif yanıtları
 * ve müşteri hesabı ↔ cari kaydı bağları. Yetki: teklif (talepler), müşteri (bağlama). Müşteri hesabının
 * kendisi görünmez; işletme yalnız kendisine gönderilen talepteki bilgileri ve bağlı hesabın ad/telefonunu görür.
 */
export function IncomingRequestsPage() {
  const { can } = useAuth();
  const [tab, setTab] = useUrlField<Tab>('tab', 'requests', ['requests', 'links', 'activity']);
  const { data: sum } = useQuery({ queryKey: ['customer-requests', 'summary'], queryFn: customerRequests.summary, refetchInterval: 60_000 });
  const tabs: { id: Tab; label: string; n?: number }[] = [
    { id: 'requests', label: 'Talepler', n: sum?.newRequests },
    { id: 'activity', label: 'Teklif yanıtları' },
    ...(can('customers') ? [{ id: 'links' as Tab, label: 'Hesap bağlama', n: sum?.linkRequests }] : []),
  ];
  return (
    <div>
      <PageHeader icon="📥" title="Gelen talepler" subtitle="Müşteri hesaplarından ve vitrininizden gelen teklif talepleri; tek tıkla teklif taslağına çevrilir." />
      <div ref={slideTabs} className="mb-4 flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 dark:bg-slate-800" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`min-h-[40px] shrink-0 rounded-lg px-4 text-sm font-medium ${tab === t.id ? 'bg-white shadow-sm dark:bg-slate-700' : 'text-slate-600 dark:text-slate-300'}`}
          >
            {t.label}
            {!!t.n && <span className="ml-1.5 rounded-full bg-red-600 px-1.5 text-[11px] font-bold text-white">{t.n}</span>}
          </button>
        ))}
      </div>
      <SlideIn index={tabs.findIndex((t) => t.id === tab)}>
        {tab === 'requests' && <RequestsList />}
        {tab === 'activity' && <Activity />}
        {tab === 'links' && (
          <Can module="customers" fallback={<NoAccess what="Hesap bağlama" />}>
            <Links />
          </Can>
        )}
      </SlideIn>
    </div>
  );
}

function RequestsList() {
  const [status, setStatus] = useState('open');
  const [openId, setOpenId] = useState<string | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ['customer-requests', 'list', status], queryFn: () => customerRequests.list(status) });
  if (openId) return <RequestDetail id={openId} onBack={() => setOpenId(null)} />;
  return (
    <div className="space-y-3">
      <select className="input !w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Durum">
        <option value="open">Yanıt bekleyenler</option>
        <option value="quoted">Teklif verilenler</option>
        <option value="declined">Reddedilenler</option>
        <option value="cancelled">İptaller</option>
        <option value="all">Tümü</option>
      </select>
      {isLoading && <LoadingBlock rows={3} />}
      {data?.items.length === 0 && <EmptyState icon="📥" title="Talep yok" hint="Müşteriler rehberinizden talep gönderince burada görünür." />}
      <ul className="space-y-2">
        {data?.items.map((r) => (
          <li key={r.id}>
            <button className="card w-full text-left" onClick={() => setOpenId(r.id)}>
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium">{r.title}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${r.status === 'new' ? 'bg-red-100 text-red-800' : 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200'}`}>{STATUS_LABEL[r.status] ?? r.status}</span>
              </div>
              <p className="text-xs text-slate-500">
                {r.source === 'showcase' && <FromShowcase />}
                {r.contact.companyName || r.contact.name} · {r.contact.phone} · {formatDateTime(r.createdAt)}
              </p>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Üye olmadan, vitrin sayfasından gelen istek. */
const FromShowcase = () => <span className="mr-1.5 rounded-full bg-sky-100 px-2 py-0.5 font-medium text-sky-900 dark:bg-sky-900/40 dark:text-sky-200">🪪 vitrinden</span>;

function RequestDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { can } = useAuth();
  const { data } = useQuery({ queryKey: ['customer-requests', 'detail', id], queryFn: () => customerRequests.get(id) });
  const [pick, setPick] = useState('');
  const [reason, setReason] = useState('');
  const refresh = () => void qc.invalidateQueries({ queryKey: ['customer-requests'] });
  const convert = useMutation({
    mutationFn: () => customerRequests.convert(id, pick || undefined),
    onSuccess: (r) => {
      refresh();
      toast.success('Teklif taslağı açıldı', r.customerCreated ? 'Müşteri kaydı da oluşturuldu.' : `${r.quoteNo}`);
      // Vitrin isteğinde satır dolu gelir: işletme fiyatı kontrol etsin diye yalnız o teklif açılır.
      navigate(data?.source === 'showcase' ? `/quotes?q=${encodeURIComponent(r.quoteNo)}` : '/quotes');
    },
    onError: (e) => toast.error('Teklife çevrilemedi', apiErrorMessage(e)),
  });
  const decline = useMutation({
    mutationFn: () => customerRequests.decline(id, reason.trim()),
    onSuccess: () => {
      refresh();
      onBack();
    },
    onError: (e) => toast.error('Reddedilemedi', apiErrorMessage(e)),
  });
  if (!data) return <LoadingBlock rows={4} />;
  const fromShowcase = data.source === 'showcase';
  const open = data.status === 'new' || data.status === 'seen';
  return (
    <div className="space-y-3">
      <button className="text-sm text-blue-700 hover:underline" onClick={onBack}>
        ← Talepler
      </button>
      <div className="card space-y-2">
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-base font-semibold">{data.title}</h2>
          <span className="text-xs text-slate-500">{STATUS_LABEL[data.status] ?? data.status}</span>
        </div>
        <p className="whitespace-pre-wrap text-sm">{data.description}</p>
        {fromShowcase ? (
          <p className="text-xs text-slate-500">
            <FromShowcase />
            {data.pick?.estimate != null && data.pick.currency
              ? `Vitrinde gördüğü tahmini tutar: ${formatMoney(data.pick.estimate, data.pick.currency)}`
              : 'Vitrinde bu ölçü için fiyat görmedi.'}
          </p>
        ) : (
        <p className="text-xs text-slate-500">
          {data.quantity} adet{data.widthMm && data.heightMm ? ` · ${data.widthMm}×${data.heightMm} mm` : ''}
          {data.materialPreference ? ` · ${data.materialPreference}` : ''}
        </p>
        )}
        <div className="rounded-lg bg-slate-50 p-2 text-sm dark:bg-slate-800/60">
          <b>{data.contact.companyName || data.contact.name}</b>
          {data.contact.companyName && <span> ({data.contact.name})</span>}
          <br />
          <a className="text-blue-700" href={`tel:${data.contact.phone}`}>
            {data.contact.phone}
          </a>
          {[data.contact.email, [data.contact.district, data.contact.province].filter(Boolean).join('/')].filter(Boolean).map((x) => ` · ${x}`)}
          {data.billing && (
            <span className="block text-xs text-slate-500">
              Vergi bilgisi: {data.billing.taxId ?? '—'} {data.billing.taxOffice ? `/ ${data.billing.taxOffice}` : ''}
            </span>
          )}
        </div>
        {!!data.attachments?.length && (
          <ul className="flex flex-wrap gap-2">
            {data.attachments.map((a) => (
              <li key={a.id}>
                <button className="btn-secondary btn-sm" onClick={() => void openRequestAttachment(data.id, a.id, true)}>
                  📎 {a.fileName}
                </button>
              </li>
            ))}
          </ul>
        )}
        {data.quote && (
          <p className="text-sm">
            Teklif {data.quote.quoteNo} ({data.quote.status}) · {formatMoney(data.quote.total, data.quote.currency)}
          </p>
        )}
        {data.declineReason && <p className="text-sm text-slate-500">Ret notu: {data.declineReason}</p>}
      </div>
      {open && can('quotes', 'write') && (
        <div className="card space-y-3">
          {!!data.matches?.length && (
            <label className="block">
              <span className="label">Müşteri kaydı (aynı telefonla eşleşenler)</span>
              <select className="input" value={pick} onChange={(e) => setPick(e.target.value)}>
                <option value="">Otomatik: telefonla eşleşeni kullan, yoksa yeni aç</option>
                {data.matches.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.companyName || m.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button className="btn-primary w-full" disabled={convert.isPending} onClick={() => convert.mutate()}>
            {convert.isPending && <Spinner />} Teklif taslağına çevir
          </button>
          <div className="flex gap-2">
            <input className="input flex-1" placeholder={fromShowcase ? 'Kendiniz için kısa not (ops.)' : 'Reddederken müşteriye kısa not (ops.)'} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
            <button
              className="btn-secondary"
              disabled={decline.isPending}
              onClick={async () => {
                if (await confirmDialog({ title: 'Talep reddedilsin mi?', message: fromShowcase ? 'İstek vitrinden geldi: kişiye haber gitmez, isterseniz telefonla arayın.' : 'Müşteri panelinde "yanıtlanamadı" görünür.', confirmText: 'Reddet' })) decline.mutate();
              }}
            >
              Reddet
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Activity() {
  const { data, isLoading } = useQuery({ queryKey: ['customer-requests', 'activity'], queryFn: customerRequests.activity });
  if (isLoading) return <LoadingBlock rows={3} />;
  if (!data?.length) return <EmptyState icon="💬" title="Henüz yanıt yok" hint="Müşteriler tekliflerinizi onaylayınca, reddedince ya da değişiklik isteyince burada görünür." />;
  return (
    <ul className="space-y-2">
      {data.map((a) => (
        <li key={a.id} className="card text-sm">
          <b>{a.customerName ?? 'Müşteri'}</b> {a.quote.quoteNo} teklifini {ACTION_LABEL[a.action] ?? a.action}
          <span className="block text-xs text-slate-500">{formatDateTime(a.at)}</span>
          {a.note && <span className="mt-1 block whitespace-pre-wrap">{a.note}</span>}
        </li>
      ))}
    </ul>
  );
}

function Links() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['customer-requests', 'links'], queryFn: customerRequests.links });
  const [inviteFor, setInviteFor] = useState('');
  const [code, setCode] = useState<{ code: string; expiresAt: string; name: string } | null>(null);
  const refresh = () => void qc.invalidateQueries({ queryKey: ['customer-requests'] });
  const invite = useMutation({
    mutationFn: () => customerRequests.invite(inviteFor),
    onSuccess: (r) => {
      setCode({ code: r.code, expiresAt: r.expiresAt, name: r.customer.name });
      refresh();
    },
    onError: (e) => toast.error('Kod üretilemedi', apiErrorMessage(e)),
  });
  const act = useMutation({
    mutationFn: (p: { kind: 'approve' | 'decline' | 'revoke'; link: AccountLink; customerId?: string }) =>
      p.kind === 'approve' ? customerRequests.approve(p.link.id, p.customerId!) : p.kind === 'decline' ? customerRequests.declineLink(p.link.id) : customerRequests.revoke(p.link.id),
    onSuccess: refresh,
    onError: (e) => toast.error('İşlem yapılamadı', apiErrorMessage(e)),
  });
  return (
    <div className="space-y-4">
      <section className="card space-y-2">
        <h2 className="text-base font-semibold">Müşteri kaydını hesaba bağla</h2>
        <p className="text-xs text-slate-500">
          Cari kaydı seçip davet kodu üretin ve müşteriye iletin (telefon, mesaj). Müşteri kodu panelinde girince bakiye ve ekstresini görür. Kod 7 gün geçerli ve tek kullanımlıktır.
        </p>
        <CustomerPicker onChange={(id) => setInviteFor(id)} />
        <button className="btn-primary" disabled={!inviteFor || invite.isPending} onClick={() => invite.mutate()}>
          Davet kodu üret
        </button>
        {code && (
          <p className="rounded-lg bg-emerald-50 p-3 text-sm dark:bg-emerald-950/30">
            {code.name} için kod: <b className="font-mono text-lg tracking-widest">{code.code}</b>
            <span className="block text-xs text-slate-500">Son kullanma: {formatDate(code.expiresAt)}. Bu kod bir daha gösterilmez.</span>
          </p>
        )}
      </section>
      {isLoading && <LoadingBlock rows={2} />}
      <ul className="space-y-2">
        {data?.map((l) => (
          <li key={l.id} className="card space-y-2 text-sm">
            {l.status === 'requested' && (
              <>
                <p>
                  <b>{l.account?.companyName || l.account?.fullName}</b> cari hesabına bağlanmak istiyor · {l.account?.phone}
                  {l.note ? ` — "${l.note}"` : ''}
                </p>
                <PickApprove link={l} onApprove={(customerId) => act.mutate({ kind: 'approve', link: l, customerId })} />
                <button className="btn-secondary btn-sm" onClick={() => act.mutate({ kind: 'decline', link: l })}>
                  Reddet
                </button>
              </>
            )}
            {l.status === 'active' && (
              <div className="flex items-center justify-between gap-2">
                <span>
                  <b>{l.customer?.name}</b> ↔ {l.account?.companyName || l.account?.fullName} (bağlı)
                </span>
                <button
                  className="btn-secondary btn-sm"
                  onClick={async () => {
                    if (await confirmDialog({ title: 'Bağ kaldırılsın mı?', message: 'Müşteri bu cariyi artık göremez.', confirmText: 'Kaldır' })) act.mutate({ kind: 'revoke', link: l });
                  }}
                >
                  Kaldır
                </button>
              </div>
            )}
            {l.status === 'active' && l.customer && <MaterialsShareToggle customerId={l.customer.id} />}
            {l.status === 'invited' && (
              <div className="flex items-center justify-between gap-2">
                <span>
                  <b>{l.customer?.name}</b> için açık davet (kod yalnız üretildiği anda görünür)
                </span>
                <button className="btn-secondary btn-sm" onClick={() => act.mutate({ kind: 'revoke', link: l })}>
                  İptal
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function PickApprove({ link, onApprove }: { link: AccountLink; onApprove: (customerId: string) => void }) {
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  return (
    <div className="space-y-2">
      {!!link.suggestions.length && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          Aynı telefonla kayıtlı:
          {link.suggestions.map((s) => (
            <button key={s.id} className={`btn-secondary btn-sm ${id === s.id ? 'ring-2 ring-blue-500' : ''}`} onClick={() => (setId(s.id), setName(s.companyName || s.name))}>
              {s.companyName || s.name}
            </button>
          ))}
        </div>
      )}
      <CustomerPicker onChange={(v, n) => (setId(v), setName(n ?? ''))} />
      <button className="btn-primary btn-sm" disabled={!id} onClick={() => onApprove(id)}>
        {name ? `"${name}" kaydına bağla ve onayla` : 'Seçilen kayda bağla ve onayla'}
      </button>
    </div>
  );
}

export type { IncomingRequest };
