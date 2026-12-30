import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { alertsApi, type AlertPref } from '../../api/alerts.api';
import { LoadingBlock } from '../../components/ui/Loading';
import { useAuth } from '../../context/AuthContext';
import { apiErrorMessage, toast } from '../../lib/toast';
import { PushToggle } from './PushToggle';

/** Ayarlar › Bana gelen bildirimler: her olay uygulamada (🔔 + telefon) ve Telegram'da ayrı açılır. */
export function AlertPrefsPanel({ active }: { active: boolean }) {
  const { shop, can } = useAuth();
  const qc = useQueryClient();
  const key = ['alerts', 'prefs', shop?.id];
  const { data, error } = useQuery({ queryKey: key, queryFn: alertsApi.prefs, enabled: active });
  const save = useMutation({
    mutationFn: (v: { row: AlertPref; field: 'app' | 'telegram' }) => alertsApi.savePrefs({ [v.row.key]: { [v.field]: !v.row[v.field] } }),
    onSuccess: (rows) => qc.setQueryData(key, rows),
    onError: (e) => toast.error('Kaydedilemedi', apiErrorMessage(e)),
  });
  const editable = can('settings', 'write');
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700">
        <PushToggle />
      </div>
      {error && <p className="text-sm text-red-600">{apiErrorMessage(error)}</p>}
      {!data && !error && <LoadingBlock rows={2} />}
      {data && (
        <table className="w-full text-sm">
          <thead className="text-xs text-slate-500">
            <tr>
              <th className="py-1 text-left font-medium">Olay</th>
              <th className="w-20 py-1 font-medium">Uygulama</th>
              <th className="w-20 py-1 font-medium">Telegram</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
            {data.map((row) => (
              <tr key={row.key}>
                <td className="py-2 pr-2">
                  {row.label}
                  <span className="block text-xs text-slate-500">{row.hint}</span>
                </td>
                {(['app', 'telegram'] as const).map((field) => (
                  <td key={field} className="text-center">
                    <input
                      type="checkbox"
                      className="h-5 w-5"
                      aria-label={`${row.label}: ${field === 'app' ? 'uygulama' : 'Telegram'}`}
                      checked={row[field]}
                      disabled={!editable || save.isPending}
                      onChange={() => save.mutate({ row, field })}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="text-xs text-slate-500">
        Uygulama: 🔔 kutusu ve açık cihazların bildirim çubuğu. Telegram: Ayarlar › Telegram’da “Satışlar” konusunun gittiği sohbet.
      </p>
    </div>
  );
}
