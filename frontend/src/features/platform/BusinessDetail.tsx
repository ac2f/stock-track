import { telHref } from '../../lib/phone';
import { FormatInput } from '../../components/ui/FormatInput';
import { useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { approveBusiness, updateBusiness, type BusinessAdminPatch, type BusinessRow } from '../../api/platform.api';
import { assignOwner, fetchBusiness, fetchOwners, removeBusiness, restoreBusiness, updateBusinessInfo } from '../../api/owners.api';
import { fetchLimitsOverview, fetchPlans } from '../../api/licensing.api';
import { fetchManagedShops } from '../../api/shops.api';
import { LocationPicker } from '../../components/network/LocationPicker';
import { LoadingBlock, SkeletonLines, Spinner } from '../../components/ui/Loading';
import { SaveBar } from '../../components/ui/SectionLayout';
import { useUrlField } from '../../hooks/useUrlState';
import { agoFrom, daysLeftText } from '../../lib/ago';
import { sameName } from '../../lib/search';
import { SHOP_FEATURES } from '../../lib/shop';
import { apiErrorMessage, toast } from '../../lib/toast';
import { ShopPanel } from '../team/TeamPage';
import { OnlineDot, StatusBadge } from './BusinessesTab';
import { BusinessDevices, LimitBadges, LimitsPanel } from './LimitsPanel';
import { OWNER_STATUS } from './OwnersTab';
import { useEnterBusiness } from './useEnterBusiness';

const TABS = [
  ['bilgi', 'Bilgiler'],
  ['sahip', 'Sahip'],
  ['ekip', 'Kullanıcılar'],
  ['paket', 'Paket ve limitler'],
  ['ozellik', 'Özellikler'],
  ['cihaz', 'Cihazlar'],
] as const;
type Tab = (typeof TABS)[number][0];

/** Tek işletme: bütün bilgileri buradan düzenlenir; kayıtları için "İşletmeye gir". */
export function BusinessDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const qc = useQueryClient();
  const [tab, setTab] = useUrlField<Tab>('sayfa', 'bilgi', TABS.map((t) => t[0]));
  const { data: b, isError, error } = useQuery({ queryKey: ['platform', 'business', id], queryFn: () => fetchBusiness(id) });
  const { enter, busy: entering } = useEnterBusiness();
  const refresh = () => void qc.invalidateQueries({ queryKey: ['platform'] });
  const act = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: refresh,
    onError: (e) => toast.error('Yapılamadı', apiErrorMessage(e)),
  });
  const patch = (p: BusinessAdminPatch) => act.mutate(() => updateBusiness(id, p));

  const back = (
    <button type="button" onClick={onBack} className="mb-2 flex min-h-[36px] items-center gap-1 text-sm font-medium text-blue-700 dark:text-blue-300">
      <span aria-hidden>‹</span> Bütün işletmeler
    </button>
  );
  if (isError) return <>{back}<p className="card text-sm text-red-700 dark:text-red-300">{apiErrorMessage(error, 'İşletme yüklenemedi.')}</p></>;
  if (!b) return <>{back}<LoadingBlock rows={4} /></>;

  return (
    <div>
      {back}
      <div className="card mb-3 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
              <OnlineDot on={b.online} /> {b.name} <StatusBadge b={b} />
            </h2>
            <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
              {b.owner?.name ?? 'Sahibi yazılmamış'} · {b.plan}, {daysLeftText(b.daysLeft)}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Son giriş {agoFrom(b.lastLoginAt)} · son işlem {agoFrom(b.lastActivityAt)} · kayıt {new Date(b.createdAt).toLocaleDateString('tr-TR')}
            </p>
          </div>
          {!b.removedAt && (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-primary" disabled={!!entering} onClick={() => void enter(b.id)}>
                {entering ? <Spinner /> : 'İşletmeye gir'}
              </button>
              {b.status === 'pending' ? (
                <button type="button" className="btn-success" disabled={act.isPending} onClick={() => act.mutate(() => approveBusiness(id))}>
                  Onayla
                </button>
              ) : b.status === 'suspended' ? (
                <button type="button" className="btn-success" disabled={act.isPending} onClick={() => patch({ status: 'active' })}>
                  Askıdan al
                </button>
              ) : (
                <button type="button" className="btn-secondary" disabled={act.isPending} onClick={() => patch({ isActive: !b.isActive })} title="Pasif işletmeye ekibi giremez; verisi durur.">
                  {b.isActive ? 'Pasife al' : 'Etkinleştir'}
                </button>
              )}
            </div>
          )}
        </div>
        {b.removedAt && (
          <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-900 dark:bg-red-950/40 dark:text-red-100">
            <span className="min-w-0 flex-1">
              {agoFrom(b.removedAt)} silindi; kimse giremez. {b.purgeAt && `${new Date(b.purgeAt).toLocaleDateString('tr-TR')} gününe kadar geri alınabilir, sonra yedek alınıp kalıcı silinir.`}
            </span>
            <button type="button" className="btn-secondary" disabled={act.isPending} onClick={() => act.mutate(() => restoreBusiness(id))}>
              Geri al
            </button>
          </div>
        )}
      </div>
      {!b.removedAt && (
        <>
          <div role="tablist" className="mb-3 flex gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-700">
            {TABS.map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`-mb-px min-h-[44px] shrink-0 border-b-2 px-3 text-sm md:min-h-[38px] ${tab === k ? 'border-blue-600 font-semibold text-blue-800 dark:text-blue-200' : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-300'}`}>
                {label}
              </button>
            ))}
          </div>
          {tab === 'bilgi' && <InfoTab key={b.id} b={b} onSaved={refresh} />}
          {tab === 'sahip' && <OwnerTab b={b} busy={act.isPending} assign={(ownerId) => act.mutate(() => assignOwner(id, ownerId))} />}
          {tab === 'ekip' && <TeamTab id={id} />}
          {tab === 'paket' && <PlanTab key={`${b.plan}${b.subscriptionUntil}`} b={b} busy={act.isPending} patch={patch} />}
          {tab === 'ozellik' && <FeaturesTab b={b} busy={act.isPending} patch={patch} />}
          {tab === 'cihaz' && (
            <div className="card">
              <BusinessDevices shopId={b.parentShopId ?? b.id} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

const INFO = [
  ['name', 'İşletme adı'],
  ['legalName', 'Ünvan'],
  ['contactPerson', 'Yetkili kişi'],
  ['phone', 'Telefon'],
  ['email', 'E-posta'],
  ['website', 'Web sitesi'],
] as const;

function InfoTab({ b, onSaved }: { b: BusinessRow; onSaved: () => void }) {
  const initial = { name: b.name, legalName: b.legalName ?? '', contactPerson: b.contactPerson ?? '', phone: b.phone ?? '', email: b.email ?? '', website: b.website ?? '', province: b.province ?? '', district: b.district ?? '', addressLine: b.addressLine ?? '', adminNote: b.adminNote ?? '' };
  const [base, setBase] = useState(initial);
  const [f, setF] = useState(initial);
  const [deleting, setDeleting] = useState(false);
  const dirty = (Object.keys(f) as (keyof typeof f)[]).filter((k) => f[k] !== base[k]);
  const save = useMutation({
    mutationFn: async () => {
      const info = Object.fromEntries(dirty.filter((k) => k !== 'adminNote').map((k) => [k, k === 'name' ? f[k] : f[k] || null]));
      if (Object.keys(info).length) await updateBusinessInfo(b.id, info);
      if (dirty.includes('adminNote')) await updateBusiness(b.id, { adminNote: f.adminNote || null });
    },
    onSuccess: () => {
      setBase(f);
      onSaved();
    },
    onError: (e) => toast.error('Kaydedilemedi', apiErrorMessage(e)),
  });
  return (
    <div>
      <div className="card space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          {INFO.map(([k, label]) => (
            <label key={k} className="block">
              <span className="label">{label}</span>
              <FormatInput kind={k === 'phone' || k === 'email' || k === 'website' ? k : 'name'} className="input" value={f[k]} maxLength={k === 'website' ? 200 : k === 'phone' ? 40 : 120} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
            </label>
          ))}
        </div>
        <LocationPicker province={f.province} district={f.district} idPrefix="platform-biz" onChange={(province, district) => setF({ ...f, province, district })} />
        <label className="block">
          <span className="label">Açık adres</span>
          <input className="input" value={f.addressLine} maxLength={300} onChange={(e) => setF({ ...f, addressLine: e.target.value })} />
        </label>
        <label className="block">
          <span className="label">Not (işletme görmez)</span>
          <textarea className="input min-h-[64px] py-2" value={f.adminNote} maxLength={2000} onChange={(e) => setF({ ...f, adminNote: e.target.value })} />
        </label>
      </div>
      <SaveBar show={dirty.length > 0} busy={save.isPending} onSave={() => save.mutate()} onCancel={() => setF(base)} />
      <div className="mt-6">
        {deleting ? (
          <DeleteForm b={b} onCancel={() => setDeleting(false)} onDone={onSaved} />
        ) : (
          <button type="button" className="btn-danger-soft" onClick={() => setDeleting(true)}>
            İşletmeyi sil
          </button>
        )}
      </div>
    </div>
  );
}

function DeleteForm({ b, onCancel, onDone }: { b: BusinessRow; onCancel: () => void; onDone: () => void }) {
  const [typed, setTyped] = useState('');
  const del = useMutation({ mutationFn: () => removeBusiness(b.id, typed), onSuccess: onDone });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (sameName(typed, b.name)) del.mutate();
  };
  return (
    <form onSubmit={submit} className="card space-y-3 border-red-300 dark:border-red-800">
      <h3 className="font-semibold">{b.name} silinsin mi?</h3>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        {b.parentShopId ? 'Şube' : 'İşletme ve şubeleri'} hemen kapanır: ekibi giremez, teklif bağlantıları ve vitrini çalışmaz. 30 gün içinde geri alabilirsiniz. Sonra yedek alınır ve bütün kayıtları kalıcı silinir.
      </p>
      <label className="block">
        <span className="label">Onaylamak için işletmenin adını yazın</span>
        <input className="input" value={typed} autoFocus autoComplete="off" onChange={(e) => setTyped(e.target.value)} placeholder={b.name} />
      </label>
      {del.isError && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-300">
          {apiErrorMessage(del.error)}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" className="btn-danger" disabled={!sameName(typed, b.name) || del.isPending}>
          İşletmeyi sil
        </button>
        <button type="button" className="btn-secondary" onClick={onCancel}>
          Vazgeç
        </button>
      </div>
    </form>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 py-1.5 text-sm">
      <dt className="w-28 shrink-0 text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

function OwnerTab({ b, busy, assign }: { b: BusinessRow; busy: boolean; assign: (ownerId: string) => void }) {
  const owners = useQuery({ queryKey: ['platform', 'owners'], queryFn: fetchOwners });
  const [to, setTo] = useState('');
  const o = b.owner;
  return (
    <div className="card space-y-4">
      {o ? (
        <dl>
          <Row label={o.kind === 'company' ? 'Ünvan' : 'Ad soyad'}>
            {o.name} <span className={`badge ml-1 ${OWNER_STATUS[o.status as keyof typeof OWNER_STATUS]?.cls ?? ''}`}>{OWNER_STATUS[o.status as keyof typeof OWNER_STATUS]?.label}</span>
          </Row>
          <Row label="Telefon">{o.phone ? <a className="text-blue-700 hover:underline dark:text-blue-300" href={telHref(o.phone)}>{o.phone}</a> : 'yazılmamış'}</Row>
          <Row label="E-posta">{o.email ? <a className="text-blue-700 hover:underline dark:text-blue-300" href={`mailto:${o.email}`}>{o.email}</a> : 'yazılmamış'}</Row>
        </dl>
      ) : (
        <p className="text-sm text-slate-600 dark:text-slate-300">Bu işletmenin sahibi yazılmamış.</p>
      )}
      <div className="flex flex-wrap items-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-700">
        <label className="block min-w-0 flex-1 basis-52">
          <span className="label">{o ? 'Başka sahibe geçir (şubeleriyle)' : 'Sahibini seçin'}</span>
          <select className="input" value={to} onChange={(e) => setTo(e.target.value)}>
            <option value="">Seçin…</option>
            {(owners.data ?? []).filter((x) => x.id !== o?.id).map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn-secondary" disabled={!to || busy} onClick={() => { assign(to); setTo(''); }}>
          Sahibi değiştir
        </button>
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400">Sahibin bilgileri soldaki Sahipler bölümünden düzenlenir.</p>
    </div>
  );
}

function TeamTab({ id }: { id: string }) {
  const { data } = useQuery({ queryKey: ['managed-shops'], queryFn: fetchManagedShops });
  const shop = data?.find((s) => s.id === id);
  if (!data) return <div className="card"><SkeletonLines rows={4} /></div>;
  if (!shop) return <p className="card text-sm">Ekip bilgisi bulunamadı. Sayfayı yenileyin.</p>;
  return <ShopPanel shop={shop} />;
}

function PlanTab({ b, busy, patch }: { b: BusinessRow; busy: boolean; patch: (p: BusinessAdminPatch) => void }) {
  const plans = useQuery({ queryKey: ['platform', 'plans'], queryFn: fetchPlans });
  const limits = useQuery({ queryKey: ['platform', 'limits'], queryFn: fetchLimitsOverview });
  const row = limits.data?.find((r) => r.shopId === b.id);
  const [plan, setPlan] = useState(b.plan);
  const [until, setUntil] = useState(b.subscriptionUntil ?? '');
  const dirty = plan !== b.plan || until !== (b.subscriptionUntil ?? '');
  if (b.parentShopId) return <p className="card text-sm text-slate-600 dark:text-slate-300">Şubenin paketi, süresi ve limitleri ana işletmesinden gelir.</p>;
  return (
    <div className="space-y-3">
      <div className="card space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="label">Paket</span>
            <select className="input" value={plan} onChange={(e) => setPlan(e.target.value)}>
              {!plans.data?.some((p) => p.key === plan) && <option value={plan}>{plan}</option>}
              {plans.data?.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="label">Son gün (boşsa süresiz), {daysLeftText(b.daysLeft)}</span>
            <input className="input" type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={() => patch({ extendDays: 30 })}>
            30 gün uzat
          </button>
          <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={() => patch({ extendDays: 365 })}>
            1 yıl uzat
          </button>
          {b.status === 'active' && (
            <button type="button" className="btn-danger-soft btn-sm" disabled={busy} title="Ekibi giremez ve rehberden kalkar; verisi durur." onClick={() => patch({ status: 'suspended' })}>
              Askıya al
            </button>
          )}
        </div>
        <LimitBadges row={row} />
      </div>
      {/* Yalnız değişen alan gönderilir: paket değişince bitişi paketin süresi belirleyebilsin. */}
      <SaveBar show={dirty} busy={busy} onCancel={() => { setPlan(b.plan); setUntil(b.subscriptionUntil ?? ''); }} onSave={() => patch({ ...(plan !== b.plan ? { plan } : {}), ...(until !== (b.subscriptionUntil ?? '') ? { subscriptionUntil: until || null } : {}) })} />
      {limits.isLoading ? <LoadingBlock rows={2} /> : row && <LimitsPanel row={row} />}
    </div>
  );
}

function FeaturesTab({ b, busy, patch }: { b: BusinessRow; busy: boolean; patch: (p: BusinessAdminPatch) => void }) {
  return (
    <div className="card divide-y divide-slate-100 dark:divide-slate-700">
      <label className="flex min-h-[44px] cursor-pointer items-center gap-3 py-2 text-sm">
        <input type="checkbox" className="h-5 w-5" checked={b.directoryVisible} disabled={busy} onChange={(e) => patch({ directoryVisible: e.target.checked })} />
        İşletme rehberinde görünsün
      </label>
      {SHOP_FEATURES.map((f) => (
        <label key={f.key} className="flex cursor-pointer items-start gap-3 py-2 text-sm">
          <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" checked={b.features[f.key]} disabled={busy} onChange={(e) => patch({ features: { [f.key]: e.target.checked } })} />
          <span className="min-w-0">
            <span className="block font-medium">{f.label}</span>
            <span className="block text-xs text-slate-500 dark:text-slate-400">{f.hint}</span>
          </span>
        </label>
      ))}
    </div>
  );
}
