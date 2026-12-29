import { useEffect, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  fetchEntryRemoval,
  fetchStockHistory,
  removeStockEntry,
  type HistoryFilters,
  type HistoryKind,
  type StockHistoryRow,
} from '../../api/stock.api';
import { Pagination } from '../../components/Pagination';
import { DateRangeFilter } from '../../components/ui/DateRangeFilter';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingBlock } from '../../components/ui/Loading';
import { PageHeader } from '../../components/ui/PageHeader';
import { useAuth } from '../../context/AuthContext';
import { useUrlState } from '../../hooks/useUrlState';
import { formatDate, formatDateTime, formatNumber } from '../../lib/format';
import { apiErrorMessage } from '../../lib/toast';
import { byDay, historyAmount, historyLink } from './historyText';

const KINDS: { key: '' | HistoryKind; label: string }[] = [
  { key: '', label: 'Hepsi' },
  { key: 'in', label: 'Girenler' },
  { key: 'cut', label: 'Kesilenler' },
  { key: 'sold', label: 'Satılanlar' },
];
const ICON: Record<StockHistoryRow['kind'], string> = { in: '📥', cut: '✂️', sold: '🏷️', other: '↔️' };
const UNIT = { sheet: 'tabaka', length: 'metre', piece: 'adet' } as const;

/** Ne girdi, ne kesildi, ne satıldı; gün gün (docs/REHBER.md § 4). Yanlış giriş buradan silinir (yalnız yönetici). */
export function StockHistoryPage() {
  const { can, isShopAdmin } = useAuth();
  const [pageSize, setPageSize] = useState(50);
  const [filters, setFilters] = useUrlState<HistoryFilters>({ page: 1, limit: pageSize, kind: '' }, { keys: ['kind', 'search', 'from', 'to', 'page'] });
  const [text, setText] = useState(filters.search ?? '');
  const [removing, setRemoving] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      const search = text.trim() || undefined;
      setFilters((f) => ((f.search || undefined) === search ? f : { ...f, search, page: 1 }));
    }, 300);
    return () => clearTimeout(t);
  }, [text, setFilters]);
  const { data, isLoading, isError } = useQuery({
    queryKey: ['stock-history', filters],
    queryFn: () => fetchStockHistory(filters),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="space-y-3">
      <PageHeader icon="🕘" title="Stok geçmişi" subtitle="Hangi malzeme ne zaman girdi, kimin işi için kesildi, kime satıldı." help="stok-gecmisi" />
      <div className="flex gap-1 overflow-x-auto" role="group" aria-label="Göster">
        {KINDS.map((k) => (
          <button
            key={k.key}
            type="button"
            aria-pressed={(filters.kind ?? '') === k.key}
            className={(filters.kind ?? '') === k.key ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}
            onClick={() => setFilters((f) => ({ ...f, kind: k.key, page: 1 }))}
          >
            {k.label}
          </button>
        ))}
      </div>
      <input
        className="input"
        type="search"
        placeholder="Malzeme, müşteri ya da teklif no ara"
        aria-label="Malzeme, müşteri ya da teklif no ara"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <DateRangeFilter value={{ from: filters.from, to: filters.to }} onChange={(r) => setFilters((f) => ({ ...f, ...r, page: 1 }))} />

      {isLoading ? (
        <LoadingBlock />
      ) : isError && !data ? (
        <EmptyState icon="⚠️" title="Geçmiş yüklenemedi" hint="Bağlantınızı kontrol edip sayfayı yenileyin." />
      ) : !data?.items.length ? (
        <EmptyState icon="🕘" title="Kayıt yok" hint="Bu arama ve tarihte giren, kesilen ya da satılan malzeme yok." />
      ) : (
        <>
          {byDay(data.items).map((g) => (
            <section key={g.day}>
              <h2 className="mb-1 text-sm font-semibold text-slate-600 dark:text-slate-300">{formatDate(g.day)}</h2>
              <ul className="card divide-y divide-slate-100 !p-0 dark:divide-slate-800">
                {g.rows.map((r) => (
                  <Row
                    key={`${r.kind}-${r.id}`}
                    row={r}
                    link={historyLink(r, can)}
                    canRemove={isShopAdmin && r.removable}
                    open={removing === r.id}
                    onToggle={() => setRemoving(removing === r.id ? null : r.id)}
                  />
                ))}
              </ul>
            </section>
          ))}
          <Pagination
            page={data.meta.page}
            pageCount={data.meta.pageCount}
            total={data.meta.total}
            pageSize={pageSize}
            onPage={(page) => setFilters((f) => ({ ...f, page }))}
            onPageSize={setPageSize}
          />
        </>
      )}
    </div>
  );
}

function Row({ row: r, link, canRemove, open, onToggle }: { row: StockHistoryRow; link: string | null; canRemove: boolean; open: boolean; onToggle: () => void }) {
  const gone = r.removed && r.removed.quantity >= r.quantity;
  const strike = gone ? 'text-slate-400 line-through' : '';
  const who = r.kind === 'in' || r.kind === 'other' ? r.customer && `${r.customer} malı` : r.customer;
  const details = [who, r.quoteNo, r.supplier, r.note, r.by].filter(Boolean).join(' · ');
  const body = (
    <>
      <span aria-hidden="true">{ICON[r.kind]}</span>
      <span className="min-w-0 flex-1">
        <span className={`block font-medium break-words ${strike}`}>{r.name}</span>
        <span className={`block tabular-nums ${strike}`}>
          {historyAmount(r)} <span className="text-slate-500">{r.label.toLocaleLowerCase('tr-TR')}</span>
        </span>
        {details && <span className="block break-words text-xs text-slate-500">{details}</span>}
        {r.removed && (
          <span className="block text-xs text-red-700 dark:text-red-300">
            {gone ? 'Giriş silindi' : `${formatNumber(r.removed.quantity)} ${r.widthMm ? 'tabaka' : r.unit ?? 'adet'} silindi`} · {formatDateTime(r.removed.at)}
            {r.removed.by && ` · ${r.removed.by}`}
          </span>
        )}
      </span>
    </>
  );
  return (
    <li className="text-sm">
      <div className="flex items-start gap-2 px-3 py-2">
        {link ? (
          <Link to={link} className="flex min-w-0 flex-1 gap-2 rounded hover:bg-slate-50 dark:hover:bg-slate-800/50">
            {body}
            <span aria-hidden="true" className="self-center text-slate-400">
              ›
            </span>
          </Link>
        ) : (
          <div className="flex min-w-0 flex-1 gap-2">{body}</div>
        )}
        {canRemove && (
          <button type="button" className="btn-ghost btn-sm shrink-0" aria-expanded={open} onClick={onToggle}>
            {open ? 'Kapat' : 'Girişi sil'}
          </button>
        )}
      </div>
      {open && canRemove && <RemoveEntryPanel id={r.id} onDone={onToggle} />}
    </li>
  );
}

/** Önce neyin silineceğini gösterir; onaylanınca kullanılmamış mal stoktan çıkar. */
function RemoveEntryPanel({ id, onDone }: { id: string; onDone: () => void }) {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ['stock-entry-removal', id], queryFn: () => fetchEntryRemoval(id), staleTime: 0, gcTime: 0 });
  const mut = useMutation({
    mutationFn: (expected: number) => removeStockEntry(id, expected),
    onSuccess: onDone,
    // Alım, borç, stok ve raporlar değişir.
    onSettled: () => void qc.invalidateQueries(),
  });
  const err = error ?? mut.error;
  const unit = data ? UNIT[data.unit] : '';
  return (
    <div className="mx-3 mb-3 space-y-2 rounded-xl border border-red-200 bg-red-50/50 p-3 dark:border-red-900 dark:bg-red-950/20">
      {isLoading && <p className="text-slate-500">Stok kontrol ediliyor…</p>}
      {err && (
        <p role="alert" className="text-red-600">
          {apiErrorMessage(err)}
        </p>
      )}
      {data && (
        <>
          <p className="font-medium">
            {data.returnable <= 0
              ? 'Bu girişin malı kullanılmış; silinecek bir şey kalmamış.'
              : data.returnable >= data.quantity
                ? `${data.name}: ${formatNumber(data.returnable)} ${unit} stoktan çıkacak.`
                : `${data.name}: ${formatNumber(data.quantity)} ${unit} içinden kullanılmamış ${formatNumber(data.returnable)} ${unit} stoktan çıkacak.`}
          </p>
          {data.used.length > 0 && (
            <ul className="ml-4 list-disc text-xs text-slate-600 dark:text-slate-300">
              {data.used.slice(0, 10).map((u) => (
                <li key={u}>{u}</li>
              ))}
              {data.used.length > 10 && <li>ve {data.used.length - 10} tane daha</li>}
            </ul>
          )}
          {data.returnable > 0 && (
            <p className="text-xs text-slate-500">
              {data.purchase && 'Bu mal alımla girdi: alım kaydı ve tedarikçiye borcunuz da düzelir. '}
              Kesilen ve satılana dokunulmaz. Giriş burada üstü çizili kalır.
            </p>
          )}
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {data && data.returnable > 0 && (
          <button type="button" className="btn-danger btn-sm" disabled={mut.isPending} onClick={() => mut.mutate(data.returnable)}>
            {mut.isPending ? 'Siliniyor…' : `${formatNumber(data.returnable)} ${unit} sil`}
          </button>
        )}
        <button type="button" className="btn-secondary btn-sm" disabled={mut.isPending} onClick={onDone}>
          Vazgeç
        </button>
      </div>
    </div>
  );
}
