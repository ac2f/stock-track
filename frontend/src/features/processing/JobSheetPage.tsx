import { LoadingBlock } from '../../components/ui/Loading';
import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { fetchProcessingJob, setProcessingStatus } from '../../api/processing.api';
import { appUrl, QrCode } from '../../components/QrCode';
import { EmptyState } from '../../components/ui/EmptyState';
import { useAuth } from '../../context/AuthContext';
import { confirmDialog } from '../../components/ConfirmDialog';
import { formatDate, formatMoney } from '../../lib/format';
import { apiErrorMessage, toast } from '../../lib/toast';
import { jobMeasureText } from '../../lib/jobMeasure';
import { missingText, parseLabelIds } from '../labels/PlateLabelsPage';
import type { ProcessingJob, ProcessingStatus } from '../../types';

type SheetJob = ProcessingJob & { machine?: { name: string } | null };

const STATUS: Record<string, { label: string; cls: string }> = {
  pending: { label: 'Bekliyor', cls: 'bg-amber-100 text-amber-800' },
  in_progress: { label: 'İşleniyor', cls: 'bg-blue-100 text-blue-800' },
  completed: { label: 'Bitti', cls: 'bg-emerald-100 text-emerald-800' },
  cancelled: { label: 'İptal', cls: 'bg-red-100 text-red-800' },
};

/** Hangi düğmeler görünür: bekleyen işte "Başladım", açık işte "Bitti". */
export function sheetActions(status: string): { start: boolean; finish: boolean } {
  return { start: status === 'pending', finish: status === 'pending' || status === 'in_progress' };
}

function SheetBody({ job, showPrice }: { job: SheetJob; showPrice: boolean }) {
  const st = STATUS[job.status] ?? { label: job.status, cls: 'bg-slate-100' };
  const path = `/is/${job.id}`;
  return (
    <div className="flex items-start gap-4">
      <div className="min-w-0 flex-1 space-y-2">
        <p className="text-xs uppercase tracking-wide text-slate-500">İş föyü · #{job.id.slice(0, 8)}</p>
        <p className="text-xl font-bold leading-tight">{job.displayName ?? job.plate?.name ?? job.title ?? 'İş'}</p>
        <span className={`badge ${st.cls}`}>{st.label}</span>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          <dt className="text-slate-500">Müşteri</dt>
          <dd className="font-medium">{job.customer?.name ?? 'Müşterisiz'}</dd>
          <dt className="text-slate-500">Ölçü</dt>
          <dd className="font-medium">{jobMeasureText(job)}</dd>
          {job.machine?.name && (
            <>
              <dt className="text-slate-500">Makine</dt>
              <dd className="font-medium">{job.machine.name}</dd>
            </>
          )}
          <dt className="text-slate-500">Tarih</dt>
          <dd>{formatDate(job.processedAt)}</dd>
          {job.completedAt && (
            <>
              <dt className="text-slate-500">Bitiş</dt>
              <dd>{formatDate(job.completedAt)}</dd>
            </>
          )}
          {showPrice && (
            <>
              <dt className="text-slate-500">Tutar</dt>
              <dd>{job.inTotal ? 'Teklif toplamında' : formatMoney(job.totalCost, job.currency)}</dd>
            </>
          )}
        </dl>
        {job.note && <p className="whitespace-pre-wrap rounded bg-slate-50 p-2 text-sm">{job.note}</p>}
      </div>
      <div className="shrink-0 text-center">
        <QrCode value={appUrl(path)} size={104} />
        <p className="mt-1 text-[10px] text-slate-500">Okut: başla / bitir</p>
      </div>
    </div>
  );
}

/**
 * İş föyü — telefondan QR ile açılır: büyük "Başladım" / "Bitti" düğmeleri.
 * Yazdırınca kâğıt föy olarak QR'ıyla çıkar (fiyat yazdırılmaz).
 */
export function JobSheetPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const { shop, shops, setShop } = useAuth();
  const [result] = useQueries({ queries: [{ queryKey: ['processing-job', id], queryFn: () => fetchProcessingJob(id) }] });
  const job = result.data;
  const mut = useMutation({
    mutationFn: (status: ProcessingStatus) => setProcessingStatus(id, status),
    // (başarı bildirimi istemcinin genel "Durum güncellendi" iletisidir)
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['processing-job', id] });
      qc.invalidateQueries({ queryKey: ['queue'] });
      qc.invalidateQueries({ queryKey: ['processing-history'] });
      qc.invalidateQueries({ queryKey: ['plates'] });
    },
    onError: (e) => toast.error(apiErrorMessage(e)),
  });
  const finish = async () => {
    const ok = await confirmDialog({
      title: 'İş bitti mi?',
      message: 'Tamamlanınca stok düşer ve (açıksa) müşteriye borç yazılır.',
      confirmText: 'Bitti',
      cancelText: 'Vazgeç',
    });
    if (ok) mut.mutate('completed');
  };

  if (result.isLoading) return <div className="p-6"><LoadingBlock rows={3} /></div>;
  if (!job) {
    const absent = (result.error as { response?: { status?: number } } | null)?.response?.status === 404;
    const others = shops.filter((s) => s.id !== shop?.id && s.isActive);
    return (
      <div className="mx-auto max-w-md p-4">
        <EmptyState
          always={absent}
          title={absent ? 'İş bulunamadı' : 'Yüklenemedi'}
          hint={absent && others.length ? `${shop?.name ?? 'Seçili işletme'} içinde bu iş yok. Başka işletmenizin işi olabilir:` : undefined}
          action={
            <>
              {absent &&
                others.slice(0, 6).map((s) => (
                  <button key={s.id} type="button" className="btn-secondary btn-sm" onClick={() => setShop(s.id)}>
                    {s.name} içinde ara
                  </button>
                ))}
              <Link to="/queue" className="btn-secondary btn-sm">
                Kuyruğa dön
              </Link>
            </>
          }
        />
      </div>
    );
  }
  const acts = sheetActions(job.status);
  return (
    <div className="mx-auto min-h-screen max-w-xl space-y-4 bg-white p-4 text-slate-900">
      <div className="no-print flex items-center gap-2">
        <Link to="/queue" className="btn-secondary btn-sm">
          ← Kuyruk
        </Link>
        <span className="flex-1" />
        <button type="button" className="btn-secondary btn-sm" onClick={() => window.print()}>
          🖨️ Yazdır
        </button>
      </div>
      <div className="rounded-xl border border-slate-300 p-4">
        <SheetBody job={job} showPrice={false} />
      </div>
      <div className="no-print grid gap-3">
        {acts.start && (
          <button
            type="button"
            className="btn-primary w-full py-5 text-lg"
            disabled={mut.isPending}
            onClick={() => mut.mutate('in_progress')}
          >
            ▶ Başladım
          </button>
        )}
        {acts.finish && (
          <button type="button" className="btn-success w-full py-5 text-lg" disabled={mut.isPending} onClick={finish}>
            ✔ Bitti
          </button>
        )}
        {!acts.finish && (
          <p className="rounded-lg bg-slate-50 p-3 text-center text-sm text-slate-600">
            Bu iş {STATUS[job.status]?.label.toLocaleLowerCase('tr') ?? job.status}; işlem gerekmez.
          </p>
        )}
      </div>
    </div>
  );
}

/** Seçili işlerin föyleri — her biri ayrı sayfada yazdırılır. */
export function JobSheetsPrintPage() {
  const [params] = useSearchParams();
  const ids = parseLabelIds(params.get('ids'));
  const results = useQueries({
    queries: ids.map((id) => ({ queryKey: ['processing-job', id], queryFn: () => fetchProcessingJob(id) })),
  });
  const jobs = results.map((r) => r.data).filter((j): j is SheetJob => !!j);
  const loading = results.some((r) => r.isLoading);
  const missing = loading ? null : missingText(params.get('ids'), jobs.length, 'iş föyü');
  return (
    <div className="min-h-screen bg-white p-4 text-slate-900 print:p-0">
      <div className="no-print mb-4 flex items-center gap-2">
        <Link to="/queue" className="btn-secondary btn-sm">
          ← Kuyruk
        </Link>
        <p className="flex-1 text-sm text-slate-600">{jobs.length} iş föyü</p>
        <button type="button" className="btn-primary btn-sm" disabled={loading || !jobs.length} onClick={() => window.print()}>
          🖨️ Yazdır
        </button>
      </div>
      {missing && <p className="no-print mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{missing}</p>}
      <div className="space-y-4">
        {jobs.map((j) => (
          <div key={j.id} className="break-after-page rounded-xl border border-slate-300 p-4" data-testid="job-sheet">
            <SheetBody job={j} showPrice={false} />
          </div>
        ))}
      </div>
    </div>
  );
}
