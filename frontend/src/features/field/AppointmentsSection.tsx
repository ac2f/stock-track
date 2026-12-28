import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { APPOINTMENT_STATUS_LABEL, field, KIND_LABEL, type Appointment } from '../../api/field.api';
import { confirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { useAuth } from '../../context/AuthContext';
import { formatDateTime } from '../../lib/format';
import { apiErrorMessage, toast } from '../../lib/toast';
import { AppointmentForm } from './AppointmentForm';
import { closeSaved } from '../../lib/closeSaved';

/** Randevu kartı (liste ve takvimde ortak). Düzenleme/silme yetkisi: yönetici hepsini, çalışan yalnız atandığını. */
export function AppointmentCard({ a, onEdit }: { a: Appointment; onEdit?: (a: Appointment) => void }) {
  const qc = useQueryClient();
  const { user, isShopAdmin } = useAuth();
  const mine = !!user && a.assignees.some((x) => x.id === user.id);
  const remove = useMutation({
    mutationFn: () => field.removeAppointment(a.id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['field'] }),
    onError: (e) => toast.error('Silinemedi', apiErrorMessage(e)),
  });
  const done = useMutation({
    mutationFn: () => field.updateAppointment(a.id, { status: 'done' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['field'] }),
    onError: (e) => toast.error('Güncellenemedi', apiErrorMessage(e)),
  });
  const tone = a.status === 'cancelled' ? 'opacity-60 line-through' : a.status === 'done' ? 'opacity-80' : '';
  return (
    <div className={`card space-y-0.5 !p-2.5 text-sm ${tone}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">{KIND_LABEL[a.kind]} · {a.title}</span>
        <span className="text-xs text-slate-500">{APPOINTMENT_STATUS_LABEL[a.status]}</span>
      </div>
      <p className="text-xs text-slate-600 dark:text-slate-300">
        {formatDateTime(a.startsAt)} · {a.durationMinutes} dk
        {a.assignees.length > 0 && ` · ${a.assignees.map((x) => x.name).join(', ')}`}
      </p>
      {(a.customerName || a.jobName || a.quoteNo) && (
        <p className="text-xs text-slate-500">{[a.customerName, a.jobName, a.quoteNo].filter(Boolean).join(' · ')}{a.customerPhone ? ` · ${a.customerPhone}` : ''}</p>
      )}
      {a.address && <p className="text-xs">📍 {a.address}</p>}
      {a.note && <p className="text-xs italic text-slate-500">{a.note}</p>}
      {(isShopAdmin || mine) && (
        <div className="flex flex-wrap gap-2 pt-1">
          {a.status === 'planned' && <button className="btn btn-success btn-sm" onClick={() => done.mutate()}>Tamamlandı</button>}
          {onEdit && <button className="btn btn-secondary btn-sm" onClick={() => onEdit(a)}>Düzenle</button>}
          {isShopAdmin && (
            <button className="btn btn-danger-soft btn-sm" onClick={async () => { if (await confirmDialog({ message: 'Randevu silinsin mi?', danger: true, confirmText: 'Sil' })) remove.mutate(); }}>Sil</button>
          )}
        </div>
      )}
    </div>
  );
}

/** Bir işe/teklife bağlı randevular ve yeni randevu ekleme. */
export function AppointmentsSection({ jobId, quoteId, canWrite }: { jobId?: string; quoteId?: string; canWrite: boolean }) {
  const [form, setForm] = useState<{ edit?: Appointment } | null>(null);
  const { data } = useQuery({ queryKey: ['field', 'appointments', 'for', jobId ?? quoteId], queryFn: () => field.appointments(jobId ? { jobId } : { quoteId }) });
  return (
    <section className="space-y-2" aria-label="Randevular">
      {canWrite && !form && <button className="btn btn-primary btn-sm" onClick={() => setForm({})}>＋ Keşif / montaj randevusu</button>}
      {form && <AppointmentForm key={form.edit?.id ?? 'new'} initial={form.edit} jobId={jobId} quoteId={quoteId} onDone={() => setForm(closeSaved((f) => f.edit?.id, form.edit?.id))} onCancel={() => setForm(null)} />}
      {data?.length === 0 && !form && <EmptyState compact icon="📅" title="Randevu yok" hint="Keşif, montaj ya da teslim randevusu ekleyin." />}
      {data?.map((a) => <AppointmentCard key={a.id} a={a} onEdit={(x) => setForm({ edit: x })} />)}
    </section>
  );
}
