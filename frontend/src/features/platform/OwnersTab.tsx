import { FormatInput } from '../../components/ui/FormatInput';
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createOwner, deleteOwner, fetchOwners, mergeOwner, updateOwner, type OwnerPatch, type OwnerRow } from '../../api/owners.api';
import { confirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingBlock } from '../../components/ui/Loading';
import { SearchInput } from '../../components/ui/SearchInput';
import { apiErrorMessage, toast } from '../../lib/toast';
import { fold } from '../../lib/search';

export const OWNER_STATUS: Record<OwnerRow['status'], { label: string; cls: string }> = {
  draft: { label: 'Bakılmadı', cls: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200' },
  pending: { label: 'Onay bekliyor', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200' },
  approved: { label: 'Onaylı', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200' },
};

/** İşletme sahipleri: şahıs ya da firma, iletişim ve işletmeleri. */
export function OwnersTab({ openBusiness }: { openBusiness: (id: string) => void }) {
  const { data, isLoading } = useQuery({ queryKey: ['platform', 'owners'], queryFn: fetchOwners });
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const rows = useMemo(() => {
    const q = fold(search);
    return (data ?? []).filter((o) => !q || fold([o.name, o.contactPerson, o.phone, o.phone?.replace(/\D/g, ''), o.email, ...o.shops.map((s) => s.name)].filter(Boolean).join(' ')).includes(q));
  }, [data, search]);
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <SearchInput value={search} onChange={setSearch} placeholder="Ad, ünvan, telefon, işletme ara…" />
        </div>
        <button type="button" className="btn-secondary shrink-0" onClick={() => setAdding((a) => !a)}>
          + Sahip
        </button>
      </div>
      {adding && (
        <div className="card">
          <OwnerForm all={data ?? []} onDone={() => setAdding(false)} />
        </div>
      )}
      {isLoading && <LoadingBlock rows={3} />}
      {data && !rows.length && <EmptyState icon="👤" title={search ? 'Bu aramayla sahip yok' : 'Henüz sahip kaydı yok'} />}
      {!!rows.length && (
        <ul className="card divide-y divide-slate-100 overflow-hidden p-0 dark:divide-slate-700">
          {rows.map((o) => (
            <li key={o.id}>
              <button type="button" aria-expanded={open === o.id} onClick={() => setOpen(open === o.id ? null : o.id)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-700/40">
                <span className="min-w-0 flex-1 basis-56">
                  <span className="font-medium">{o.name}</span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400">
                    {[o.kind === 'company' ? `Firma${o.contactPerson ? `, yetkili ${o.contactPerson}` : ''}` : 'Şahıs', o.phone, o.email].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span className="text-xs text-slate-600 dark:text-slate-300">{o.shops.length ? o.shops.map((s) => s.name).join(', ') : 'işletmesi yok'}</span>
                <span className={`badge ${OWNER_STATUS[o.status].cls}`}>{OWNER_STATUS[o.status].label}</span>
              </button>
              {open === o.id && (
                <div className="border-t border-slate-100 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-900/30">
                  <OwnerForm key={o.id} owner={o} all={data ?? []} onDone={() => setOpen(null)} openBusiness={openBusiness} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function OwnerForm({ owner, all, onDone, openBusiness }: { owner?: OwnerRow; all: OwnerRow[]; onDone: () => void; openBusiness?: (id: string) => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<OwnerPatch>({
    kind: owner?.kind ?? 'person',
    name: owner?.name ?? '',
    contactPerson: owner?.contactPerson ?? '',
    phone: owner?.phone ?? '',
    email: owner?.email ?? '',
    note: owner?.note ?? '',
  });
  const [into, setInto] = useState('');
  const run = useMutation({
    mutationFn: async (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['platform'] });
      onDone();
    },
    onError: (e) => toast.error('Kaydedilemedi', apiErrorMessage(e)),
  });
  const company = f.kind === 'company';
  const save = (extra: OwnerPatch = {}) => {
    const body: OwnerPatch = { ...f, contactPerson: company ? f.contactPerson : null, ...extra };
    run.mutate(() => (owner ? updateOwner(owner.id, body) : createOwner(body)));
  };
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="label">Tür</span>
          <select className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as OwnerRow['kind'] })}>
            <option value="person">Şahıs</option>
            <option value="company">Firma</option>
          </select>
        </label>
        <label className="block">
          <span className="label">{company ? 'Ünvan' : 'Ad soyad'}</span>
          <input className="input" required minLength={2} maxLength={160} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </label>
        {company && (
          <label className="block">
            <span className="label">Yetkili kişi</span>
            <input className="input" maxLength={120} value={f.contactPerson ?? ''} onChange={(e) => setF({ ...f, contactPerson: e.target.value })} />
          </label>
        )}
        <label className="block">
          <span className="label">Telefon</span>
          <FormatInput kind="phone" className="input" type="tel" maxLength={40} value={f.phone ?? ''} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        </label>
        <label className="block">
          <span className="label">E-posta</span>
          <FormatInput kind="email" className="input" type="email" maxLength={160} value={f.email ?? ''} onChange={(e) => setF({ ...f, email: e.target.value })} />
        </label>
        <label className="block sm:col-span-2">
          <span className="label">Not (yalnız siz görürsünüz)</span>
          <input className="input" maxLength={2000} value={f.note ?? ''} onChange={(e) => setF({ ...f, note: e.target.value })} />
        </label>
      </div>
      {owner && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {owner.loginEmail ? `Giriş hesabı: ${owner.loginEmail}` : 'Giriş hesabı bağlı değil.'}
          {owner.shops.map((s) => (
            <button key={s.id} type="button" className="ml-2 text-blue-700 hover:underline dark:text-blue-300" onClick={() => openBusiness?.(s.id)}>
              {s.name} ›
            </button>
          ))}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn-primary btn-sm" disabled={run.isPending}>
          Kaydet
        </button>
        {owner && owner.status !== 'approved' && (
          <button type="button" className="btn-success btn-sm" disabled={run.isPending} onClick={() => save({ status: 'approved' })}>
            Kaydet ve onayla
          </button>
        )}
        {owner && !owner.shops.length && (
          <button type="button" className="btn-danger-soft btn-sm" disabled={run.isPending} onClick={async () => (await confirmDialog({ title: 'Sahip kaydı silinsin mi?', message: owner.name, confirmText: 'Sil', danger: true })) && run.mutate(() => deleteOwner(owner.id))}>
            Sil
          </button>
        )}
      </div>
      {owner && all.length > 1 && (
        <div className="flex flex-wrap items-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-700">
          <label className="block min-w-0 flex-1 basis-52">
            <span className="label">Aynı kişinin başka kaydıysa birleştir</span>
            <select className="input" value={into} onChange={(e) => setInto(e.target.value)}>
              <option value="">Kalacak kaydı seçin…</option>
              {all.filter((x) => x.id !== owner.id).map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name} ({x.shops.length} işletme)
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="btn-secondary" disabled={!into || run.isPending} onClick={() => run.mutate(() => mergeOwner(owner.id, into))}>
            Birleştir
          </button>
        </div>
      )}
    </form>
  );
}
