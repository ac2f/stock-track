import { flipList } from '../../components/motion/flipList';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  createRecurringJob,
  deleteRecurringJob,
  fetchRecurringJobs,
  runRecurringJob,
  updateRecurringJob,
  type RecurringJob,
} from '../../api/processing.api';
import { CustomerPicker } from '../../components/CustomerPicker';
import { formatDate, formatMoney, todayIso } from '../../lib/format';
import { apiErrorMessage, toast, undoToast } from '../../lib/toast';
import { NumberInput } from '../../components/ui/NumberInput';

const UNIT_LABEL: Record<string, string> = { piece: 'adet', area: 'm²', length: 'm', time: 'saat', weight: 'kg' };

/** "Her ay", "2 haftada bir". */
export function periodLabel(r: Pick<RecurringJob, 'period' | 'every'>): string {
  const unit = r.period === 'week' ? 'hafta' : 'ay';
  return r.every > 1 ? `${r.every} ${unit}da bir` : r.period === 'week' ? 'Her hafta' : 'Her ay';
}

/**
 * 🔁 Tekrarlayan işler (aylık bakım, haftalık afiş değişimi …): günü gelince her sabah
 * kuyruğa malzemesiz iş olarak düşer; tamamlanınca müşteriye faturalanır.
 */
export function RecurringJobsPanel({ canWrite }: { canWrite: boolean }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const { data } = useQuery({ queryKey: ['recurring-jobs'], queryFn: fetchRecurringJobs });
  // 13 Geri alınabilir silme: silinen satır hemen gizlenir, 5 sn içinde geri alınabilir.
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const list = (data ?? []).filter((r) => !hidden.has(r.id));
  const unhide = (id: string) =>
    setHidden((h) => {
      const n = new Set(h);
      n.delete(id);
      return n;
    });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['recurring-jobs'] });
    qc.invalidateQueries({ queryKey: ['queue'] });
  };
  const run = useMutation({
    mutationFn: (r: RecurringJob) => runRecurringJob(r.id, r.nextRunOn),
    onSuccess: (r) => {
      toast.success('İş kuyruğa eklendi.', `Sonraki: ${formatDate(r.nextRunOn)}`);
      refresh();
    },
    onError: (e) => {
      toast.error(apiErrorMessage(e));
      refresh();
    },
  });
  const toggle = useMutation({
    mutationFn: (r: RecurringJob) => updateRecurringJob(r.id, { active: !r.active }),
    onSuccess: refresh,
    onError: (e) => toast.error(apiErrorMessage(e)),
  });
  const del = useMutation({
    mutationFn: (id: string) => deleteRecurringJob(id),
    onSuccess: refresh,
    onError: (e, id) => {
      unhide(id);
      toast.error(apiErrorMessage(e));
    },
  });
  const removeWithUndo = (r: RecurringJob) => {
    setHidden((h) => new Set(h).add(r.id));
    undoToast(`"${r.title}" silindi`, { commit: () => del.mutate(r.id), undo: () => unhide(r.id) });
  };
  const activeCount = list.filter((r) => r.active).length;

  return (
    <section className="card" aria-label="Tekrarlayan işler">
      <button type="button" className="flex w-full items-center justify-between gap-2 text-left" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="font-semibold">🔁 Tekrarlayan işler {list.length > 0 && <span className="text-sm font-normal text-slate-500">({activeCount} etkin)</span>}</span>
        <span className="text-sm text-indigo-600">{open ? 'Gizle' : 'Göster'}</span>
      </button>
      {open && (
        <div className="mt-3 space-y-2" ref={flipList}>
          {list.length === 0 && <p className="text-sm text-slate-500">Henüz yok. Aylık bakım, haftalık afiş değişimi gibi işleri ekleyin; günü gelince sabah kuyruğa düşer.</p>}
          {list.map((r) => (
            <div key={r.id} className={`flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 p-2 text-sm dark:border-slate-700 ${r.active ? '' : 'opacity-60'}`}>
              <div className="min-w-0 flex-1 basis-56">
                <p className="font-semibold">{r.title}</p>
                <p className="text-xs text-slate-500">
                  {r.customer?.name ?? '—'} · {periodLabel(r)} · {Number(r.quantity)} {UNIT_LABEL[r.billingUnit] ?? ''} × {formatMoney(r.unitPrice)}
                  {' · '}sonraki {formatDate(r.nextRunOn)}
                  {r.lastRunOn && ` · son ${formatDate(r.lastRunOn)}`}
                </p>
              </div>
              {canWrite && (
                <div className="flex shrink-0 gap-1.5">
                  <button type="button" className="btn-secondary btn-sm" disabled={run.isPending || !r.active} onClick={() => run.mutate(r)} title="Günü beklemeden şimdi kuyruğa ekle">
                    Şimdi oluştur
                  </button>
                  <button type="button" className="btn-ghost btn-sm" disabled={toggle.isPending} onClick={() => toggle.mutate(r)}>
                    {r.active ? 'Durdur' : 'Sürdür'}
                  </button>
                  <button
                    type="button"
                    className="btn-danger-soft btn-sm"
                    title="Bundan sonra oluşturulmaz; kuyruktaki işler kalır. 5 sn içinde geri alınabilir."
                    onClick={() => removeWithUndo(r)}
                  >
                    Sil
                  </button>
                </div>
              )}
            </div>
          ))}
          {canWrite && (adding ? <RecurringForm onDone={() => { setAdding(false); refresh(); }} /> : (
            <button type="button" className="btn-secondary btn-sm" onClick={() => setAdding(true)}>
              + Tekrarlayan iş ekle
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function RecurringForm({ onDone }: { onDone: () => void }) {
  const [customerId, setCustomerId] = useState('');
  const [title, setTitle] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState('piece');
  const [price, setPrice] = useState('');
  const [period, setPeriod] = useState<'week' | 'month'>('month');
  const [every, setEvery] = useState('1');
  const [start, setStart] = useState(todayIso());
  const [note, setNote] = useState('');
  const mut = useMutation({
    mutationFn: () =>
      createRecurringJob({
        customerId,
        title: title.trim(),
        quantity: Number(quantity) || 1,
        billingUnit: unit,
        unitPrice: Number(price) || 0,
        period,
        every: Math.max(1, Math.round(Number(every) || 1)),
        nextRunOn: start,
        note: note.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success('Tekrarlayan iş eklendi.');
      onDone();
    },
    onError: (e) => toast.error(apiErrorMessage(e)),
  });
  const ok = !!customerId && title.trim().length > 0 && price !== '' && !!start;
  return (
    <div className="space-y-2 rounded-xl border border-indigo-200 p-3 dark:border-indigo-800">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="label">Müşteri</span>
          <CustomerPicker onChange={(id) => setCustomerId(id)} />
        </label>
        <label className="block">
          <span className="label">İş</span>
          <input className="input" value={title} maxLength={160} placeholder="Aylık tabela bakımı" onChange={(e) => setTitle(e.target.value)} />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <label className="block">
          <span className="label">Miktar</span>
          <NumberInput className="input" inputMode="decimal" min={0} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Birim</span>
          <select className="input" value={unit} onChange={(e) => setUnit(e.target.value)}>
            {Object.entries(UNIT_LABEL).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">Birim fiyat</span>
          <NumberInput money className="input" inputMode="decimal" min={0} value={price} onChange={(e) => setPrice(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">İlk gün</span>
          <input className="input" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <label className="block">
          <span className="label">Sıklık</span>
          <select className="input" value={period} onChange={(e) => setPeriod(e.target.value as 'week' | 'month')}>
            <option value="month">Aylık</option>
            <option value="week">Haftalık</option>
          </select>
        </label>
        <label className="block">
          <span className="label">Kaç {period === 'week' ? 'haftada' : 'ayda'} bir</span>
          <NumberInput className="input" inputMode="numeric" min={1} max={12} value={every} onChange={(e) => setEvery(e.target.value)} />
        </label>
        <label className="col-span-2 block">
          <span className="label">Not (ops.)</span>
          <input className="input" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-secondary btn-sm" onClick={onDone}>Vazgeç</button>
        <button type="button" className="btn-primary btn-sm" disabled={!ok || mut.isPending} onClick={() => mut.mutate()}>Kaydet</button>
      </div>
    </div>
  );
}
