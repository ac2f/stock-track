import { SlideIn } from '../../components/motion/SlideIn';
import { slideTabs } from '../../components/motion/slideTabs';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { field, KIND_LABEL, type Appointment } from '../../api/field.api';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingBlock } from '../../components/ui/Loading';
import { PageHeader } from '../../components/ui/PageHeader';
import { useAuth } from '../../context/AuthContext';
import { useUrlField } from '../../hooks/useUrlState';
import { AppointmentForm } from './AppointmentForm';
import { AppointmentCard } from './AppointmentsSection';
import { dayKey, dayStart, groupByDay, weekStart } from './fieldHelpers';
import { closeSaved } from '../../lib/closeSaved';

type View = 'week' | 'day' | 'mine';
const DAY_NAMES = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];

/** Keşif / montaj / teslim takvimi: hafta ve gün görünümü (basit ızgara) ve çalışanın "Bugünkü işlerim" listesi. */
export function SchedulePage() {
  const { can } = useAuth();
  const canWrite = can('processing', 'write');
  const [view, setView] = useUrlField<View>('view', 'mine', ['week', 'day', 'mine']);
  const [anchor, setAnchor] = useState(() => dayStart(new Date()));
  const [assignee, setAssignee] = useState('');
  const [form, setForm] = useState<{ edit?: Appointment } | null>(null);
  const { data: members } = useQuery({ queryKey: ['field', 'members'], queryFn: field.members });

  const from = view === 'week' ? weekStart(anchor) : view === 'day' ? anchor : dayStart(new Date());
  const to = dayStart(from, view === 'week' ? 7 : 1);
  const { data, isLoading } = useQuery({
    queryKey: ['field', 'appointments', view, from.toISOString(), assignee],
    queryFn: () => (view === 'mine' ? field.mine(from.toISOString(), to.toISOString()) : field.appointments({ from: from.toISOString(), to: to.toISOString(), assigneeId: assignee || undefined })),
    refetchInterval: 60_000,
  });
  const byDay = groupByDay(data ?? []);
  const days = Array.from({ length: view === 'week' ? 7 : 1 }, (_, i) => dayStart(from, i));
  const shift = (n: number) => setAnchor(dayStart(anchor, n * (view === 'week' ? 7 : 1)));

  return (
    <div>
      <PageHeader
        icon="📅"
        title="Keşif / montaj takvimi"
        subtitle="İşlere bağlı keşif, montaj ve teslim randevuları. Aynı çalışanın aynı saatteki iki randevusu uyarı verir."
        actions={canWrite && !form ? <button className="btn btn-primary btn-sm" onClick={() => setForm({})}>＋ Randevu</button> : undefined}
      />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div ref={slideTabs} className="flex gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800" role="tablist">
          {([['mine', 'Bugünkü işlerim'], ['day', 'Gün'], ['week', 'Hafta']] as const).map(([id, label]) => (
            <button key={id} role="tab" aria-selected={view === id} onClick={() => setView(id)} className={`min-h-[36px] rounded-lg px-3 text-sm font-medium ${view === id ? 'bg-white shadow-sm dark:bg-slate-700' : 'text-slate-600 dark:text-slate-300'}`}>{label}</button>
          ))}
        </div>
        {view !== 'mine' && (
          <>
            <button className="btn btn-secondary btn-sm" onClick={() => shift(-1)} aria-label="Önceki">‹</button>
            <button className="btn btn-secondary btn-sm" onClick={() => setAnchor(dayStart(new Date()))}>Bugün</button>
            <button className="btn btn-secondary btn-sm" onClick={() => shift(1)} aria-label="Sonraki">›</button>
            <select className="input !w-auto" aria-label="Çalışan" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
              <option value="">Tüm çalışanlar</option>
              {members?.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </>
        )}
      </div>
      {form && <div className="mb-3"><AppointmentForm key={form.edit?.id ?? 'new'} initial={form.edit} onDone={() => setForm(closeSaved((f) => f.edit?.id, form.edit?.id))} onCancel={() => setForm(null)} /></div>}
      {isLoading && <LoadingBlock rows={3} />}
      {view === 'mine' && data?.length === 0 && <EmptyState icon="🌤️" title="Bugün size atanmış randevu yok" />}
      {/* 09: ileri/geri gün ve hafta, görünüm değişimi yönüne göre kayarak gelir. */}
      <SlideIn index={(['mine', 'day', 'week'] as const).indexOf(view) * 1e6 + Math.round(anchor.getTime() / 864e5)}>
      <div className={view === 'week' ? 'grid gap-2 md:grid-cols-2 xl:grid-cols-4' : 'space-y-2'}>
        {days.map((d) => {
          const items = byDay.get(dayKey(d)) ?? [];
          if (view === 'mine') return items.map((a) => <AppointmentCard key={a.id} a={a} onEdit={canWrite ? (x) => setForm({ edit: x }) : undefined} />);
          const isToday = dayKey(d) === dayKey(new Date());
          return (
            <section key={dayKey(d)} className={`rounded-xl border p-2 ${isToday ? 'border-blue-400 bg-blue-50/40 dark:bg-blue-950/20' : 'border-slate-200 dark:border-slate-700'}`} aria-label={DAY_NAMES[(d.getDay() + 6) % 7]}>
              <h3 className="mb-1.5 text-sm font-semibold">{DAY_NAMES[(d.getDay() + 6) % 7]} <span className="text-xs font-normal text-slate-500">{d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })}</span></h3>
              {items.length === 0 ? <p className="text-xs text-slate-400">Randevu yok</p> : <div className="space-y-1.5">{items.map((a) => <AppointmentCard key={a.id} a={a} onEdit={canWrite ? (x) => setForm({ edit: x }) : undefined} />)}</div>}
            </section>
          );
        })}
      </div>
      </SlideIn>
      <p className="mt-3 text-xs text-slate-500">Türler: {Object.values(KIND_LABEL).join(', ')}. Çalışan yalnız kendisine atanan randevunun zamanını, notunu ve durumunu düzenler.</p>
    </div>
  );
}
