import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { field } from '../../api/field.api';
import { LoadingBlock } from '../../components/ui/Loading';
import { formatDateTime } from '../../lib/format';
import { apiErrorMessage, toast } from '../../lib/toast';

/** Bir işin aşaması: sıradakine ilerlet ya da seçip atla; geçmişi gör. */
export function StageSection({ jobId, canWrite }: { jobId: string; canWrite: boolean }) {
  const qc = useQueryClient();
  const { data: stages } = useQuery({ queryKey: ['field', 'stages'], queryFn: field.stages });
  const { data: hist, isLoading } = useQuery({ queryKey: ['field', 'history', jobId], queryFn: () => field.stageHistory(jobId) });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['field', 'history', jobId] });
    void qc.invalidateQueries({ queryKey: ['field', 'board'] });
  };
  const advance = useMutation({
    mutationFn: () => field.advance(jobId),
    onSuccess: () => { refresh(); toast.success('Aşama ilerletildi'); },
    onError: (e) => toast.error('İlerletilemedi', apiErrorMessage(e)),
  });
  const set = useMutation({
    mutationFn: (stageId: string) => field.setStage(jobId, stageId),
    onSuccess: () => { refresh(); toast.success('Aşama değişti'); },
    onError: (e) => toast.error('Değiştirilemedi', apiErrorMessage(e)),
  });
  const current = hist?.[0]?.to ?? null;
  return (
    <section className="space-y-2" aria-label="İş aşaması">
      <p className="text-sm">
        Şu an: <strong>{current ?? 'Aşama verilmedi'}</strong>
      </p>
      {canWrite && (
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn btn-primary btn-sm" disabled={advance.isPending} onClick={() => advance.mutate()}>Sıradaki aşamaya ilerlet →</button>
          <select className="input !w-auto" aria-label="Aşama seç" value="" onChange={(e) => e.target.value && set.mutate(e.target.value)}>
            <option value="">Aşama seç…</option>
            {stages?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
      )}
      <p className="text-xs text-slate-500">Müşteri panelinde ve portalda yalnız aşamanın adı görünür; notlar ve geçmiş yalnız işletmeye aittir.</p>
      {isLoading && <LoadingBlock rows={2} />}
      <ol className="space-y-1 text-xs">
        {hist?.map((h) => (
          <li key={h.id} className="rounded-lg bg-slate-50 px-2.5 py-1.5 dark:bg-slate-800/60">
            {h.from ?? '—'} → <strong>{h.to}</strong> · {h.by ?? '—'} · {formatDateTime(h.at)}
            {h.note ? ` — ${h.note}` : ''}
          </li>
        ))}
      </ol>
    </section>
  );
}
