import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import {
  approveCount,
  cancelCount,
  createCount,
  fetchCount,
  fetchCounts,
  saveCountLines,
  type CountLine,
  type CountStatus,
} from '../../api/stock.api';
import { fetchMaterialCategories } from '../../api/materials.api';
import { fetchWarehouses } from '../../api/warehouses.api';
import { confirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingBlock } from '../../components/ui/Loading';
import { useAuth } from '../../context/AuthContext';
import { formatDateTime, formatNumber } from '../../lib/format';
import { countInputValid, countTotals, filterLines, parseCountInput, type CountFilter } from '../../lib/stockCount';
import { apiErrorMessage, toast } from '../../lib/toast';

const STATUS_LABEL: Record<CountStatus, string> = { open: 'Açık', approved: 'Onaylandı', cancelled: 'İptal' };

/** Stok sayımı: oturum listesi + yeni oturum + sayım girişi (mobil uyumlu) + yönetici onayı. */
export function CountsPanel() {
  const [openId, setOpenId] = useState<string | null>(null);
  return openId ? <CountDetail id={openId} onBack={() => setOpenId(null)} /> : <CountList onOpen={setOpenId} />;
}

function CountList({ onOpen }: { onOpen: (id: string) => void }) {
  const qc = useQueryClient();
  const { can } = useAuth();
  const { data, isLoading } = useQuery({ queryKey: ['stock-counts'], queryFn: fetchCounts });
  const { data: warehouses } = useQuery({ queryKey: ['warehouses'], queryFn: fetchWarehouses });
  const { data: categories } = useQuery({ queryKey: ['material-categories'], queryFn: fetchMaterialCategories });
  const [title, setTitle] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const create = useMutation({
    mutationFn: () => createCount({ title: title || undefined, warehouseId: warehouseId || undefined, categoryId: categoryId || undefined }),
    onSuccess: (c) => {
      void qc.invalidateQueries({ queryKey: ['stock-counts'] });
      setTitle('');
      onOpen(c.id);
    },
    onError: (e) => toast.error('Sayım açılamadı', apiErrorMessage(e)),
  });

  return (
    <div className="space-y-3">
      {can('stock', 'write') && (
        <section className="card space-y-2 !p-3">
          <h2 className="text-sm font-semibold">Yeni sayım</h2>
          <p className="text-xs text-slate-500">
            Her kalem, sayıldığı andaki stokla karşılaştırılır. Sayımı girmek stoğu değiştirmez; fark yalnız yönetici onaylayınca stoğa işlenir.
          </p>
          <div className="grid gap-2 sm:grid-cols-4">
            <input className="input" placeholder="Ad (ör. Yıl sonu)" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
            <select className="input" value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} aria-label="Depo">
              <option value="">Tüm depolar</option>
              {warehouses?.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
            <select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label="Kategori">
              <option value="">Tüm kategoriler</option>
              {categories?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <button className="btn-primary" disabled={create.isPending} onClick={() => create.mutate()}>Sayımı aç</button>
          </div>
        </section>
      )}
      {isLoading ? (
        <LoadingBlock />
      ) : !data?.length ? (
        <EmptyState icon="🧮" title="Henüz sayım yok" hint="Rafı sayıp sistemle karşılaştırmak için yukarıdan yeni sayım açın." />
      ) : (
        <ul className="space-y-1.5">
          {data.map((c) => (
            <li key={c.id}>
              <button className="card w-full !p-3 text-left" onClick={() => onOpen(c.id)}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{c.title}</span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs">{STATUS_LABEL[c.status]}</span>
                </div>
                <div className="text-xs text-slate-500">
                  {formatDateTime(c.createdAt)} · {c.countedCount}/{c.lineCount} sayıldı · {c.diffCount} farklı
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CountDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const qc = useQueryClient();
  const { isShopAdmin, can } = useAuth();
  const { data, isLoading } = useQuery({ queryKey: ['stock-count', id], queryFn: () => fetchCount(id) });
  const [filter, setFilter] = useState<CountFilter>('all');
  const [search, setSearch] = useState('');
  // Kaydedilmemiş girişler: satır kimliği → metin.
  const [draft, setDraft] = useState<Record<string, string>>({});
  useEffect(() => setDraft({}), [id]);

  const editable = data?.status === 'open' && can('stock', 'write');
  const lines: CountLine[] = useMemo(
    () =>
      (data?.lines ?? []).map((l) => {
        const raw = draft[l.id];
        if (raw === undefined) return l;
        const v = parseCountInput(raw);
        return v === undefined ? l : { ...l, countedQty: v, diff: v == null ? null : v - l.expectedQty };
      }),
    [data, draft],
  );
  const shown = useMemo(() => filterLines(lines, filter, search), [lines, filter, search]);
  const totals = useMemo(() => countTotals(lines), [lines]);
  const invalid = (data?.lines ?? []).some((l) => draft[l.id] !== undefined && !countInputValid(l, draft[l.id]));

  const save = useMutation({
    mutationFn: async () => {
      const payload = Object.entries(draft)
        .map(([lineId, raw]) => ({ lineId, countedQty: parseCountInput(raw) }))
        .filter((x): x is { lineId: string; countedQty: number | null } => x.countedQty !== undefined);
      for (let i = 0; i < payload.length; i += 200) await saveCountLines(id, payload.slice(i, i + 200));
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['stock-count', id] });
      setDraft({});
      toast.success('Sayım girişleri kaydedildi');
    },
    onError: (e) => toast.error('Kaydedilemedi', apiErrorMessage(e)),
  });
  const approve = useMutation({
    mutationFn: (seen?: string) => approveCount(id, seen),
    onSuccess: (r) => {
      void qc.invalidateQueries();
      toast.success('Sayım onaylandı', `${r.applied} satırda fark stoğa işlendi.`);
    },
    onError: (e) => {
      toast.error('Onaylanamadı', apiErrorMessage(e));
      void qc.invalidateQueries({ queryKey: ['stock-count', id] });
    },
  });
  const cancel = useMutation({
    mutationFn: () => cancelCount(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['stock-counts'] });
      onBack();
    },
    onError: (e) => toast.error('İptal edilemedi', apiErrorMessage(e)),
  });

  if (isLoading || !data) return <LoadingBlock />;
  const dirty = Object.keys(draft).length > 0;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button className="btn-ghost btn-sm" onClick={onBack}>← Sayımlar</button>
        <div className="text-sm font-semibold">
          {data.title} <span className="text-xs font-normal text-slate-500">({STATUS_LABEL[data.status]})</span>
        </div>
      </div>
      <div className="card !p-2.5 text-xs text-slate-600">
        {totals.counted}/{totals.total} sayıldı · {totals.diffLines} farklı · eksik {formatNumber(totals.shortage)} · fazla {formatNumber(totals.surplus)}
      </div>
      <div className="flex flex-wrap gap-2">
        <input className="input !w-auto min-w-0 flex-1" placeholder="Ara (ad ya da kod)" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="input !w-auto" value={filter} onChange={(e) => setFilter(e.target.value as CountFilter)} aria-label="Süzgeç">
          <option value="all">Tümü</option>
          <option value="todo">Sayılmayanlar</option>
          <option value="diff">Farklı çıkanlar</option>
        </select>
      </div>

      <ul className="space-y-1.5">
        {shown.map((l) => {
          const raw = draft[l.id];
          const bad = raw !== undefined && !countInputValid(l, raw);
          return (
            <li key={l.id} className="card flex items-center gap-2 !p-2.5">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{l.plateName ?? '—'}</div>
                <div className="text-xs text-slate-500">
                  {l.sku} · sistemde {formatNumber(l.expectedQty)} {l.unit}
                  {l.diff != null && l.diff !== 0 && (
                    <span className={l.diff < 0 ? ' font-semibold text-red-600' : ' font-semibold text-emerald-700'}>
                      {' '}· fark {l.diff > 0 ? '+' : ''}{formatNumber(l.diff)}
                    </span>
                  )}
                </div>
                {bad && (
                  <div className="text-xs text-red-600">
                    {l.sheet ? 'Bu satır tek tabaka: 1 (var) ya da 0 (yok) yazın. Fazla tabakayı stoka yeni ekleyin.' : 'Geçerli bir sayı yazın.'}
                  </div>
                )}
              </div>
              {editable ? (
                <input
                  className={`input !w-24 text-right ${bad ? 'border-red-500' : ''}`}
                  inputMode="decimal"
                  aria-label={`${l.plateName ?? 'Kalem'} sayılan miktar`}
                  placeholder={l.sheet ? '1 / 0' : 'Sayılan'}
                  value={raw ?? (l.countedQty == null ? '' : String(l.countedQty))}
                  onChange={(e) => setDraft((d) => ({ ...d, [l.id]: e.target.value }))}
                />
              ) : (
                <div className="w-20 text-right text-sm">{l.countedQty == null ? '—' : formatNumber(l.countedQty)}</div>
              )}
            </li>
          );
        })}
      </ul>
      {!shown.length && <EmptyState compact icon="🔎" title="Gösterilecek satır yok" />}

      {editable && (
        <div className="sticky -bottom-6 z-10 flex flex-wrap gap-2 rounded-xl bg-white/90 p-2 shadow backdrop-blur md:bottom-2 dark:bg-slate-900/90">
          <button className="btn-primary" disabled={!dirty || invalid || save.isPending} onClick={() => save.mutate()}>Girişleri kaydet</button>
          {isShopAdmin && (
            <button
              className="btn-success"
              disabled={dirty || approve.isPending || totals.counted === 0}
              title={dirty ? 'Önce girişleri kaydedin' : undefined}
              onClick={async () => {
                const seen = data.revision; // sorudaki sayı hangi hâle aitse o onaylanır
                if (await confirmDialog({ message: `${totals.diffLines} satırdaki fark stoğa işlenecek. Onaylansın mı?`, confirmText: 'Onayla' })) approve.mutate(seen);
              }}
            >
              Onayla ve stoğa işle
            </button>
          )}
          <button
            className="btn-danger-soft ml-auto"
            disabled={cancel.isPending}
            onClick={async () => {
              if (await confirmDialog({ message: 'Sayım iptal edilsin mi? Stok değişmez.', danger: true, confirmText: 'İptal et' })) cancel.mutate();
            }}
          >
            Sayımı iptal et
          </button>
          {!isShopAdmin && <span className="self-center text-xs text-slate-500">Onayı işletme yöneticisi verir.</span>}
        </div>
      )}
    </div>
  );
}
