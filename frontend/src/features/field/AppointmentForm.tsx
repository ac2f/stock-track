import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { APPOINTMENT_STATUS_LABEL, field, KIND_LABEL, type Appointment, type AppointmentConflict, type AppointmentKind, type AppointmentStatus } from '../../api/field.api';
import { useAuth } from '../../context/AuthContext';
import { apiErrorMessage, toast } from '../../lib/toast';
import { isoToLocalInput, localInputToIso, nextHourLocalInput } from './fieldHelpers';
import { changedFields } from '../../lib/changedFields';

/**
 * Randevu ekleme/düzenleme. Yönetici her alanı değiştirir; atanan çalışan yalnız zaman, not ve durumu
 * (sunucu da böyle denetler). Çakışma (aynı çalışan, kesişen saat) uyarı olarak gösterilir, kaydı engellemez.
 */
export function AppointmentForm({
  initial,
  jobId,
  quoteId,
  onDone,
  onCancel,
}: {
  initial?: Appointment;
  jobId?: string;
  quoteId?: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const qc = useQueryClient();
  const { isShopAdmin } = useAuth();
  const { data: members } = useQuery({ queryKey: ['field', 'members'], queryFn: field.members });
  const [kind, setKind] = useState<AppointmentKind>(initial?.kind ?? 'survey');
  const [title, setTitle] = useState(initial?.title ?? '');
  const [startsAt, setStartsAt] = useState(() => (initial ? isoToLocalInput(initial.startsAt) : nextHourLocalInput()));
  const [duration, setDuration] = useState(String(initial?.durationMinutes ?? 60));
  const [address, setAddress] = useState(initial?.address ?? '');
  const [note, setNote] = useState(initial?.note ?? '');
  const [status, setStatus] = useState<AppointmentStatus>(initial?.status ?? 'planned');
  const [assignees, setAssignees] = useState<string[]>(initial?.assignees.map((a) => a.id) ?? []);
  const [conflicts, setConflicts] = useState<AppointmentConflict[]>([]);
  const managerOnly = !!initial && !isShopAdmin; // çalışan atamayı/türü/başlığı değiştirmez

  const toBody = (iso: string) => ({
    kind,
    title: title.trim() || KIND_LABEL[kind],
    startsAt: iso,
    durationMinutes: Number(duration) || 60,
    // Düzenlemede boş metin de gönderilir; gönderilmezse silinen adres/not eski haliyle kalırdı.
    address: address.trim() || (initial ? '' : undefined),
    note: note.trim() || (initial ? '' : undefined),
    status,
    ...(managerOnly ? {} : { assigneeIds: assignees }),
  });
  const [opened] = useState(() => toBody(localInputToIso(startsAt) ?? ''));

  const save = useMutation({
    mutationFn: async () => {
      const iso = localInputToIso(startsAt);
      if (!iso) throw new Error('Tarih ve saat seçin.');
      const body = toBody(iso);
      const editable = (b: typeof body) => (managerOnly ? { startsAt: b.startsAt, durationMinutes: b.durationMinutes, note: b.note, status: b.status } : b);
      // Yalnız değişen: başkasının bu arada değiştirdiği saat, durum ya da atama geri alınmasın.
      return initial ? field.updateAppointment(initial.id, changedFields(editable(opened), editable(body))) : field.createAppointment({ ...body, jobId, quoteId });
    },
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['field'] });
      if (r.conflicts.length) {
        setConflicts(r.conflicts);
        toast.warning('Kaydedildi — çakışma var', r.conflicts.map((c) => `${c.users.join(', ')}: ${c.title}`).join(' · '));
      } else {
        toast.success('Randevu kaydedildi');
      }
      onDone();
    },
    onError: (e) => toast.error('Kaydedilemedi', e instanceof Error && !('response' in e) ? e.message : apiErrorMessage(e)),
  });

  return (
    <form className="card space-y-2 !p-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <div className="grid gap-2 sm:grid-cols-3">
        <select className="input" aria-label="Tür" value={kind} disabled={managerOnly} onChange={(e) => setKind(e.target.value as AppointmentKind)}>
          {(Object.keys(KIND_LABEL) as AppointmentKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
        </select>
        <input className="input sm:col-span-2" placeholder={`Başlık (ör. ${KIND_LABEL[kind]} — Kadıköy)`} maxLength={160} value={title} disabled={managerOnly} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <input className="input sm:col-span-2" type="datetime-local" aria-label="Tarih ve saat" required value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
        <select className="input" aria-label="Süre" value={duration} onChange={(e) => setDuration(e.target.value)}>
          {[30, 60, 90, 120, 180, 240, 480].map((m) => <option key={m} value={m}>{m >= 60 ? `${m / 60} saat` : `${m} dk`}</option>)}
          {![30, 60, 90, 120, 180, 240, 480].includes(Number(duration)) && <option value={duration}>{duration} dk</option>}
        </select>
      </div>
      <input className="input" placeholder="Adres" maxLength={300} value={address} disabled={managerOnly} onChange={(e) => setAddress(e.target.value)} />
      <fieldset className="space-y-1" disabled={managerOnly}>
        <legend className="text-xs font-medium text-slate-600">Atanan çalışanlar</legend>
        <div className="flex flex-wrap gap-2">
          {[
            ...(members ?? []),
            // Ayrılmış çalışan listede olmadığı için atamadan çıkarılamıyordu.
            ...(members ? (initial?.assignees ?? []).filter((a) => !members.some((m) => m.id === a.id)).map((a) => ({ id: a.id, name: 'Ayrılmış çalışan' })) : []),
          ].map((m) => (
            <label key={m.id} className="flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs dark:bg-slate-700">
              <input type="checkbox" checked={assignees.includes(m.id)} onChange={(e) => setAssignees(e.target.checked ? [...assignees, m.id] : assignees.filter((x) => x !== m.id))} />
              {m.name}
            </label>
          ))}
        </div>
      </fieldset>
      <textarea className="input" rows={2} placeholder="Not (kapı kodu, ulaşım …)" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      {initial && (
        <select className="input !w-auto" aria-label="Durum" value={status} onChange={(e) => setStatus(e.target.value as AppointmentStatus)}>
          {(Object.keys(APPOINTMENT_STATUS_LABEL) as AppointmentStatus[]).map((s) => <option key={s} value={s}>{APPOINTMENT_STATUS_LABEL[s]}</option>)}
        </select>
      )}
      {conflicts.length > 0 && (
        <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900" role="alert">
          Çakışma: {conflicts.map((c) => `${c.users.join(', ')} aynı saatte "${c.title}" randevusunda`).join('; ')}.
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>Vazgeç</button>
        <button type="submit" className="btn btn-primary btn-sm" disabled={save.isPending}>Kaydet</button>
      </div>
    </form>
  );
}
