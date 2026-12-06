import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchExportTables, downloadMyData, downloadShopJson, downloadShopTableCsv } from '../../api/compliance.api';
import { fetchLegalStatus, setConsent, type LegalKind } from '../../api/legal.api';
import { PageHeader } from '../../components/ui/PageHeader';
import { LegalText } from '../legal/LegalText';
import { useAuth } from '../../context/AuthContext';
import { apiErrorMessage, toast } from '../../lib/toast';

/** Veri ve gizlilik: kendi verini dışa aktar, isteğe bağlı rızaları yönet; yönetici işletme verisini dışa aktarır. */
export function PrivacyPage() {
  const qc = useQueryClient();
  const { isShopAdmin } = useAuth();
  const status = useQuery({ queryKey: ['legal', 'status'], queryFn: fetchLegalStatus });
  const tables = useQuery({ queryKey: ['export-tables'], queryFn: fetchExportTables, enabled: isShopAdmin });
  const [busy, setBusy] = useState(false);
  const consent = useMutation({
    mutationFn: (v: { kind: LegalKind; granted: boolean }) => setConsent(v.kind, v.granted),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['legal', 'status'] }),
    onError: (e) => toast.error('Kaydedilemedi', apiErrorMessage(e)),
  });
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader icon="🔐" title="Veri ve gizlilik" subtitle="Kişisel verileriniz, izinleriniz ve işletme verisinin dışa aktarımı (KVKK)." />

      <section className="card space-y-2">
        <h2 className="font-semibold">İzinleriniz</h2>
        {status.data?.optional.length ? (
          status.data.optional.map((d) => (
            <div key={d.id} className="space-y-1">
              <label className="flex items-start gap-3 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5 h-5 w-5 shrink-0"
                  checked={d.granted}
                  disabled={consent.isPending}
                  onChange={(e) => consent.mutate({ kind: d.kind, granted: e.target.checked })}
                />
                <span>{d.title} — istediğiniz zaman geri alabilirsiniz.</span>
              </label>
              <LegalText doc={d} />
            </div>
          ))
        ) : (
          <p className="text-sm text-slate-500">İsteğe bağlı izin yok.</p>
        )}
      </section>

      <section className="card space-y-2">
        <h2 className="font-semibold">Verilerim</h2>
        <p className="text-sm text-slate-600 dark:text-slate-300">Hesap bilgileriniz, üyelikleriniz, kabul kayıtlarınız ve işlem geçmişiniz (JSON).</p>
        <button className="btn-secondary" disabled={busy} onClick={() => run(downloadMyData)}>Verilerimi indir</button>
      </section>

      {isShopAdmin && (
        <section className="card space-y-2">
          <h2 className="font-semibold">İşletme verisini dışa aktar</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            İşletmenizin tüm kayıtları (müşteriler, cari hareketler, satışlar, teklifler, stok, alışlar, giderler ...). Parola ve erişim anahtarları dahil değildir. Büyük işletmelerde indirme biraz sürebilir.
          </p>
          <button className="btn-primary" disabled={busy} onClick={() => run(downloadShopJson)}>Tümünü indir (JSON)</button>
          {tables.data && (
            <details>
              <summary className="cursor-pointer text-sm">Tablo tablo Excel'de açılır (CSV)</summary>
              <ul className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2">
                {tables.data
                  .filter((t) => t.rows > 0)
                  .map((t) => (
                    <li key={t.name} className="flex items-center justify-between rounded-lg bg-slate-50 px-2 py-1 text-sm dark:bg-slate-900/50">
                      <span>{t.name} <span className="text-xs text-slate-500">({t.rows})</span></span>
                      <button className="btn-ghost btn-sm" disabled={busy} onClick={() => run(() => downloadShopTableCsv(t.name))}>CSV</button>
                    </li>
                  ))}
              </ul>
            </details>
          )}
        </section>
      )}
    </div>
  );
}
