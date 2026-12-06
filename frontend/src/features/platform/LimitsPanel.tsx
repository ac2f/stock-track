import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  fetchBusinessSessions,
  LIMIT_LABELS,
  revokeAllBusinessSessions,
  revokeBusinessSession,
  setBusinessLimits,
  usageText,
  type BusinessLimitRow,
  type LimitKey,
} from '../../api/licensing.api';
import { confirmDialog } from '../../components/ConfirmDialog';
import { Spinner } from '../../components/ui/Loading';
import { apiErrorMessage, toast } from '../../lib/toast';
import { SessionList } from './SessionList';

const KEYS: LimitKey[] = ['branches', 'employees', 'devices'];

/** İşletme kartındaki kısa özet: "Çalışan 1/1 · Cihaz 2/2 · Şube 0/1" ve limit aşımı uyarısı. */
export function LimitBadges({ row }: { row: BusinessLimitRow | undefined }) {
  if (!row) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      {(['employees', 'devices', 'branches'] as LimitKey[]).map((k) => (
        <span
          key={k}
          className={`badge ${row.over.includes(k) ? 'bg-red-100 text-red-800' : 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200'}`}
        >
          {LIMIT_LABELS[k]} {usageText(row.usage[k], row.limits[k])}
        </span>
      ))}
      {row.over.length > 0 && (
        <span className="badge bg-red-600 text-white" title="Mevcut kullanım limiti aşıyor; yalnız yeni ekleme engellenir, var olan kayıtlar silinmez.">
          ⚠ limit aşımı
        </span>
      )}
    </div>
  );
}

/** Limit düzenleme (işletmeye özel değer) ve etkin cihaz listesi. */
export function LimitsPanel({ row }: { row: BusinessLimitRow }) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Record<LimitKey, string>>(() => ({
    branches: row.override.branches === undefined ? '' : row.override.branches === null ? '∞' : String(row.override.branches),
    employees: row.override.employees === undefined ? '' : row.override.employees === null ? '∞' : String(row.override.employees),
    devices: row.override.devices === undefined ? '' : row.override.devices === null ? '∞' : String(row.override.devices),
  }));
  const sessions = useQuery({ queryKey: ['platform', 'sessions', row.shopId], queryFn: () => fetchBusinessSessions(row.shopId) });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['platform', 'limits'] });
    void qc.invalidateQueries({ queryKey: ['platform', 'sessions', row.shopId] });
  };
  const save = useMutation({
    mutationFn: () => {
      // Boş = pakete dön, ∞ = sınırsız, sayı = o değer.
      const patch: Record<string, number | null | 'plan'> = {};
      for (const k of KEYS) {
        const v = draft[k].trim();
        patch[k] = v === '' ? 'plan' : v === '∞' ? null : Number(v);
      }
      return setBusinessLimits(row.shopId, patch);
    },
    onSuccess: () => {
      toast.success('Limitler kaydedildi');
      refresh();
    },
    onError: (e) => toast.error('Kaydedilemedi', apiErrorMessage(e)),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => revokeBusinessSession(row.shopId, id),
    onSuccess: () => {
      toast.success('Oturum kapatıldı');
      refresh();
    },
    onError: (e) => toast.error('Kapatılamadı', apiErrorMessage(e)),
  });
  const revokeAll = useMutation({
    mutationFn: () => revokeAllBusinessSessions(row.shopId),
    onSuccess: (n) => {
      toast.success(`${n} oturum kapatıldı`);
      refresh();
    },
    onError: (e) => toast.error('Kapatılamadı', apiErrorMessage(e)),
  });

  return (
    <fieldset className="space-y-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
      <legend className="px-1 text-sm font-semibold">Limitler ve cihazlar</legend>
      <p className="text-xs text-slate-500">
        Paket: <b>{row.planName ?? row.plan}</b>. Kutuyu boş bırakırsanız paketin değeri geçer; <b>∞</b> sınırsız demektir. Kullanım limitin
        üstündeyse var olan kayıtlar silinmez, yalnız yeni ekleme engellenir.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {KEYS.map((k) => (
          <label key={k} className="block">
            <span className="label">
              {LIMIT_LABELS[k]} (şu an {usageText(row.usage[k], row.limits[k])})
            </span>
            <input
              className="input"
              placeholder="paketten"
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
        {sessions.isLoading ? <Spinner /> : <SessionList sessions={sessions.data ?? []} busyId={revoke.isPending ? revoke.variables : null} onRevoke={(s) => revoke.mutate(s.id)} />}
      </div>
    </fieldset>
  );
}
