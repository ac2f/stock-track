import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createBranch,
  fetchAccount,
  fetchMySessions,
  fetchShopSessions,
  LIMIT_LABELS,
  revokeMyOtherSessions,
  revokeMySession,
  revokeShopSession,
  usageText,
  type LimitKey,
} from '../../api/licensing.api';
import { useAuth } from '../../context/AuthContext';
import { Spinner, SkeletonLines } from '../../components/ui/Loading';
import { apiErrorMessage, toast } from '../../lib/toast';
import { SessionList } from '../platform/SessionList';

function RightsCell({ k, used, limit, remaining, over }: { k: LimitKey; used: number; limit: number | null; remaining: number | null; over: boolean }) {
  return (
    <div className={`rounded-xl border px-3 py-2 ${over ? 'border-red-300 bg-red-50 dark:bg-red-950/30' : 'border-slate-200 dark:border-slate-700'}`}>
      <div className="text-xs text-slate-500">{LIMIT_LABELS[k]}</div>
      <div className="text-lg font-semibold">{usageText(used, limit)}</div>
      <div className="text-xs text-slate-500">
        {remaining === null ? 'sınırsız' : remaining === 0 ? (over ? 'limit aşıldı' : 'hak kalmadı') : `${remaining} hak kaldı`}
      </div>
    </div>
  );
}

/**
 * Ekip ekranı: işletmenin paketi, kalan çalışan/cihaz/şube hakları, şube açma ve açık cihazlar (yönetici).
 * Hak dolunca ekleme sunucuda reddedilir; burası ne kadar kaldığını önceden gösterir.
 */
export function AccountPanel({ shopId }: { shopId: string }) {
  const qc = useQueryClient();
  const { isOwner } = useAuth();
  const account = useQuery({ queryKey: ['account', shopId], queryFn: () => fetchAccount(shopId), retry: false });
  const rootId = account.data?.rootId;
  // Şubede oturumlar ana işletmeye aittir; yalnız ana işletmenin yöneticisi görebilir (yetkisi yoksa gizlenir).
  const sessions = useQuery({
    queryKey: ['shop-sessions', shopId],
    queryFn: () => fetchShopSessions(shopId),
    enabled: !!rootId,
    retry: false,
  });
  const [branchName, setBranchName] = useState('');
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['account'] });
    void qc.invalidateQueries({ queryKey: ['shop-sessions', shopId] });
  };
  const branch = useMutation({
    mutationFn: () => createBranch(shopId, { name: branchName.trim() }),
    onSuccess: async () => {
      toast.success('Şube açıldı');
      setBranchName('');
      await qc.invalidateQueries({ queryKey: ['managed-shops'] });
      refresh();
    },
    onError: (e) => toast.error('Şube açılamadı', apiErrorMessage(e)),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => revokeShopSession(shopId, id),
    onSuccess: () => {
      toast.success('Oturum kapatıldı');
      refresh();
    },
    onError: (e) => toast.error('Kapatılamadı', apiErrorMessage(e)),
  });

  const a = account.data;
  if (!a) return null;
  const keys: LimitKey[] = ['stockItems', 'pendingQuotes', 'customers', 'employees', 'devices', 'branches', 'showcaseFeatured', 'notificationsPerDay', 'priceStrategies'];
  const branchFull = a.remaining.branches === 0;
  return (
    <section className="card space-y-3" aria-label="Haklar ve cihazlar">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">Haklarınız</h2>
        <p className="text-xs text-slate-500">
          Paket: <b>{a.plan.name ?? a.plan.key}</b>
          {a.plan.priceText ? ` · ${a.plan.priceText}` : ''}
          {a.isBranch ? ` · ana işletme: ${a.rootName}` : ''}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {keys.map((k) => (
          <RightsCell key={k} k={k} used={a.usage[k]} limit={a.limits[k]} remaining={a.remaining[k]} over={a.over.includes(k)} />
        ))}
      </div>
      <p className="text-xs text-slate-500">
        Stok: aktif stok kalemi; bekleyen teklif: taslak/gönderilmiş ve süresi geçmemiş teklif; cari: aktif (pasif ve anonimleştirilmemiş) müşteri.
        Dolunca yalnız YENİ ekleme engellenir, var olan kayıtlarınız silinmez ya da kilitlenmez.
        Çalışan hakkı yönetici hariç etkin hesapları sayar. Cihaz hakkı işletmenin bütün kullanıcılarının aynı anda açık oturumlarını sayar;
        dolunca yeni giriş için bir cihazın oturumu kapatılır.
        {a.over.length > 0 && ' Kullanımınız limitin üstünde: var olan kayıtlar silinmez, yalnız yeni ekleme yapılamaz.'}
      </p>

      {!a.isBranch && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (branchName.trim().length >= 2) branch.mutate();
          }}
        >
          <label className="block min-w-[12rem] flex-1">
            <span className="label">Yeni şube (alt işletme)</span>
            <input className="input" value={branchName} maxLength={120} onChange={(e) => setBranchName(e.target.value)} placeholder="Şube adı" disabled={branchFull && !isOwner} />
          </label>
          <button className="btn-secondary" type="submit" disabled={branch.isPending || branchName.trim().length < 2 || (branchFull && !isOwner)}>
            {branch.isPending && <Spinner />} Şube aç
          </button>
          {branchFull && !isOwner && <span className="w-full text-xs text-amber-700">Şube hakkınız dolu; paket yükseltmek için sistem yöneticisiyle iletişime geçin.</span>}
        </form>
      )}

      {sessions.data && (
        <div>
          <h3 className="mb-1 text-sm font-semibold">İşletmenin açık cihazları</h3>
          <SessionList sessions={sessions.data} busyId={revoke.isPending ? revoke.variables : null} onRevoke={(s) => revoke.mutate(s.id)} />
        </div>
      )}
    </section>
  );
}

/** Cihazlarım: kullanıcının kendi açık oturumları; bu cihaz dışındakini ya da hepsini kapatabilir. */
export function MySessionsCard() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['my-sessions'], queryFn: fetchMySessions });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['my-sessions'] });
  const one = useMutation({
    mutationFn: (id: string) => revokeMySession(id),
    onSuccess: () => {
      toast.success('Oturum kapatıldı');
      refresh();
    },
    onError: (e) => toast.error('Kapatılamadı', apiErrorMessage(e)),
  });
  const others = useMutation({
    mutationFn: revokeMyOtherSessions,
    onSuccess: (n) => {
      toast.success(`${n} oturum kapatıldı`);
      refresh();
    },
    onError: (e) => toast.error('Kapatılamadı', apiErrorMessage(e)),
  });
  return (
    <section className="card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">Cihazlarım / Oturumlar</h2>
          <p className="text-xs text-slate-500">Hesabınızın açık olduğu cihazlar. Tanımadığınız ya da kullanmadığınız cihazın oturumunu kapatın.</p>
        </div>
        <button className="btn-danger-soft btn-sm" disabled={others.isPending || (data?.length ?? 0) < 2} onClick={() => others.mutate()}>
          Diğer cihazlarda çıkış yap
        </button>
      </div>
      {isLoading ? <SkeletonLines /> : <SessionList sessions={data ?? []} showUser={false} busyId={one.isPending ? one.variables : null} onRevoke={(s) => one.mutate(s.id)} />}
    </section>
  );
}
