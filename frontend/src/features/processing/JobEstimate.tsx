import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { updateProcessingJob } from '../../api/processing.api';
import { NumberInput } from '../../components/ui/NumberInput';
import { Spinner } from '../../components/ui/Loading';
import { useAuth } from '../../context/AuthContext';
import { formatDate, todayIso } from '../../lib/format';
import { mayMiss, minutesText, SOURCE_TEXT, type JobLoad } from '../../lib/machineLoad';
import { apiErrorMessage, toast } from '../../lib/toast';
import type { ProcessingJob } from '../../types';

/** İşin tahmini süresi (dokununca yazılır) ve sıraya göre sözüne yetişmeyecekse uyarısı. Makinenin saati yazılmadıysa görünmez. */
export function JobEstimate({ job, load }: { job: Pick<ProcessingJob, 'id' | 'promisedDate'>; load?: JobLoad }) {
  const qc = useQueryClient();
  const { can } = useAuth();
  const [open, setOpen] = useState(false);
  const [min, setMin] = useState('');
  const mut = useMutation({
    mutationFn: (estimatedMinutes: number | null) => updateProcessingJob(job.id, { estimatedMinutes }),
    onSuccess: () => {
      setOpen(false);
      return qc.invalidateQueries({ queryKey: ['queue'] });
    },
    onError: (e) => toast.error('Tahmini süre kaydedilemedi', apiErrorMessage(e)),
  });
  if (!load) return null;
  const value = Math.round(Number(min) * 10) / 10;
  const text = load.minutes == null ? 'süre yok' : minutesText(load.minutes);
  const title = load.source ? `Tahmini süre: ${text} (${SOURCE_TEXT[load.source]})` : 'Tahmini süre bilinmiyor';
  const chip = 'badge border border-dashed border-slate-300 text-slate-500 dark:border-slate-600 dark:text-slate-400';
  return (
    <>
      {mayMiss(job, load, todayIso()) && (
        <span
          className="badge bg-amber-100 font-bold text-amber-800 dark:bg-amber-900/50 dark:text-amber-200"
          title={`Sıraya göre ${formatDate(load.finishDay)} günü biter`}
        >
          ⚠️ yetişmeyebilir
        </span>
      )}
      {open ? (
        <form
          className="flex flex-wrap items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (value > 0) mut.mutate(value);
          }}
          onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
        >
          <NumberInput
            className="input !w-24 !py-1.5"
            aria-label="Tahmini süre (dakika)"
            autoFocus
            min={0.1}
            max={60000}
            step="any"
            value={min}
            onChange={(e) => setMin(e.target.value)}
          />
          <span className="text-xs text-slate-500">dakika</span>
          <button type="submit" className="btn-primary btn-sm" disabled={!(value > 0) || mut.isPending}>
            {mut.isPending && <Spinner />}
            Kaydet
          </button>
          {load.source === 'manual' && (
            <button type="button" className="btn-danger-soft btn-sm" disabled={mut.isPending} onClick={() => mut.mutate(null)}>
              Süreyi kaldır
            </button>
          )}
          <button type="button" className="btn-secondary btn-sm" onClick={() => setOpen(false)}>
            Vazgeç
          </button>
        </form>
      ) : can('processing', 'write') ? (
        <button
          type="button"
          className={`${chip} relative before:absolute before:-inset-2.5 before:content-[''] hover:opacity-80`}
          title={`${title}; değiştirmek için dokunun`}
          aria-label={`${title}; değiştir`}
          onClick={() => {
            setMin(load.minutes == null ? '' : String(load.minutes));
            setOpen(true);
          }}
        >
          ⏱ {text}
        </button>
      ) : (
        <span className={chip} title={title}>
          ⏱ {text}
        </span>
      )}
    </>
  );
}
