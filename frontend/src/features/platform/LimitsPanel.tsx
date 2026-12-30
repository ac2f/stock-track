import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  fetchBusinessSessions,
  fetchPlans,
  LIMIT_KEYS,
  LIMIT_LABELS,
  revokeAllBusinessSessions,
  revokeBusinessSession,
  setBusinessLimits,
  usageText,
  type BusinessLimitRow,
  type LimitKey,
} from '../../api/licensing.api';
import { confirmDialog } from '../../components/ConfirmDialog';
import { Spinner, SkeletonLines } from '../../components/ui/Loading';
import { apiErrorMessage, toast } from '../../lib/toast';
import { SessionList } from './SessionList';
import { parseNumber } from '../../lib/numberText';

const KEYS: LimitKey[] = LIMIT_KEYS;

/** İşletme kartındaki kısa özet: "Çalışan 1/1 · Cihaz 2/2 · Şube 0/1" ve limit aşımı uyarısı. */
export function LimitBadges({ row, onEdit }: { row: BusinessLimitRow | undefined; onEdit?: () => void }) {
  if (!row) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      {(['employees', 'devices', 'branches', 'stockItems', 'pendingQuotes', 'customers', 'showcaseFeatured', 'notificationsPerDay', 'priceStrategies'] as LimitKey[]).map((k) => {
        const custom = row.override[k] !== undefined;
        const tone = row.over.includes(k)
          ? 'bg-red-100 text-red-800'
          : custom
            ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200'
            : 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200';
        const text = (
          <>
            {LIMIT_LABELS[k]} {usageText(row.usage[k], row.limits[k])}
            {custom && ' · özel'}
          </>
        );
        const title = custom ? 'Bu işletmeye özel limit (paketin değeri yerine geçer)' : 'Paketten gelen limit';
        return onEdit ? (
          <button key={k} type="button" className={`badge ${tone} hover:ring-1 hover:ring-blue-400`} title={`${title} — düzenlemek için tıklayın`} onClick={onEdit}>
            {text}
          </button>
        ) : (
          <span key={k} className={`badge ${tone}`} title={title}>
            {text}
          </span>
        );
      })}
      {row.over.length > 0 && (
        <span className="badge bg-red-600 text-white" title="Mevcut kullanım limiti aşıyor; yalnız yeni ekleme engellenir, var olan kayıtlar silinmez.">
          ⚠ limit aşımı
        </span>
      )}
    </div>
  );
}

/** Limit düzenleme (işletmeye özel değer). */
export function LimitsPanel({ row }: { row: BusinessLimitRow }) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Record<LimitKey, string>>(
    () =>
      Object.fromEntries(
        KEYS.map((k) => [k, row.override[k] === undefined ? '' : row.override[k] === null ? '∞' : String(row.override[k])]),
      ) as Record<LimitKey, string>,
  );
  const plans = useQuery({ queryKey: ['platform', 'plans'], queryFn: fetchPlans });
  const planLimits = plans.data?.find((p) => p.key === row.plan)?.limits;
  const planText = (k: LimitKey) => {
    const v = planLimits?.[k];
    return v === undefined ? 'paketten' : v === null ? 'paketten: ∞' : `paketten: ${v}`;
  };
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['platform', 'limits'] });
  };
  const save = useMutation({
    mutationFn: () => {
      // Boş = pakete dön, ∞ = sınırsız, sayı = o değer.
      const patch: Record<string, number | null | 'plan'> = {};
      for (const k of KEYS) {
        const v = draft[k].trim();
        patch[k] = v === '' ? 'plan' : v === '∞' ? null : (parseNumber(v) ?? Number(v));
      }
      return setBusinessLimits(row.shopId, patch);
    },
    onSuccess: () => {
      toast.success('Limitler kaydedildi');
      refresh();
    },
    onError: (e) => toast.error('Kaydedilemedi', apiErrorMessage(e)),
  });
  return (
    <fieldset className="space-y-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
      <legend className="px-1 text-sm font-semibold">Bu işletmeye özel limitler</legend>
      <p className="text-xs text-slate-500">
        Paket: <b>{row.planName ?? row.plan}</b>. Buraya yazdığınız sayı yalnız bu işletmeye uygulanır ve paketin değerinin yerine geçer;
        paket değişse de korunur. Kutuyu boş bırakırsanız paketin değeri geçer; <b>∞</b> sınırsız demektir. Kullanım limitin üstündeyse var
        olan kayıtlar silinmez, yalnız yeni ekleme engellenir.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {KEYS.map((k) => (
          <label key={k} className="block">
            <span className="label">
              {LIMIT_LABELS[k]} (şu an {usageText(row.usage[k], row.limits[k])})
              {draft[k].trim() !== '' && <span className="ml-1 text-blue-600 dark:text-blue-300">· özel</span>}
            </span>
            <input
              className="input"
              placeholder={planText(k)}
              value={draft[k]}
              onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value }))}
              inputMode="numeric"
              pattern="∞|[0-9]*"
            />
          </label>
        ))}
      </div>
      <button className="btn-primary btn-sm" disabled={save.isPending} onClick={() => save.mutate()}>
        {save.isPending && <Spinner />} Limitleri kaydet
      </button>
      {Object.keys(row.override).length > 0 && (
        <button
          type="button"
          className="btn-ghost btn-sm ml-2"
          disabled={save.isPending}
          onClick={() => setDraft(Object.fromEntries(KEYS.map((k) => [k, ''])) as Record<LimitKey, string>)}
        >
          Kutuları boşalt (kaydedince pakete döner)
        </button>
      )}
    </fieldset>
  );
}

/** İşletmenin açık oturumları: hangi cihaz, kim, ne zaman; tek tek ya da toplu kapatılır. */
export function BusinessDevices({ shopId }: { shopId: string }) {
  const qc = useQueryClient();
  const sessions = useQuery({ queryKey: ['platform', 'sessions', shopId], queryFn: () => fetchBusinessSessions(shopId) });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['platform', 'limits'] });
    void qc.invalidateQueries({ queryKey: ['platform', 'sessions', shopId] });
  };
  const revoke = useMutation({
    mutationFn: (id: string) => revokeBusinessSession(shopId, id),
    onSuccess: () => {
      toast.success('Oturum kapatıldı');
      refresh();
    },
    onError: (e) => toast.error('Kapatılamadı', apiErrorMessage(e)),
  });
  const revokeAll = useMutation({
    mutationFn: () => revokeAllBusinessSessions(shopId),
    onSuccess: (n) => {
      toast.success(`${n} oturum kapatıldı`);
      refresh();
    },
    onError: (e) => toast.error('Kapatılamadı', apiErrorMessage(e)),
  });

  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <h4 className="text-sm font-semibold">Açık cihazlar</h4>
        <button
          className="btn-danger-soft btn-sm"
          disabled={revokeAll.isPending || !sessions.data?.length}
          onClick={async () => {
            if (await confirmDialog({ title: 'Tüm oturumlar kapatılsın mı?', message: 'İşletmenin bütün kullanıcıları yeniden giriş yapmak zorunda kalır.', confirmText: 'Hepsini kapat', danger: true })) {
              revokeAll.mutate();
            }
          }}
        >
          Hepsini kapat
        </button>
      </div>
      {sessions.isLoading ? <SkeletonLines /> : <SessionList sessions={sessions.data ?? []} busyId={revoke.isPending ? revoke.variables : null} onRevoke={(s) => revoke.mutate(s.id)} />}
    </div>
  );
}
