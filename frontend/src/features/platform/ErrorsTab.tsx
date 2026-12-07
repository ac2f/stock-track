import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../api/client';
import { LoadingBlock } from '../../components/ui/Loading';

interface ErrorRow {
  id: string;
  source: 'server' | 'client';
  name: string;
  message: string;
  stack?: string;
  method?: string;
  route?: string;
  status?: number;
  requestId?: string;
  count: number;
  firstSeen: string;
  lastSeen: string;
}

/** Son hatalar (yalnız sistem sahibi): yakalanmamış sunucu hataları ve tarayıcıdan bildirilenler; aynı hata birleşik. */
export function ErrorsTab() {
  const qc = useQueryClient();
  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['platform', 'errors'],
    queryFn: async () => (await api.get<ErrorRow[]>('/platform/errors')).data,
  });
  const clear = useMutation({
    mutationFn: () => api.delete('/platform/errors'),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['platform', 'errors'] }),
  });
  if (isLoading) return <LoadingBlock />;
  const rows = data ?? [];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Sunucuda yakalanmamış hatalar ve arayüz çökmeleri (en yeni üstte). Liste bellekte tutulur; sunucu yeniden başlayınca sıfırlanır.
          Parola, jeton ve istek gövdesi kaydedilmez.
        </p>
        <div className="flex gap-2">
          <button className="btn-secondary btn-sm" onClick={() => void refetch()} disabled={isFetching}>
            Yenile
          </button>
          <button className="btn-secondary btn-sm" onClick={() => clear.mutate()} disabled={!rows.length || clear.isPending}>
            Temizle
          </button>
        </div>
      </div>
      {!rows.length && <div className="card text-sm text-slate-500">Kayıtlı hata yok.</div>}
      {rows.map((r) => (
        <details key={r.id} className="card">
          <summary className="cursor-pointer text-sm">
            <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${r.source === 'server' ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200' : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'}`}>{r.source === 'server' ? 'sunucu' : 'arayüz'}</span>{' '}
            <b>{r.name}</b>: {r.message} {r.count > 1 && <span className="text-slate-500">(×{r.count})</span>}
            <span className="block text-xs text-slate-500">
              {r.method} {r.route} · son: {new Date(r.lastSeen).toLocaleString('tr-TR')}
              {r.requestId ? ` · istek ${r.requestId}` : ''}
            </span>
          </summary>
          {r.stack && <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-all text-xs text-slate-500">{r.stack}</pre>}
        </details>
      ))}
    </div>
  );
}
