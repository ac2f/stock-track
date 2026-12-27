import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { updateProcessingJob } from '../../api/processing.api';
import { useAuth } from '../../context/AuthContext';
import { Spinner } from '../../components/ui/Loading';
import { daysAgoIso, formatDate, todayIso } from '../../lib/format';
import { promisedLabel, type PromisedTone } from '../../lib/promised';
import { apiErrorMessage, toast } from '../../lib/toast';
import type { ProcessingJob } from '../../types';

const TONE: Record<PromisedTone, string> = {
  late: 'bg-red-100 font-bold text-red-800 dark:bg-red-900/50 dark:text-red-200',
  today: 'bg-amber-100 font-bold text-amber-800 dark:bg-amber-900/50 dark:text-amber-200',
  tomorrow: 'bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-200',
  later: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
};

/** Söz verilen günün yazısı: "Bugün", "Yarın", "2 gün gecikti" ya da gün (tıklanmaz). */
export function PromisedBadge({ day }: { day: string | null | undefined }) {
  const label = promisedLabel(day, todayIso());
  if (!label) return null;
  return (
    <span className={`badge ${TONE[label.tone]}`} title={`Söz verilen gün: ${formatDate(day)}`}>
      📅 {label.text}
    </span>
  );
}

/** Kuyruktaki işin söz verilen günü: yazısı ("Bugün", "2 gün gecikti"), gün yoksa yalnız
 * takvim simgesi; dokununca gün seçilir. */
export function PromisedDay({ job }: { job: Pick<ProcessingJob, 'id' | 'promisedDate'> }) {
  const qc = useQueryClient();
  const { can } = useAuth();
  const canEdit = can('processing', 'write');
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState('');
  const label = promisedLabel(job.promisedDate, todayIso());
  const mut = useMutation({
    mutationFn: (promisedDate: string | null) => updateProcessingJob(job.id, { promisedDate }),
    onSuccess: () => {
      setOpen(false);
      return qc.invalidateQueries({ queryKey: ['queue'] });
    },
    onError: (e) => toast.error('Söz verilen gün kaydedilemedi', apiErrorMessage(e)),
  });
  const title = label ? `Söz verilen gün: ${formatDate(job.promisedDate)}` : 'Söz verilen gün ekle';
  const badge = `badge ${label ? TONE[label.tone] : 'border border-dashed border-slate-300 text-slate-500 dark:border-slate-600 dark:text-slate-400'}`;

  if (!canEdit) return <PromisedBadge day={job.promisedDate} />;
  if (!open)
    return (
      <button
        type="button"
        className={`${badge} relative before:absolute before:-inset-2.5 before:content-[''] hover:opacity-80`}
        title={title}
        aria-label={label ? `${title} (${label.text}); değiştir` : 'Söz verilen gün ekle'}
        onClick={() => {
          setDay(job.promisedDate ?? '');
          setOpen(true);
        }}
      >
        📅{label && ` ${label.text}`}
      </button>
    );
  return (
    <form
      className="flex flex-wrap items-center gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (day) mut.mutate(day);
      }}
      onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
    >
      <input
        className="input !w-auto !py-1.5"
        type="date"
        aria-label="Söz verilen gün"
        autoFocus
        value={day}
        onChange={(e) => setDay(e.target.value)}
      />
      <button type="button" className="btn-ghost btn-sm" onClick={() => setDay(todayIso())}>
        Bugün
      </button>
      <button type="button" className="btn-ghost btn-sm" onClick={() => setDay(daysAgoIso(-1))}>
        Yarın
      </button>
      <button type="submit" className="btn-primary btn-sm" disabled={!day || mut.isPending}>
        {mut.isPending && <Spinner />}
        Kaydet
      </button>
      {job.promisedDate && (
        <button type="button" className="btn-danger-soft btn-sm" disabled={mut.isPending} onClick={() => mut.mutate(null)}>
          Günü kaldır
        </button>
      )}
      <button type="button" className="btn-secondary btn-sm" onClick={() => setOpen(false)}>
        Vazgeç
      </button>
    </form>
  );
}
