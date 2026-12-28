import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { MachineRecord } from '../../api/businessProfile.api';
import { fetchQuote, setQuoteMachine } from '../../api/quotes.api';
import { LoadingBlock, Spinner } from '../../components/ui/Loading';
import { useMachines } from '../../hooks/useReferenceData';
import { apiErrorMessage, toast } from '../../lib/toast';
import type { Quote } from '../../types';

/** Seçicide görünecek makineler: kullanımdakiler + kayıtta zaten seçili olan (pasif ya da silinmiş olsa da). */
export function machineOptions(
  machines: Pick<MachineRecord, 'id' | 'name' | 'isActive'>[],
  selected?: string | null,
): { id: string; label: string }[] {
  const list = machines
    .filter((m) => m.isActive || m.id === selected)
    .map((m) => ({ id: m.id, label: m.isActive ? m.name : `${m.name} (pasif)` }));
  if (selected && !machines.some((m) => m.id === selected)) list.push({ id: selected, label: 'Silinmiş makine' });
  return list;
}

export function MachineSelect({
  value,
  onChange,
  emptyLabel,
  label,
  className = 'input',
}: {
  value: string | null | undefined;
  onChange: (id: string | null) => void;
  /** Seçim yokken görünen metin ("Makine yok" / "Teklifin makinesi"). */
  emptyLabel: string;
  /** Ekran okuyucu adı. */
  label: string;
  className?: string;
}) {
  const { data: machines = [] } = useMachines();
  return (
    <select className={className} aria-label={label} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">{emptyLabel}</option>
      {machineOptions(machines, value).map((m) => (
        <option key={m.id} value={m.id}>
          {m.label}
        </option>
      ))}
    </select>
  );
}

/** Teklif formunun başındaki makine alanı; istenirse kalemlere ayrı makine seçilir. */
export function QuoteMachineField({
  value,
  onChange,
  perLine,
  onPerLine,
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  perLine: boolean;
  onPerLine: (on: boolean) => void;
}) {
  const { data: machines, isLoading } = useMachines();
  if (isLoading) return null;
  if (!machines?.length && !value) {
    return (
      <p className="text-xs text-slate-500">
        🛠️ Teklifi bir makineye bağlayıp raporda makine kazancını görmek için önce{' '}
        <Link to="/business" className="text-blue-600 underline">
          İşletme sayfasından makine ekleyin
        </Link>
        .
      </p>
    );
  }
  return (
    <div className="space-y-1">
      <span className="label">🛠️ Makine (kuyruk, rapor ve önerilen gün için; müşteri görmez)</span>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <MachineSelect
          className="input !w-full sm:!w-72"
          label="Teklifin makinesi"
          emptyLabel="Makine yok"
          value={value}
          onChange={onChange}
        />
        <label className="flex min-h-[36px] items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={perLine} onChange={(e) => onPerLine(e.target.checked)} />
          Kalemlere ayrı makine seç
        </label>
      </div>
    </div>
  );
}

/** 🛠️ Var olan (onaylı, dönüşmüş) teklifi makineye bağlar: fiyat, stok ve cari değişmez. */
export function QuoteMachineDialog({ q, onClose }: { q: Quote; onClose: () => void }) {
  // Seçimler sunucudaki son hâlden başlar (önbellekteki eski kayıt formu yanlış doldurmasın).
  const { data, isFetching, isError } = useQuery({ queryKey: ['quotes', 'detail', q.id], queryFn: () => fetchQuote(q.id), staleTime: 0 });
  const [full, setFull] = useState<Quote | null>(null);
  if (!full && data && !isFetching) setFull(data);
  return (
    <div
      className="animate-fade fixed inset-0 z-[80] flex items-end justify-center bg-slate-900/60 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Teklifi makineye bağla"
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col gap-3 rounded-t-2xl bg-white p-4 shadow-2xl sm:rounded-2xl dark:bg-slate-800">
        <div>
          <h2 className="font-semibold">🛠️ {q.quoteNo} — makine</h2>
          <p className="text-xs text-slate-500">
            Yalnız raporda ve üretim kuyruğunda kullanılır; müşteri görmez, fiyat ve ekstre değişmez.
          </p>
        </div>
        {full ? (
          <MachineForm q={full} onClose={onClose} />
        ) : isError ? (
          <>
            <p className="text-sm text-red-600">Teklif yüklenemedi.</p>
            <button className="btn-secondary" onClick={onClose}>
              Kapat
            </button>
          </>
        ) : (
          <LoadingBlock />
        )}
      </div>
    </div>
  );
}

function MachineForm({ q, onClose }: { q: Quote; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: machines } = useMachines();
  const [machineId, setMachineId] = useState<string | null>(q.machineId ?? null);
  const [lines, setLines] = useState<Record<string, string | null>>(() =>
    Object.fromEntries(q.items.map((i) => [i.id, i.machineId ?? null])),
  );
  const [perLine, setPerLine] = useState(() => q.items.some((i) => i.machineId));
  const mut = useMutation({
    mutationFn: () =>
      setQuoteMachine(q.id, {
        machineId,
        items: q.items.map((i) => ({ id: i.id, machineId: perLine ? lines[i.id] : null })),
      }),
    onSuccess: () => {
      for (const key of ['quotes', 'queue', 'machine-earnings']) void qc.invalidateQueries({ queryKey: [key] });
      toast.success(`${q.quoteNo}: makine kaydedildi.`);
      onClose();
    },
    onError: (e) => toast.error(apiErrorMessage(e, 'Makine kaydedilemedi.')),
  });
  if (machines && !machines.length && !machineId) {
    return (
      <>
        <p className="text-sm">
          Kayıtlı makine yok.{' '}
          <Link to="/business" className="text-blue-600 underline">
            İşletme sayfasından makine ekleyin
          </Link>
          .
        </p>
        <button className="btn-secondary" onClick={onClose}>
          Kapat
        </button>
      </>
    );
  }
  return (
    <>
      <MachineSelect label="Teklifin makinesi" emptyLabel="Makine yok" value={machineId} onChange={setMachineId} />
      {q.items.length > 1 && (
        <label className="flex min-h-[36px] items-center gap-2 text-sm">
          <input type="checkbox" checked={perLine} onChange={(e) => setPerLine(e.target.checked)} />
          Kalemlere ayrı makine seç
        </label>
      )}
      {perLine && (
        <ul className="min-h-0 space-y-2 overflow-y-auto">
          {q.items.map((it, i) => {
            const name = it.displayName || it.itemName || 'Kalem';
            return (
              <li key={it.id} className="grid grid-cols-1 items-center gap-1 text-sm sm:grid-cols-2 sm:gap-2">
                <span className="min-w-0 truncate" title={name}>
                  {i + 1}. {name}
                </span>
                <MachineSelect
                  label={`${i + 1}. kalemin makinesi`}
                  emptyLabel="Teklifin makinesi"
                  value={lines[it.id]}
                  onChange={(id) => setLines((s) => ({ ...s, [it.id]: id }))}
                />
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex gap-2">
        <button className="btn-secondary flex-1" onClick={onClose}>
          Vazgeç
        </button>
        <button className="btn-primary flex-1" disabled={mut.isPending} onClick={() => mut.mutate()}>
          {mut.isPending && <Spinner />}
          Kaydet
        </button>
      </div>
    </>
  );
}
