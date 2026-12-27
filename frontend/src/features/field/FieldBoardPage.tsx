import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { field, type BoardCard } from '../../api/field.api';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingBlock } from '../../components/ui/Loading';
import { PageHeader } from '../../components/ui/PageHeader';
import { useAuth } from '../../context/AuthContext';
import { formatDateTime, formatNumber } from '../../lib/format';
import { apiErrorMessage, toast } from '../../lib/toast';
import { FieldDialog } from './FieldDialog';

/** İş panosu (kanban): aşama sütunları, düğmeyle ilerlet. Sürükle-bırak yok; kart açılınca dosya/prova/randevu. */
export function FieldBoardPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const canWrite = can('processing', 'write');
  const [open, setOpen] = useState<BoardCard | null>(null);
  const [editing, setEditing] = useState(false);
  const { data, isLoading } = useQuery({ queryKey: ['field', 'board'], queryFn: field.board, refetchInterval: 45_000 });
  const advance = useMutation({
    mutationFn: (id: string) => field.advance(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['field', 'board'] }),
    onError: (e) => toast.error('İlerletilemedi', apiErrorMessage(e)),
  });
  const columns = data?.columns.filter((c) => c.stage || c.jobs.length) ?? [];
  const last = data?.stages[data.stages.length - 1]?.id;
  return (
    <div>
      <PageHeader
        icon="🧭"
        title="İş panosu"
        subtitle="Aktif işler aşamalarına göre. Düğmeyle sıradaki aşamaya ilerletin; müşteri yalnız aşamanın adını görür."
        actions={can('settings', 'write') ? <button className="btn btn-secondary btn-sm" onClick={() => setEditing(!editing)}>{editing ? 'Aşama ayarını kapat' : 'Aşamaları düzenle'}</button> : undefined}
      />
      {editing && data && <StageEditor stages={data.stages} onClose={() => setEditing(false)} />}
      {isLoading && <LoadingBlock rows={4} />}
      {data && data.columns.every((c) => c.jobs.length === 0) && <EmptyState icon="🛠️" title="Aktif iş yok" hint="Kuyruğa iş eklendiğinde burada aşamasıyla görünür." />}
      <div className="flex gap-3 overflow-x-auto pb-3">
        {columns.map((c) => (
          <section key={c.stage?.id ?? 'none'} className="w-72 shrink-0 rounded-xl bg-slate-100 p-2 dark:bg-slate-800/60" aria-label={c.stage?.name ?? 'Aşamasız'}>
            <h3 className="mb-2 flex items-center justify-between px-1 text-sm font-semibold">
              {c.stage?.name ?? 'Aşamasız'}
              <span className="rounded-full bg-white px-2 text-xs dark:bg-slate-700">{c.jobs.length}</span>
            </h3>
            <ul className="space-y-2">
              {c.jobs.map((j) => (
                <li key={j.id} className="card space-y-1 !p-2.5">
                  <button className="text-left text-sm font-semibold hover:underline" onClick={() => setOpen(j)}>{j.name}</button>
                  <p className="text-xs text-slate-500">
                    {j.customerName ?? 'Müşterisiz'} · {formatNumber(j.quantity)} {j.quantityUnit ?? 'adet'}{j.widthMm && j.heightMm ? ` · ${j.widthMm}×${j.heightMm} mm` : ''}
                  </p>
                  {j.nextAppointment && <p className="text-xs">📅 {formatDateTime(j.nextAppointment)}</p>}
                  {canWrite && c.stage?.id !== last && (
                    <button className="btn btn-primary btn-sm w-full" disabled={advance.isPending} onClick={() => advance.mutate(j.id)}>İlerlet →</button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {open && <FieldDialog kind="jobs" id={open.id} title={open.name} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Aşama listesi düzenleyici: ad, sıra (yukarı/aşağı), ekle, kaldır. Üzerinde aktif iş olan aşama silinemez (sunucu söyler). */
function StageEditor({ stages, onClose }: { stages: { id: string; name: string }[]; onClose: () => void }) {
  const qc = useQueryClient();
  const [rows, setRows] = useState<{ id?: string; name: string }[]>(stages.map((s) => ({ id: s.id, name: s.name })));
  const save = useMutation({
    mutationFn: () => field.saveStages(rows.map((r) => ({ id: r.id, name: r.name.trim() }))),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['field'] });
      toast.success('Aşamalar kaydedildi');
      onClose();
    },
    onError: (e) => toast.error('Kaydedilemedi', apiErrorMessage(e)),
  });
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[i], next[j]] = [next[j], next[i]];
    setRows(next);
  };
  return (
    <div className="card mb-3 space-y-2">
      <h2 className="text-sm font-semibold">İş aşamaları (sırayla)</h2>
      {rows.map((r, i) => (
        <div key={r.id ?? `n${i}`} className="flex items-center gap-1.5">
          <input className="input" aria-label={`Aşama ${i + 1}`} maxLength={40} value={r.name} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} />
          <button className="btn btn-ghost btn-sm" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Yukarı">↑</button>
          <button className="btn btn-ghost btn-sm" onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label="Aşağı">↓</button>
          <button className="btn btn-danger-soft btn-sm" onClick={() => setRows(rows.filter((_, k) => k !== i))} disabled={rows.length <= 2} aria-label="Kaldır">✕</button>
        </div>
      ))}
      <div className="flex gap-2">
        <button className="btn btn-secondary btn-sm" onClick={() => setRows([...rows, { name: '' }])} disabled={rows.length >= 12}>＋ Aşama ekle</button>
        <button className="btn btn-primary btn-sm" disabled={save.isPending || rows.some((r) => !r.name.trim())} onClick={() => save.mutate()}>Kaydet</button>
      </div>
    </div>
  );
}
