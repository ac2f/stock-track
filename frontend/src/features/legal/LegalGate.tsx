import { useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { acceptLegal, fetchLegalStatus } from '../../api/legal.api';
import { apiErrorMessage } from '../../lib/toast';
import { LegalText } from './LegalText';

/**
 * Yeni yayımlanan zorunlu yasal metin sürümü varsa, kullanıcı kabul edene dek uygulamanın
 * yerine onay ekranı gösterilir (kabul kaydı: kullanıcı, sürüm, zaman, IP). Durum alınamazsa
 * (çevrimdışı, eski sunucu) uygulama engellenmez.
 */
export function LegalGate({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['legal', 'status'], meta: { ambient: true }, queryFn: fetchLegalStatus, staleTime: 5 * 60_000, retry: false });
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const accept = useMutation({
    mutationFn: (ids: string[]) => acceptLegal(ids),
    // Hatada da tazelenir: ekran açıkken yeni sürüm yayımlandıysa eskisi kabul edilemez, yenisi gösterilir.
    onSettled: () => qc.invalidateQueries({ queryKey: ['legal', 'status'] }),
  });
  const pending = data?.pending ?? [];
  if (!pending.length) return <>{children}</>;
  const all = pending.every((d) => checked[d.id]);

  return (
    <div className="glass-page flex min-h-full items-center justify-center bg-slate-50 px-4 py-10 dark:bg-slate-900">
      <div className="card w-full max-w-2xl space-y-4 p-6 shadow-lg" role="dialog" aria-modal="true" aria-label="Yasal metinler">
        <h1 className="text-xl font-bold">Devam etmeden önce</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Aşağıdaki metinler yenilendi (ya da ilk kez yayımlandı). Lütfen okuyup kabul edin.
        </p>
        {pending.map((d) => (
          <div key={d.id} className="space-y-2">
            <LegalText doc={d} />
            <label className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 h-5 w-5 shrink-0"
                checked={!!checked[d.id]}
                onChange={(e) => setChecked((c) => ({ ...c, [d.id]: e.target.checked }))}
              />
              <span>
                {d.title} (sürüm {d.version}) metnini okudum, kabul ediyorum.
              </span>
            </label>
          </div>
        ))}
        {accept.isError && <p role="alert" className="text-sm text-red-600">⚠ {apiErrorMessage(accept.error, 'Kaydedilemedi.')}</p>}
        <button className="btn-primary w-full" disabled={!all || accept.isPending} onClick={() => accept.mutate(pending.map((d) => d.id))}>
          {accept.isPending ? 'Kaydediliyor…' : 'Kabul ediyorum ve devam et'}
        </button>
      </div>
    </div>
  );
}
