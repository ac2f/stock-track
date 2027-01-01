import { SortableList } from '../../components/motion/SortableList';
import { Chevron } from '../../components/motion/SlideIn';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { WaNotifyButton } from '../../components/WaNotifyButton';
import { QrScanButton } from '../../components/QrScanButton';
import { RecurringJobsPanel } from './RecurringJobsPanel';
import { useUrlField } from '../../hooks/useUrlState';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  bulkUpdateProcessingJobs,
  deleteProcessingJob,
  fetchProcessingHistory,
  fetchMachineLoad,
  fetchQueue,
  reorderQueue,
  setProcessingStatus,
  updateProcessingJob,
  type CompleteOptions,
} from '../../api/processing.api';
import { openPdf } from '../../api/documents.api';
import { fetchSales, fetchSalesSummary, type Sale } from '../../api/sales.api';
import { isPartialSheet, plateRemainingLabel } from '../../lib/plateLabel';
import {
  useListGrouping,
  useListDensity,
  GroupToggle,
  DensityToggle,
} from '../../context/DensityContext';
import { GroupSection } from '../../components/GroupSection';
import { BulkBar, SelectBox } from '../../components/ui/BulkBar';
import { CustomerPicker } from '../../components/CustomerPicker';
import { Pagination } from '../../components/Pagination';
import { Can } from '../../components/Can';
import { useAuth } from '../../context/AuthContext';
import { confirmDialog } from '../../components/ConfirmDialog';
import { PageHeader } from '../../components/ui/PageHeader';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingBlock, Spinner } from '../../components/ui/Loading';
import { Filters } from '../../components/ui/Filters';
import { SearchInput } from '../../components/ui/SearchInput';
import { DateRangeFilter } from '../../components/ui/DateRangeFilter';
import { formatDate, formatMoney, isoDay, relativeDay, todayIso, daysAgoIso } from '../../lib/format';
import { usePageSize } from '../../hooks/usePageSize';
import { useMaterialCategories } from '../../hooks/useReferenceData';
import { useDebounced } from '../../hooks/useDebounced';
import { saleItemMeasureText } from '../../lib/saleItemMeasure';
import { jobMeasureText } from '../../lib/jobMeasure';
import { bulkReport, runBulk } from '../../lib/bulk';
import { useSelection } from '../../lib/selection';
import {
  QUEUE_GROUP_OPTIONS,
  groupQueue,
  groupTotal,
  sortNodesByDay,
  type QueueGroupBy,
  type QueueGroupNode,
  type QueueSubGroup,
} from '../../lib/queueGroups';
import { keepWhileSearching } from '../../lib/placeholder';
import { apiErrorMessage, toast } from '../../lib/toast';
import { matchesPromised, promisedCounts, type PromisedFilter } from '../../lib/promised';
import { PromisedDay } from './PromisedDay';
import { JobEstimate } from './JobEstimate';
import { loadText, type JobLoad } from '../../lib/machineLoad';
import { FieldButton } from '../field/FieldButton';
import type { ProcessingJob, ProcessingStatus } from '../../types';
import { NumberInput } from '../../components/ui/NumberInput';
import { currencySymbol } from '../../lib/money';

/** Geçmiş işini "Müşteri · Kategori" ile gruplar (kuyruk kendi gruplamasını kullanır). */
/** İşin adı: malzemesi (işleme) ya da hizmetin adı (malzemesiz hizmet işi). */
function jobName(job: ProcessingJob, fallback = '—'): string {
  return job.displayName ?? job.plate?.name ?? job.title ?? fallback;
}

function jobGroupKey(job: ProcessingJob): string {
  const customer = job.customer?.name ?? 'Müşterisiz';
  // (malzemesiz hizmet işleri kendi grubunda)
  const category = job.plate?.template?.category?.name ?? (job.plateId ? 'Diğer' : 'Hizmet');
  return `${customer} · ${category}`;
}

function groupJobs(jobs: ProcessingJob[]): [string, ProcessingJob[]][] {
  const map = new Map<string, ProcessingJob[]>();
  for (const j of jobs) {
    const k = jobGroupKey(j);
    const arr = map.get(k);
    if (arr) arr.push(j);
    else map.set(k, [j]);
  }
  return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0], 'tr'));
}

const QUEUE_GROUP_KEY = 'st_queue_group';
const QUEUE_SORT_KEY = 'st_queue_sort';

/** Kayıtlı gruplama; yoksa eski "gruplu" tercihi müşteri › ürün türü olur, yoksa makine. */
function loadGroupBy(): QueueGroupBy {
  try {
    const v = localStorage.getItem(QUEUE_GROUP_KEY);
    if (QUEUE_GROUP_OPTIONS.some((o) => o.value === v)) return v as QueueGroupBy;
    if (localStorage.getItem('st_grouped') === '1') return 'customer-category';
  } catch {
    /* depolama kapalı */
  }
  return 'machine';
}

/** Tabakanın kalan ebadı: kesilmişse (parça) sarı rozetle vurgulanır. */
function RemainingTag({ plate }: { plate: ProcessingJob['plate'] }) {
  const label = plate && plateRemainingLabel(plate);
  if (!plate || !label) return null;
  return isPartialSheet(plate) ? (
    <span className="badge mt-1 bg-amber-100 font-bold text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">
      ✂ {label}
    </span>
  ) : (
    <span className="mt-0.5 block text-xs text-slate-500">{label}</span>
  );
}

/** Kart içi etiketli alan (küçük form alanları için). */
function MiniField({
  label,
  hint,
  children,
  className = '',
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-slate-500">{hint}</span>}
    </label>
  );
}

/**
 * #2 Malzeme satışları — üretim kuyruğu ekranında işleme işlerinin yanında
 * malzeme satışları da görünür. Son 30 gün; her satış için fiş (yazdır) düğmesi.
 */
function RecentSales() {
  const today = todayIso();
  const monthAgo = daysAgoIso(30);
  const { data, isLoading } = useQuery({
    queryKey: ['sales', monthAgo, today],
    queryFn: () => fetchSales({ from: monthAgo, to: today, page: 1, limit: 100 }),
  });
  const sales: Sale[] = data?.items ?? [];
  // #D Son 30 günün adet/ciro/payı sunucuda toplanır (listedeki en çok 100
  // satışla sınırlı kalmaz). İşletme payı = satış − sahip payı (kendi malında
  // tüm satış, konsinyede komisyon).
  const { data: summary } = useQuery({
    queryKey: ['sales', 'summary', monthAgo, today],
    queryFn: () => fetchSalesSummary({ from: monthAgo, to: today }),
  });
  const totalCount = summary?.count ?? sales.length;
  const totalProfit =
    summary?.businessMargin ?? sales.reduce((s, x) => s + Number(x.businessMargin || 0), 0);
  const totalSales = summary?.saleTotal ?? sales.reduce((s, x) => s + Number(x.saleTotal || 0), 0);
  // Katla/aç tercihi localStorage'da kalıcıdır → sayfa yenilense de korunur.
  // Katlıyken yalnızca adet, ciro ve işletme payı özeti görünür (kartlar gizlenir).
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem('st_sales_collapsed') === '1',
  );
  const toggle = () =>
    setCollapsed((v) => {
      const n = !v;
      localStorage.setItem('st_sales_collapsed', n ? '1' : '0');
      return n;
    });
  return (
    <section className="space-y-2" aria-label="Malzeme satışları">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={toggle}
          aria-expanded={!collapsed}
          className="flex min-h-[36px] items-center gap-1.5 text-base font-semibold text-slate-700 hover:text-slate-900"
          title={collapsed ? 'Satışları göster' : 'Satışları katla'}
        >
          <Chevron side open={!collapsed} className="text-xs text-slate-400" />
          🧾 Malzeme satışları
          <span className="text-xs font-normal text-slate-500">(son 30 gün)</span>
        </button>
        {totalCount > 0 && (
          <span className="text-xs text-slate-500">
            {totalCount} satış · Ciro:{' '}
            <span className="font-semibold text-slate-800">{formatMoney(totalSales)}</span> · İşletme payı:{' '}
            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
              {formatMoney(totalProfit)}
            </span>
          </span>
        )}
      </div>
      {!collapsed && isLoading && <LoadingBlock rows={2} label="Satışlar yükleniyor…" />}
      {!collapsed && totalCount > sales.length && sales.length > 0 && (
        <p className="text-xs text-slate-500">
          Son {sales.length} satış listeleniyor; toplamlar son 30 günün tamamını kapsar.
        </p>
      )}
      {!collapsed &&
        sales.map((s) => (
        <div key={s.id} className="card space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate font-semibold">{s.buyerCustomer?.name ?? '—'}</p>
              <p className="text-xs text-slate-500">
                {formatDate(s.saleDate)} · {relativeDay(s.saleDate)}
              </p>
              {s.shopTransfer && (
                <Link
                  to={`/shop-transfers?q=${encodeURIComponent(s.shopTransfer.transferNo)}`}
                  className="badge mt-1 bg-sky-100 text-sky-800 hover:bg-sky-200 dark:bg-sky-900/50 dark:text-sky-200"
                  title="İşletmeler arası satış belgesi"
                >
                  🔁 {s.shopTransfer.toShopName} işletmesine · {s.shopTransfer.transferNo}
                </Link>
              )}
            </div>
            <div className="flex shrink-0 items-start gap-2">
              <div className="text-right">
                {s.inTotal ? (
                  <span className="block text-xs font-medium text-slate-500">Teklif toplamında</span>
                ) : (
                  <>
                    <span className="block font-bold">
                      {formatMoney(s.saleTotal, s.currency)}
                    </span>
                    <span className="block text-xs text-emerald-700 dark:text-emerald-400">
                      payınız {formatMoney(s.businessMargin || 0, s.currency)}
                    </span>
                  </>
                )}
              </div>
              <button
                className="btn-secondary btn-sm"
                title="Satış özetini yazdır"
                onClick={() => openPdf(`/sales/${s.id}/print`)}
              >
                Fiş
              </button>
            </div>
          </div>
          <ul className="space-y-0.5 border-t border-slate-100 pt-2 text-xs text-slate-600">
            {s.items.map((it, idx) => (
              <li key={idx} className="flex justify-between gap-3">
                <span className="min-w-0">
                  {it.displayName ?? it.plate?.name ?? it.itemName ?? '—'} · {saleItemMeasureText(it)}
                  {!s.inTotal && ` × ${formatMoney(it.unitPrice, s.currency, 4)}`}
                  {it.origin && (
                    <span
                      className="ml-1 whitespace-nowrap text-sky-700 dark:text-sky-300"
                      title={`${it.origin.transferNo} belgesiyle alındı`}
                    >
                      · 🏬 {it.origin.fromShopName} dükkânından alınan
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-right font-medium">
                  {!s.inTotal && formatMoney(it.lineTotal, s.currency)}
                </span>
              </li>
            ))}
          </ul>
        </div>
        ))}
      {!collapsed && !isLoading && !sales.length && (
        <EmptyState compact icon="🧾" title="Son 30 günde malzeme satışı yok." />
      )}
    </section>
  );
}

const STATUS_LABELS: Record<string, string> = {
  pending: 'Bekliyor',
  in_progress: 'İşleniyor',
  completed: 'Tamamlandı',
  cancelled: 'İptal',
};

/** Durum rozeti renkleri (kuyruk ve geçmiş kartlarında aynı). */
const STATUS_BADGE: Record<string, string> = {
  pending: 'bg-amber-100 text-amber-800',
  in_progress: 'bg-blue-100 text-blue-800',
  completed: 'bg-emerald-100 text-emerald-800',
  cancelled: 'bg-red-100 text-red-800',
};

function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`badge ${STATUS_BADGE[status] ?? 'bg-slate-200 text-slate-700'}`}>
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

/** #8a Geçmiş üretim işleri — tarih aralığı + durum ile sorgulanır. */
function ProcessingHistory() {
  const today = todayIso();
  const monthAgo = daysAgoIso(30);
  // Süzgeçler ve sayfa adres çubuğunda (h. önekiyle; müşteri seçici adla açılabildiğinden müşteri yazılmaz).
  const [from, setFrom] = useUrlField<string>('h.from', monthAgo);
  const [to, setTo] = useUrlField<string>('h.to', today);
  const [status, setStatus] = useUrlField<'' | ProcessingStatus>('h.status', 'completed');
  // Geçmişte ürün bulmayı kolaylaştıran süzgeçler: tür (kategori), sahip
  // (müşteri) ve serbest arama. filterKey → CustomerPicker'ı sıfırlamak için.
  const [categoryId, setCategoryId] = useUrlField<string>('h.cat', '');
  const [customerId, setCustomerId] = useState('');
  const [search, setSearch] = useUrlField<string>('h.search', '');
  const [filterKey, setFilterKey] = useState(0);
  // Sayfalama: sayfa başına kayıt kalıcı; filtre değişince sayfa 1'e döner (açılışta değil: adresteki sayfa kalır).
  const [page, setPage] = useUrlField<number>('h.page', 1);
  const [pageSize, setPageSize] = usePageSize('queue-history', 20);
  const opened = useRef(false);
  useEffect(() => {
    if (!opened.current) {
      opened.current = true;
      return;
    }
    setPage(1);
  }, [from, to, status, categoryId, customerId, search, pageSize, setPage]);
  const changePageSize = (n: number) => {
    setPageSize(n);
    setPage(1);
  };
  // Toplu düzenleme için seçilen işler. Süzgeç değişince seçim sıfırlanır
  // (görünmeyen bir işe yanlışlıkla toplu işlem uygulanmasın); sayfa
  // değişince korunur (birkaç sayfadan seçilebilsin).
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    setSelected(new Set());
  }, [from, to, status, categoryId, customerId, search]);
  const toggleJob = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const setMany = (ids: string[], on: boolean) =>
    setSelected((s) => {
      const n = new Set(s);
      for (const id of ids) {
        if (on) n.add(id);
        else n.delete(id);
      }
      return n;
    });

  // Varsayılandan (son 30 gün · tamamlananlar) farklı olan süzgeçler sayılır;
  // "Filtreleri temizle" hepsini varsayılana döndürür.
  const activeCount =
    (from !== monthAgo || to !== today ? 1 : 0) +
    (status !== 'completed' ? 1 : 0) +
    (categoryId ? 1 : 0) +
    (customerId ? 1 : 0);
  const clearFilters = () => {
    setFrom(monthAgo);
    setTo(today);
    setStatus('completed');
    setCategoryId('');
    setCustomerId('');
    setSearch('');
    setFilterKey((k) => k + 1);
  };

  const { data: categories } = useMaterialCategories();
  const { grouped, toggle: toggleGroup } = useListGrouping();
  // Arama yazma bitince (~300 ms) uygulanır; yeni sonuç gelene kadar önceki
  // liste kalır (iskelete dönüp titremez).
  const searchTerm = useDebounced(search.trim());
  const { data, isLoading } = useQuery({
    queryKey: [
      'processing-history',
      from,
      to,
      status,
      categoryId,
      customerId,
      searchTerm,
      page,
      pageSize,
    ],
    queryFn: () =>
      fetchProcessingHistory({
        from,
        to,
        status: status || undefined,
        categoryId: categoryId || undefined,
        customerId: customerId || undefined,
        search: searchTerm || undefined,
        page,
        limit: pageSize,
      }),
    placeholderData: keepPreviousData,
  });

  return (
    <section className="space-y-2" aria-label="Geçmiş işler">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-700">📜 Geçmiş işler</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Can module="processing" level="write">
            {!!data?.items.length && (
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => {
                  const ids = data.items.map((j) => j.id);
                  setMany(ids, !ids.every((id) => selected.has(id)));
                }}
              >
                {data.items.every((j) => selected.has(j.id))
                  ? 'Seçimi kaldır'
                  : `Görünenlerin tümünü seç (${data.items.length})`}
              </button>
            )}
          </Can>
          <GroupToggle grouped={grouped} onToggle={toggleGroup} />
        </div>
      </div>
      <Filters
        className="!mb-2"
        search={
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Ara (plaka adı / müşteri)…"
            aria-label="Geçmiş işlerde ara"
          />
        }
        activeCount={activeCount}
        onClear={clearFilters}
      >
        <DateRangeFilter
          value={{ from: from || undefined, to: to || undefined }}
          onChange={(r) => {
            setFrom(r.from ?? '');
            setTo(r.to ?? '');
          }}
          hint="Tüm tarihler"
        />
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <label className="block min-w-0">
            <span className="label">Durum</span>
            <select
              className="input"
              value={status}
              onChange={(e) => setStatus(e.target.value as '' | ProcessingStatus)}
            >
              <option value="">Tümü</option>
              <option value="completed">Tamamlandı</option>
              <option value="cancelled">İptal</option>
              <option value="pending">Bekliyor</option>
              <option value="in_progress">İşleniyor</option>
            </select>
          </label>
          <label className="block min-w-0">
            <span className="label">Malzeme türü</span>
            <select
              className="input"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <option value="">Tüm malzeme türleri</option>
              {categories?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <div className="min-w-0">
            <span className="label">Sahip (müşteri)</span>
            <CustomerPicker
              key={filterKey}
              placeholder="Sahibe göre süz (müşteri ara)…"
              onChange={(id) => setCustomerId(id)}
            />
          </div>
        </div>
      </Filters>
      {isLoading ? (
        <LoadingBlock rows={2} label="Geçmiş işler yükleniyor…" />
      ) : grouped ? (
        groupJobs(data?.items ?? []).map(([key, jobs]) => {
          const allOn = jobs.every((j) => selected.has(j.id));
          return (
            <GroupSection
              key={key}
              title={key}
              count={jobs.length}
              countLabel="iş"
              actions={
                <Can module="processing" level="write">
                  <button
                    type="button"
                    className="text-xs font-medium text-blue-700 underline dark:text-blue-300 relative before:absolute before:-inset-2 before:content-['']"
                    onClick={() =>
                      setMany(
                        jobs.map((j) => j.id),
                        !allOn,
                      )
                    }
                  >
                    {allOn ? 'Grup seçimini kaldır' : 'Grubu seç'}
                  </button>
                </Can>
              }
            >
              {jobs.map((job) => (
                <HistoryJobCard
                  key={job.id}
                  job={job}
                  selected={selected.has(job.id)}
                  onToggle={() => toggleJob(job.id)}
                />
              ))}
            </GroupSection>
          );
        })
      ) : (
        data?.items.map((job) => (
          <HistoryJobCard
            key={job.id}
            job={job}
            selected={selected.has(job.id)}
            onToggle={() => toggleJob(job.id)}
          />
        ))
      )}
      {!isLoading && !data?.items.length && (
        <EmptyState
          compact
          icon="📜"
          title="Bu aralıkta iş yok."
          hint="Tarih aralığını genişletin ya da durum filtresini “Tümü” yapın."
          action={
            activeCount > 0 || search ? (
              <button className="btn-secondary btn-sm" onClick={clearFilters}>
                Filtreleri temizle
              </button>
            ) : undefined
          }
        />
      )}
      {data?.meta && (
        <Pagination
          page={data.meta.page}
          pageCount={data.meta.pageCount}
          total={data.meta.total}
          pageSize={pageSize}
          onPage={setPage}
          onPageSize={changePageSize}
        />
      )}
      {selected.size > 0 && (
        <BulkEditBar ids={[...selected]} onClear={() => setSelected(new Set())} />
      )}
    </section>
  );
}

/**
 * Seçilen geçmiş işlere toplu tarih/not uygulayan alt çubuk. Boş bırakılan
 * alan dokunulmaz; "aynı gün" tamamlanmayı işlenme gününe eşitler.
 */
function BulkDatesNote({ ids, onDone }: { ids: string[]; onDone: () => void }) {
  const qc = useQueryClient();
  const [processedAt, setProcessedAt] = useState('');
  const [completedAt, setCompletedAt] = useState('');
  const [sameDay, setSameDay] = useState(false);
  const [note, setNote] = useState('');
  const [noteOn, setNoteOn] = useState(false);
  const todayStr = todayIso();

  const nothing = !processedAt && !completedAt && !sameDay && !noteOn;
  const mut = useMutation({
    mutationFn: () =>
      bulkUpdateProcessingJobs({
        ids,
        processedAt: processedAt || undefined,
        completedAt: sameDay ? undefined : completedAt || undefined,
        sameDay: sameDay || undefined,
        note: noteOn ? note : undefined,
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['processing-history'] });
      qc.invalidateQueries({ queryKey: ['queue'] });
      qc.invalidateQueries({ queryKey: ['customers'] });
      qc.invalidateQueries({ queryKey: ['sales'] });
      if (res.failed.length) {
        toast.warning(
          `${res.updated} iş güncellendi, ${res.failed.length} iş güncellenemedi`,
          res.failed[0]?.reason,
        );
      } else {
        toast.success(`${res.updated} işin tarihi/notu güncellendi`);
        onDone();
      }
    },
    onError: (e) => toast.error('Toplu düzenleme yapılamadı', apiErrorMessage(e)),
  });

  const quick = (label: string, set: () => void) => (
    <button type="button" className="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300" onClick={set}>
      {label}
    </button>
  );

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-[11rem_11rem_auto_minmax(0,1fr)_auto] lg:items-end">
        <MiniField label="İşlenme tarihi">
          <input
            className="input"
            type="date"
            max={todayStr}
            value={processedAt}
            onChange={(e) => setProcessedAt(e.target.value)}
          />
        </MiniField>
        <MiniField label="Tamamlanma tarihi">
          <input
            className="input"
            type="date"
            max={todayStr}
            disabled={sameDay}
            value={sameDay ? '' : completedAt}
            onChange={(e) => setCompletedAt(e.target.value)}
          />
        </MiniField>
        <label className="flex min-h-[44px] items-center gap-2 text-sm">
          <input type="checkbox" checked={sameDay} onChange={(e) => setSameDay(e.target.checked)} />
          Aynı gün tamamlandı
        </label>
        <MiniField label="Not (boş bırakırsanız not silinir)">
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              aria-label="Notu değiştir"
              checked={noteOn}
              onChange={(e) => setNoteOn(e.target.checked)}
            />
            <input
              className="input"
              placeholder="Notu değiştir…"
              disabled={!noteOn}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </MiniField>
        <button
          type="button"
          className="btn-primary"
          disabled={nothing || mut.isPending}
          onClick={() => mut.mutate()}
        >
          {mut.isPending && <Spinner />}
          Seçilenlere uygula
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
        Hızlı:
        {quick('İşlenme = bugün', () => setProcessedAt(todayStr))}
        {quick('İşlenme = dün', () => setProcessedAt(daysAgoIso(1)))}
        {quick('Tamamlanma = işlenme günü', () => setSameDay(true))}
      </div>
    </div>
  );
}

/** Geçmiş işlerin toplu düzenleme çubuğu. */
function BulkEditBar({ ids, onClear }: { ids: string[]; onClear: () => void }) {
  return (
    <BulkBar
      title={`✎ ${ids.length} iş seçili — toplu düzenle`}
      onClear={onClear}
      label="Toplu düzenleme"
    >
      <BulkDatesNote ids={ids} onDone={onClear} />
    </BulkBar>
  );
}

/**
 * Geçmiş iş kartı — tamamlandıktan sonra da düzenlenebilir: işlenme ve
 * TAMAMLANMA tarihi ile not. (Tutar/stok değişmez.)
 */
function HistoryJobCard({
  job,
  selected = false,
  onToggle,
}: {
  job: ProcessingJob;
  selected?: boolean;
  /** Verilirse karta toplu seçim kutusu eklenir. */
  onToggle?: () => void;
}) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [processedAt, setProcessedAt] = useState(isoDay(job.processedAt) ?? '');
  const [completedAt, setCompletedAt] = useState(isoDay(job.completedAt) ?? '');
  const [note, setNote] = useState(job.note ?? '');
  const [opened, setOpened] = useState({ processedAt, completedAt, note });
  // Kart listede dururken kayıt değişmiş olabilir: form her açılışta güncel değerlerle başlar.
  const startEdit = () => {
    const now = { processedAt: isoDay(job.processedAt) ?? '', completedAt: isoDay(job.completedAt) ?? '', note: job.note ?? '' };
    setOpened(now);
    setProcessedAt(now.processedAt);
    setCompletedAt(now.completedAt);
    setNote(now.note);
    setEditing(true);
  };

  const mut = useMutation({
    mutationFn: () =>
      updateProcessingJob(job.id, {
        // Yalnız değişen: form açıkken başkasının yazdığı tarih ve not geri alınmasın.
        processedAt: processedAt && processedAt !== opened.processedAt ? processedAt : undefined,
        completedAt: completedAt && completedAt !== opened.completedAt ? completedAt : undefined,
        note: note !== opened.note ? note : undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['processing-history'] });
      // Tarih/not değişimi ekstreye yansır → cari listesi tazelensin.
      qc.invalidateQueries({ queryKey: ['customers'] });
      setEditing(false);
    },
  });

  const del = useMutation({
    mutationFn: () => deleteProcessingJob(job.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['processing-history'] });
      qc.invalidateQueries({ queryKey: ['queue'] });
      // Silme stoğu iade eder + borcu ekstreden düşer.
      qc.invalidateQueries({ queryKey: ['customers'] });
      qc.invalidateQueries({ queryKey: ['plates'] });
    },
  });

  async function handleDelete() {
    const ok = await confirmDialog({
      title: 'İş silinsin mi?',
      message:
        `${jobName(job, 'Bu iş')} silinecek. Tüketilen stok iade edilir ve borç cari ekstreden düşülür. Varsa bekleyen randevusu iptal edilir, dosyaları ve provaları da silinir.`,
      confirmText: 'Sil',
      danger: true,
    });
    if (ok) del.mutate();
  }

  return (
    <div className={`card space-y-2 ${selected ? 'ring-2 ring-blue-400' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        {onToggle && (
          <Can module="processing" level="write">
            <label
              className="-m-2 flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center"
              title="Toplu düzenleme için seç"
            >
              <input
                type="checkbox"
                className="h-5 w-5"
                checked={selected}
                onChange={onToggle}
                aria-label={`${jobName(job, 'İş')} seç`}
              />
            </label>
          </Can>
        )}
        <div className="min-w-0 flex-1">
          <p className="break-words font-semibold">{jobName(job)}</p>
          <p className="truncate text-sm text-slate-600">
            {job.customer?.name ?? 'Müşterisiz'} · {jobMeasure(job)}
          </p>
          <p className="text-xs text-slate-500">
            İşlenme: {formatDate(job.processedAt)}
            {job.completedAt && ` · Tamamlanma: ${formatDate(job.completedAt)}`}
          </p>
          {job.note && !editing && (
            <p className="mt-0.5 line-clamp-2 text-xs italic text-slate-500">“{job.note}”</p>
          )}
          <RemainingTag plate={job.plate} />
          <div className="mt-1">
            <FieldButton kind="jobs" id={job.id} title={`${jobName(job)} — saha`} />
          </div>
        </div>
        <div className="shrink-0 text-right">
          <StatusBadge status={job.status} />
          {job.priceEditedAt && (
            <span className="badge bg-amber-100 text-amber-800" title="Bağlı teklifin fiyatı onaydan sonra düzeltildi">
              💲 fiyat düzeltildi
            </span>
          )}
          <p className="mt-1 text-lg font-bold">{jobAmount(job)}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          className={editing ? 'btn-ghost btn-sm' : 'btn-secondary btn-sm'}
          aria-expanded={editing}
          onClick={() => (editing ? setEditing(false) : startEdit())}
        >
          {editing ? 'Kapat' : 'Düzenle'}
        </button>
        <button
          className="btn-danger-soft btn-sm"
          disabled={del.isPending}
          onClick={handleDelete}
        >
          Sil
        </button>
      </div>
      {del.isError && (
        <p className="text-xs text-red-600">Silinemedi. Tekrar deneyin.</p>
      )}

      {editing && (
        <div className="grid grid-cols-1 gap-2 border-t border-slate-200 pt-3 sm:grid-cols-2 lg:grid-cols-[12rem_12rem_minmax(0,1fr)_auto] lg:items-end">
          <MiniField label="İşlenme tarihi">
            <input
              className="input"
              type="date"
              value={processedAt}
              onChange={(e) => setProcessedAt(e.target.value)}
            />
          </MiniField>
          <MiniField label="Tamamlanma tarihi">
            <input
              className="input"
              type="date"
              value={completedAt}
              onChange={(e) => setCompletedAt(e.target.value)}
            />
          </MiniField>
          <MiniField label="Not" className="sm:col-span-2 lg:col-span-1">
            <input
              className="input"
              placeholder="Not"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </MiniField>
          <div className="flex gap-2 sm:col-span-2 lg:col-span-1">
            <button
              className="btn-secondary flex-1 lg:flex-none"
              onClick={() => setEditing(false)}
            >
              Vazgeç
            </button>
            <button
              className="btn-primary flex-1 lg:flex-none"
              disabled={mut.isPending}
              onClick={() => mut.mutate()}
            >
              {mut.isPending && <Spinner />}
              Kaydet
            </button>
          </div>
          {mut.isError && (
            <p className="text-xs text-red-600 sm:col-span-2 lg:col-span-4">Kaydedilemedi.</p>
          )}
        </div>
      )}
    </div>
  );
}

/** İşin tutarı; toplam fiyatlı teklifin işinde ayrı tutar yoktur. */
const jobAmount = (job: ProcessingJob) =>
  job.inTotal ? <span className="text-xs font-medium text-slate-500">Teklif toplamında</span> : formatMoney(job.totalCost, job.currency);

/** İşin ölçüsü; asgariyle ücretlenen işte ücret ölçüsü de yazılır. */
const jobMeasure = (job: ProcessingJob) => jobMeasureText(job, { billed: true });

/**
 * Üretim Kuyruğu — bekleyen/işlenen işler makineye göre gruplu. Çalışan işi
 * "Başlat" / "Tamamla" / "İptal" ile ilerletir; tamamlamada stok düşer ve
 * (ertelenmişse) cariye borç yazılır.
 */
export function ProcessingQueuePage() {
  const qc = useQueryClient();
  const { can } = useAuth();
  const canBulk = can('processing', 'write');
  const canReorder = canBulk;
  const reorder = useMutation({
    mutationFn: (ids: string[]) => reorderQueue(ids),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['queue'] }),
    onError: (e) => {
      toast.error(apiErrorMessage(e, 'Sıra kaydedilemedi.'));
      qc.invalidateQueries({ queryKey: ['queue'] });
    },
  });
  const { mini: miniView, toggle: toggleMini } = useListDensity();
  // Gruplama: makine / müşteri / ürün türü / malzeme / müşteri › ürün türü.
  const [groupBy, setGroupByState] = useState<QueueGroupBy>(loadGroupBy);
  const setGroupBy = (v: QueueGroupBy) => {
    setGroupByState(v);
    try {
      localStorage.setItem(QUEUE_GROUP_KEY, v);
    } catch {
      /* depolama kapalı: yalnız bu oturumda geçerli */
    }
  };
  // Güne göre sıralama yalnız ekrandadır: elle dizilen sıra sunucuda durur, kapatınca geri gelir.
  const [sortByDay, setSortByDayState] = useState(() => {
    try {
      return localStorage.getItem(QUEUE_SORT_KEY) === 'day';
    } catch {
      return false;
    }
  });
  const setSortByDay = (on: boolean) => {
    setSortByDayState(on);
    try {
      if (on) localStorage.setItem(QUEUE_SORT_KEY, 'day');
      else localStorage.removeItem(QUEUE_SORT_KEY);
    } catch {
      /* depolama kapalı: yalnız bu oturumda geçerli */
    }
  };
  // Toplu seçim: yalnız ekranda görünen işler seçili sayılır.
  const sel = useSelection<ProcessingJob>();
  // #4 Kuyruk filtreleri: malzeme türü (kategori), sahip (müşteri), arama.
  const [categoryId, setCategoryId] = useUrlField<string>('cat', '');
  const [filterCustomerId, setFilterCustomerId] = useState('');
  const [search, setSearch] = useUrlField<string>('search', '');
  const [filterKey, setFilterKey] = useState(0); // CustomerPicker'ı sıfırlamak için
  const { data: categories } = useMaterialCategories();
  // Arama yazma bitince (~300 ms) uygulanır; önceki liste yeni sonuca kadar kalır.
  const searchTerm = useDebounced(search.trim());
  const queueKey = ['queue', categoryId, filterCustomerId, searchTerm];
  const { data, isLoading, isPlaceholderData } = useQuery({
    queryKey: queueKey,
    queryFn: () =>
      fetchQueue({
        categoryId: categoryId || undefined,
        customerId: filterCustomerId || undefined,
        search: searchTerm || undefined,
      }),
    // Yalnız arama yazılırken önceki liste kalır; tür/sahip süzgeci değişince
    // eski süzgecin işleri gösterilmez ("Tümünü tamamla" onlara uygulanmasın).
    placeholderData: keepWhileSearching(queueKey),
  });

  const mut = useMutation({
    mutationFn: ({
      id,
      status,
      opts,
    }: {
      id: string;
      status: ProcessingStatus;
      opts?: CompleteOptions;
    }) => setProcessingStatus(id, status, opts),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['queue'] });
      qc.invalidateQueries({ queryKey: ['customers'] });
      // İptalde tabaka kalan ebadı, tamamlamada stok değişir → stok listesi tazelensin.
      qc.invalidateQueries({ queryKey: ['plates'] });
      // Tamamlanan/iptal edilen iş geçmiş listesine düşsün (#3).
      qc.invalidateQueries({ queryKey: ['processing-history'] });
    },
  });

  // #1 "Tümünü Tamamla": kuyrukta görünen (filtrelenmiş) tüm işleri COMPLETED
  // yapar (stok düşer + faturalanır). Kalan parça/nihai fiyat sorulmaz. Farklı
  // plakaların işleri 4'er 4'er gönderilir; aynı plakanın işleri sırayla (stok
  // düşümü çakışmasın). Biri başarısız olsa da diğerleri tamamlanır ve sonuç
  // ne olursa olsun listeler tazelenir.
  const bulkComplete = useMutation({
    mutationFn: async (jobs: ProcessingJob[]) => {
      // (aynı plakanın işleri sırayla; malzemesiz hizmet işleri her biri kendi başına)
      const res = await runBulk(jobs, (j) => setProcessingStatus(j.id, 'completed', { silent: true }), {
        serialKey: (j) => j.plateId ?? `job:${j.id}`,
        label: (j) => jobName(j, 'İş'),
      });
      const rep = bulkReport('iş', { done: 'tamamlandı', notDone: 'tamamlanamadı' }, res);
      toast[rep.tone](rep.title, rep.detail);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['queue'] });
      qc.invalidateQueries({ queryKey: ['customers'] });
      qc.invalidateQueries({ queryKey: ['plates'] });
      qc.invalidateQueries({ queryKey: ['processing-history'] });
    },
  });

  // Yükleniyorken sayfa (başlık + filtreler) yerinde kalır; yalnız liste
  // iskelete döner → arama kutusu yazarken kaybolmaz.
  // Her render'da yeni [] üretmemek için (aşağıdaki useMemo bağımlılığı).
  // Söz verilen güne göre süzgeç: sayılar öteki süzgeçlerden sonra kalan bütün işlerden.
  const [dayFilter, setDayFilter] = useUrlField<PromisedFilter>('gun', '', ['', 'late', 'today']);
  const today = todayIso();
  const dayCounts = promisedCounts((data ?? []).flatMap((g) => g.jobs), today);
  const groups = useMemo(
    () => (data ?? []).map((g) => ({ ...g, jobs: g.jobs.filter((j) => matchesPromised(j, dayFilter, today)) })),
    [data, dayFilter, today],
  );
  // Makinenin önündeki iş bütün kuyruktan hesaplanır; süzgeç sayıyı değiştirmez.
  const { data: loads } = useQuery({ queryKey: ['queue', 'load'], queryFn: fetchMachineLoad });
  const loadOf = useMemo(() => new Map((loads ?? []).flatMap((m) => m.jobs.map((j) => [j.id, j] as const))), [loads]);
  const empty = groups.every((g) => g.jobs.length === 0);
  const allJobs = groups.flatMap((g) => g.jobs);
  const nodes = useMemo(() => {
    const list = groupQueue(groups, groupBy);
    return sortByDay ? sortNodesByDay(list) : list;
  }, [groups, groupBy, sortByDay]);
  const anyPromised = (data ?? []).some((g) => g.jobs.some((j) => j.promisedDate));
  // Süzgeç/yenileme ile listeden çıkan (ya da tamamlanan) iş seçili kalmasın:
  // gizli bir işe toplu işlem uygulanmasın.
  const visibleIds = allJobs.map((j) => j.id).join(',');
  const { retain } = sel;
  useEffect(() => {
    retain(visibleIds ? visibleIds.split(',') : []);
  }, [visibleIds, retain]);
  const selectedJobs = allJobs.filter((j) => sel.has(j.id));
  const filterCount = (categoryId ? 1 : 0) + (filterCustomerId ? 1 : 0);
  const filtered = filterCount > 0 || !!search || !!dayFilter;
  const clearFilters = () => {
    setCategoryId('');
    setFilterCustomerId('');
    setSearch('');
    setDayFilter('');
    setFilterKey((k) => k + 1);
  };

  const completeAll = async () => {
    const ok = await confirmDialog({
      title: 'Tümü tamamlansın mı?',
      message: `Kuyrukta görünen ${allJobs.length} işin tümü tamamlanacak (stok düşer, tutar cariye yazılır). Onaylıyor musunuz?`,
      confirmText: 'Tümünü tamamla',
      danger: false,
    });
    if (ok) bulkComplete.mutate(allJobs);
  };

  const renderCard = (job: ProcessingJob, handle?: ReactNode) => (
    <QueueJobCard
      key={job.id}
      handle={handle}
      job={job}
      load={loadOf.get(job.id)}
      pending={mut.isPending}
      mini={miniView}
      selected={canBulk ? sel.has(job.id) : undefined}
      onToggle={canBulk ? () => sel.toggle(job) : undefined}
      onAction={(status, opts) => mut.mutate({ id: job.id, status, opts })}
    />
  );
  // Mini modda işler sıkışık, çizgiyle ayrılmış bir liste olarak; detaylı modda
  // (varsayılan) her iş ayrı kart olarak gösterilir.
  // 11 Grubun içinde iş sırası sürükle-bırakla değişir (yazma yetkisi olana); sıra sunucuya kaydedilir.
  const renderJobs = (jobs: ProcessingJob[]) => (
    <SortableList
      items={jobs}
      getId={jobId}
      // Güne göre dizilmişken sürükleme kapalıdır: elle dizilen sıra değişmesin.
      disabled={!canReorder || sortByDay}
      onReorder={(ids) => reorder.mutate(ids)}
      className={
        miniView
          ? 'divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-700 dark:border-slate-700'
          : 'space-y-1.5'
      }
      render={(job, handle) => renderCard(job, handle)}
    />
  );

  const renderGroup = (node: QueueGroupNode) => {
    const total = groupTotal(node.jobs);
    const load = groupBy === 'machine' ? loads?.find((m) => m.machineId === node.key) : undefined;
    const ahead = load ? loadText(load, today) : '';
    return (
      <GroupSection
        key={node.key}
        title={node.title}
        count={node.jobs.length}
        countLabel={`iş${total ? ` · ${formatMoney(total.total, total.currency)}` : ''}`}
        actions={canBulk ? <GroupSelect jobs={node.jobs} sel={sel} /> : undefined}
      >
        {ahead && <p className="pl-1 text-xs font-medium text-slate-600 dark:text-slate-300">⏱ {ahead}</p>}
        {node.children
          ? node.children.map((child: QueueSubGroup) => (
              <div key={child.key} className="space-y-2">
                <div className="flex items-center gap-2 pl-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <span aria-hidden>↳</span>
                  <span>{child.title}</span>
                  <span className="font-normal text-slate-400">{child.jobs.length} iş</span>
                  {canBulk && (
                    <span className="ml-auto">
                      <GroupSelect jobs={child.jobs} sel={sel} />
                    </span>
                  )}
                </div>
                {renderJobs(child.jobs)}
              </div>
            ))
          : renderJobs(node.jobs)}
      </GroupSection>
    );
  };

  const pendingCount = allJobs.filter((j) => j.status === 'pending').length;
  const runningCount = allJobs.length - pendingCount;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Üretim Kuyruğu"
        icon="🛠️"
        subtitle={
          allJobs.length
            ? `${pendingCount} bekliyor · ${runningCount} işleniyor — tamamlanınca stok düşer ve cariye yansır.`
            : 'Bekleyen ve işlenen işler; tamamlanınca stok düşer ve cariye yansır.'
        }
        actions={
          <>
            {allJobs.length > 0 && (
              <button
                className="btn-success"
                disabled={bulkComplete.isPending || mut.isPending || isPlaceholderData}
                onClick={completeAll}
              >
                {bulkComplete.isPending && <Spinner />}
                {bulkComplete.isPending ? 'Tamamlanıyor…' : `✓ Tümünü Tamamla (${allJobs.length})`}
              </button>
            )}
            <QrScanButton />
            <DensityToggle mini={miniView} onToggle={toggleMini} />
            <label className="flex min-w-0 max-w-full items-center gap-1.5 text-sm">
              <span className="text-slate-500">Grupla:</span>
              <select
                className="input !w-auto min-w-0 !py-1.5"
                aria-label="Kuyruğu grupla"
                value={groupBy}
                onChange={(e) => setGroupBy(e.target.value as QueueGroupBy)}
              >
                {QUEUE_GROUP_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          </>
        }
      />

      {/* #4 Tür / sahip / arama filtreleri */}
      <Filters
        className="!mb-0"
        search={
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Ara (plaka adı / müşteri)…"
            aria-label="Kuyrukta ara"
          />
        }
        activeCount={filterCount}
        onClear={clearFilters}
      >
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="block min-w-0">
            <span className="label">Malzeme türü</span>
            <select
              className="input"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <option value="">Tüm malzeme türleri</option>
              {categories?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <div className="min-w-0">
            <span className="label">Sahip (müşteri)</span>
            <CustomerPicker
              key={filterKey}
              placeholder="Sahibe göre süz (müşteri ara)…"
              onChange={(id) => setFilterCustomerId(id)}
            />
          </div>
        </div>
      </Filters>

      {(anyPromised || dayFilter || sortByDay) && (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Söz verilen güne göre süz ve sırala">
          {(dayCounts.late > 0 || dayCounts.today > 0 || dayFilter) && (
            <>
              <DayChip label="Geciken" count={dayCounts.late} tone="red" on={dayFilter === 'late'} onClick={() => setDayFilter((v) => (v === 'late' ? '' : 'late'))} />
              <DayChip label="Bugün" count={dayCounts.today} tone="amber" on={dayFilter === 'today'} onClick={() => setDayFilter((v) => (v === 'today' ? '' : 'today'))} />
              {dayFilter && (
                <button type="button" className="btn-ghost btn-sm" onClick={() => setDayFilter('')}>
                  Tüm işler
                </button>
              )}
            </>
          )}
          <button
            type="button"
            className="btn-secondary btn-sm"
            title={sortByDay ? 'Güne göre dizili; elle sıralama kapalı' : 'En yakın gün üstte; elle dizdiğiniz sıra korunur'}
            onClick={() => setSortByDay(!sortByDay)}
          >
            {sortByDay ? '↩ Elle dizilen sıraya dön' : '📅 Güne göre sırala'}
          </button>
        </div>
      )}

      {mut.isError && (
        <p
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
        >
          {(mut.error as { response?: { data?: { message?: string } } })?.response
            ?.data?.message ?? 'İşlem güncellenemedi.'}
        </p>
      )}

      {isLoading ? (
        <LoadingBlock rows={3} label="Kuyruk yükleniyor…" />
      ) : empty ? (
        filtered ? (
          <EmptyState
            icon="🔍"
            title="Filtreye uyan iş yok"
            hint="Aramayı ya da süzgeçleri değiştirin; kuyruktaki tüm işleri görmek için filtreleri temizleyin."
            action={
              <button className="btn-secondary" onClick={clearFilters}>
                Filtreleri temizle
              </button>
            }
          />
        ) : (
          <EmptyState
            icon="✅"
            title="Kuyrukta bekleyen iş yok."
            hint="Kabul edilen bir teklifi “Satış/İşlemeye Dönüştür” ile kuyruğa ekleyebilirsiniz."
            action={
              <Can module="quotes">
                <Link to="/quotes" className="btn-secondary">
                  📝 Tekliflere git
                </Link>
              </Can>
            }
          />
        )
      ) : (
        <>
          {/* Toplu seçim: görünen tüm işleri seç; grup başlığından o grubu seç. */}
          {canBulk && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <SelectBox
                state={sel.stateOf(allJobs)}
                onChange={() => sel.toggleMany(allJobs)}
                label={`Görünen ${allJobs.length} işin tümünü seç`}
                className="!m-0"
              />
              <span className="font-medium text-slate-600 dark:text-slate-300">
                {selectedJobs.length > 0
                  ? `${selectedJobs.length} / ${allJobs.length} iş seçili`
                  : `Toplu işlem için işleri seçin (${allJobs.length})`}
              </span>
            </div>
          )}
          {nodes.map(renderGroup)}
        </>
      )}

      {canBulk && selectedJobs.length > 0 && (
        <QueueBulkBar jobs={selectedJobs} onClear={sel.clear} />
      )}

      <RecurringJobsPanel canWrite={canBulk} />
      <RecentSales />

      <ProcessingHistory />
    </div>
  );
}

/** "Geciken 2" / "Bugün 3": dokununca kuyrukta yalnız o işler kalır. */
function DayChip({ label, count, tone, on, onClick }: { label: string; count: number; tone: 'red' | 'amber'; on: boolean; onClick: () => void }) {
  const color =
    count === 0
      ? 'border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400'
      : tone === 'red'
        ? 'border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200'
        : 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200';
  return (
    <button
      type="button"
      aria-pressed={on}
      className={`min-h-[36px] rounded-full border px-3 text-sm font-semibold ${color} ${on ? 'ring-2 ring-blue-500' : ''}`}
      onClick={onClick}
    >
      {label} {count}
    </button>
  );
}

/** Grup başlığındaki "Grubu seç / Seçimi kaldır" düğmesi. */
function GroupSelect({
  jobs,
  sel,
}: {
  jobs: ProcessingJob[];
  sel: ReturnType<typeof useSelection<ProcessingJob>>;
}) {
  const state = sel.stateOf(jobs);
  return (
    <button
      type="button"
      className="rounded-md px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/40"
      onClick={() => sel.toggleMany(jobs)}
      title={state === 'all' ? 'Bu gruptaki seçimi kaldır' : 'Bu gruptaki tüm işleri seç'}
    >
      {state === 'all' ? '☑ Seçimi kaldır' : state === 'some' ? '◩ Grubun tamamını seç' : '☐ Grubu seç'}
    </button>
  );
}

/**
 * Kuyrukta seçilen işlere toplu işlem: başlat (yalnız bekleyenler), tamamla
 * (isteğe bağlı tarihlerle), iptal et, tarih/not düzenle. Her iş kendi isteğiyle
 * gider; aynı plakanın işleri sırayla (stok düşümü çakışmasın), farklı plakalar
 * 4'er 4'er. Başarısız olanlar nedeniyle bildirilir ve seçili kalır → yeniden
 * denenebilir.
 */
function QueueBulkBar({ jobs, onClear }: { jobs: ProcessingJob[]; onClear: () => void }) {
  const qc = useQueryClient();
  const [panel, setPanel] = useState<null | 'complete' | 'dates'>(null);
  const [processedAt, setProcessedAt] = useState('');
  const [completedAt, setCompletedAt] = useState('');
  const [busy, setBusy] = useState(false);
  const todayStr = todayIso();
  const pending = jobs.filter((j) => j.status === 'pending');
  const running = jobs.length - pending.length;

  const apply = async (
    targets: ProcessingJob[],
    status: ProcessingStatus,
    verbs: { done: string; notDone: string },
    opts?: CompleteOptions,
  ) => {
    setBusy(true);
    try {
      const res = await runBulk(targets, (j) => setProcessingStatus(j.id, status, { ...opts, silent: true }), {
        serialKey: (j) => j.plateId ?? `job:${j.id}`,
        label: (j) => jobName(j, 'İş'),
      });
      const rep = bulkReport('iş', verbs, res);
      toast[rep.tone](rep.title, rep.detail);
      setPanel(null);
    } finally {
      setBusy(false);
      qc.invalidateQueries({ queryKey: ['queue'] });
      qc.invalidateQueries({ queryKey: ['customers'] });
      qc.invalidateQueries({ queryKey: ['plates'] });
      qc.invalidateQueries({ queryKey: ['processing-history'] });
    }
  };

  const cancelAll = async () => {
    const names = jobs.slice(0, 4).map((j) => `• ${jobName(j, 'İş')} (${j.customer?.name ?? 'Müşterisiz'})`);
    const more = jobs.length > 4 ? `\n… ve ${jobs.length - 4} iş daha` : '';
    const ok = await confirmDialog({
      title: `${jobs.length} iş iptal edilsin mi?`,
      message: `Seçili işler kuyruktan iptal edilecek; bu geri alınamaz.\n${names.join('\n')}${more}`,
      confirmText: 'İptal et',
      cancelText: 'Vazgeç',
      danger: true,
    });
    if (ok) await apply(jobs, 'cancelled', { done: 'iptal edildi', notDone: 'iptal edilemedi' });
  };

  return (
    <BulkBar
      title={`✓ ${jobs.length} iş seçili · ${pending.length} bekliyor · ${running} işleniyor`}
      onClear={onClear}
      label="Kuyruk toplu işlem"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Link
          className="btn-secondary btn-sm"
          to={`/is-foyu?ids=${jobs.map((j) => j.id).join(',')}`}
          target="_blank"
          rel="noopener"
          title="Seçili işlerin QR'lı föylerini yazdır"
        >
          📄 İş föyleri
        </Link>
        <button
          type="button"
          className="btn-primary btn-sm"
          disabled={busy || !pending.length}
          title={pending.length ? 'Bekleyen seçili işleri başlat' : 'Seçili işlerin hepsi zaten işleniyor'}
          onClick={() =>
            apply(pending, 'in_progress', { done: 'başlatıldı', notDone: 'başlatılamadı' })
          }
        >
          {busy && <Spinner />}▶ Başlat ({pending.length})
        </button>
        <button
          type="button"
          className="btn-success btn-sm"
          disabled={busy}
          aria-expanded={panel === 'complete'}
          onClick={() => setPanel((p) => (p === 'complete' ? null : 'complete'))}
        >
          ✓ Tamamla ({jobs.length})…
        </button>
        <button
          type="button"
          className="btn-secondary btn-sm"
          disabled={busy}
          aria-expanded={panel === 'dates'}
          onClick={() => setPanel((p) => (p === 'dates' ? null : 'dates'))}
        >
          ✎ Tarih / not
        </button>
        <button
          type="button"
          className="btn-danger-soft btn-sm ml-auto"
          disabled={busy}
          onClick={cancelAll}
        >
          ✕ İptal et ({jobs.length})
        </button>
      </div>

      {panel === 'complete' && (
        <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-900 dark:bg-emerald-950/20">
          <p className="text-sm">
            Seçili <b>{jobs.length}</b> iş tamamlanacak: stok düşer, ertelenmiş işler cariye
            borç yazılır. Nihai fiyat ve kalan parça tek tek girilir; toplu tamamlamada
            hesaplanan ücret kullanılır.
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-[11rem_11rem_auto] lg:items-end">
            <MiniField label="İşlenme tarihi (ops.)" hint="Boş = korunur">
              <input
                className="input"
                type="date"
                max={todayStr}
                value={processedAt}
                onChange={(e) => setProcessedAt(e.target.value)}
              />
            </MiniField>
            <MiniField label="Tamamlanma tarihi (ops.)" hint="Boş = şimdi">
              <input
                className="input"
                type="date"
                max={todayStr}
                value={completedAt}
                onChange={(e) => setCompletedAt(e.target.value)}
              />
            </MiniField>
            <button
              type="button"
              className="btn-success"
              disabled={busy}
              onClick={() =>
                apply(
                  jobs,
                  'completed',
                  { done: 'tamamlandı', notDone: 'tamamlanamadı' },
                  { processedAt: processedAt || undefined, completedAt: completedAt || undefined },
                )
              }
            >
              {busy && <Spinner />}
              {busy ? 'Tamamlanıyor…' : `Onayla ve ${jobs.length} işi tamamla`}
            </button>
          </div>
        </div>
      )}

      {panel === 'dates' && (
        <BulkDatesNote ids={jobs.map((j) => j.id)} onDone={() => setPanel(null)} />
      )}
    </BulkBar>
  );
}

/**
 * Kuyruktaki tek iş kartı. "Tamamla"da iş bitiminde müşteriyle pazarlık edilen
 * NİHAİ fiyat girilebilir; girilirse faturalama o tutar üzerinden yapılır ve işin
 * güncel ücreti olarak görünür. Boş bırakılırsa hesaplanan ücret kullanılır.
 */
const jobId = (j: ProcessingJob) => j.id;

function QueueJobCard({
  job,
  load,
  pending,
  mini = false,
  selected = false,
  onToggle,
  onAction,
  handle,
}: {
  job: ProcessingJob;
  /** Tahmini süresi ve sıraya göre biteceği gün (makinenin günlük saati yazılmışsa). */
  load?: JobLoad;
  pending: boolean;
  mini?: boolean;
  /** 11 Sürükle-bırak tutamağı (yetkili kullanıcıda). */
  handle?: ReactNode;
  /** Toplu seçim: yalnız onToggle verilirse (yetkili kullanıcı) kutu görünür. */
  selected?: boolean;
  onToggle?: () => void;
  onAction: (status: ProcessingStatus, opts?: CompleteOptions) => void;
}) {
  const pick = onToggle && (
    <SelectBox
      state={selected}
      onChange={onToggle}
      label={`${jobName(job, 'İş')} (${job.customer?.name ?? 'Müşterisiz'}) seç`}
    />
  );
  const [finalPrice, setFinalPrice] = useState('');
  // Fire/kalan parça (ops.): kesimden artan parçanın ebadı — tamamlanınca
  // aynı türden kesik plaka olarak stoğa eklenir (sahiplik korunur).
  // iyiCAM kesim raporu önerdiyse alanlar onunla dolu başlar (değiştirilebilir,
  // silinebilir); stoğa yine ancak "Tamamla" ile eklenir.
  const suggested = (v: number | string | null | undefined) => (v != null && v !== '' ? String(Math.round(Number(v))) : '');
  const [offW, setOffW] = useState(() => suggested(job.suggestedOffcutWidthMm));
  const [offH, setOffH] = useState(() => suggested(job.suggestedOffcutHeightMm));
  // Sayfa açıkken yeni kesim raporu gelirse (ya da öneri silinirse) alanlar da
  // yenilenir; elle değiştirilmiş ölçüye dokunulmaz.
  const sugW = suggested(job.suggestedOffcutWidthMm);
  const sugH = suggested(job.suggestedOffcutHeightMm);
  const [shownSug, setShownSug] = useState({ w: sugW, h: sugH });
  if (shownSug.w !== sugW || shownSug.h !== sugH) {
    if (offW === shownSug.w && offH === shownSug.h) {
      setOffW(sugW);
      setOffH(sugH);
    }
    setShownSug({ w: sugW, h: sugH });
  }
  const fromCutReport = !!job.suggestedOffcutWidthMm && !!job.suggestedOffcutHeightMm;
  // #2 "Tamamla" öncesi işlenme/tamamlanma tarihleri (ops.; boş = korunur/şimdi).
  const [processedAt, setProcessedAt] = useState('');
  const [completedAt, setCompletedAt] = useState('');
  // Telefonda isteğe bağlı tamamlama alanları katlı durur (masaüstünde hep açık).
  const [optsOpen, setOptsOpen] = useState(false);
  // (fire/kalan parça yalnız tabaka malzemede; hizmet işinde malzeme yok)
  const isAreaPlate = !!job.plateId && (!job.plate?.measurementType || job.plate.measurementType === 'area');
  // Doldurulmuş isteğe bağlı alan sayısı: katlıyken de unutulmasın diye gösterilir.
  const filledOpts = [finalPrice, offW || offH, processedAt, completedAt].filter(Boolean).length;

  // Tamamlama: girilen nihai fiyat, fire ebadı ve (ops.) tarihlerle birlikte.
  // Mini görünümde fire alanları görünmez: iyiCAM'in önerdiği fire kullanıcı
  // görmeden stoğa girmesin diye orada gönderilmez.
  const complete = () =>
    onAction('completed', {
      finalAmount: finalPrice !== '' ? Number(finalPrice) : undefined,
      offcutWidthMm: !mini && offW !== '' ? Number(offW) : undefined,
      offcutHeightMm: !mini && offH !== '' ? Number(offH) : undefined,
      processedAt: processedAt || undefined,
      completedAt: completedAt || undefined,
    });

  // İptal geri alınamaz: kısa bir onay iste.
  const cancel = async () => {
    const ok = await confirmDialog({
      title: 'İş iptal edilsin mi?',
      message: `${jobName(job, 'Bu iş')} (${job.customer?.name ?? 'Müşterisiz'}) kuyruktan iptal edilecek.`,
      confirmText: 'İptal et',
      cancelText: 'Vazgeç',
      danger: true,
    });
    if (ok) onAction('cancelled');
  };

  // Mini mod: tek satır — ad/müşteri + tutar + aksiyonlar (ops. alanlar gizli).
  if (mini) {
    return (
      <div
        className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-3 py-2 ${
          selected ? 'bg-blue-50/70 dark:bg-blue-950/30' : ''
        }`}
      >
        {handle}
        {pick}
        <div className="min-w-0 flex-1 basis-48">
          <p className="flex min-w-0 items-center gap-1.5 text-sm font-semibold">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                job.status === 'in_progress' ? 'bg-blue-500' : 'bg-amber-400'
              }`}
              title={STATUS_LABELS[job.status]}
              aria-hidden
            />
            <span className="truncate">{jobName(job)}</span>
            <span className="sr-only">({STATUS_LABELS[job.status]})</span>
          </p>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="min-w-0 truncate text-xs text-slate-500">
              {job.customer?.name ?? 'Müşterisiz'} · {jobMeasure(job)} · {formatDate(job.processedAt)}
            </p>
            <PromisedDay job={job} />
            <JobEstimate job={job} load={load} />
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="mr-1 text-sm font-bold">
            {jobAmount(job)}
          </span>
          <Link className="btn-ghost btn-sm" to={`/is/${job.id}`} title="İş föyü (QR ile telefondan başla / bitir)" aria-label="İş föyü">
            📄
          </Link>
          {job.status === 'pending' && (
            <button
              className="btn-primary btn-sm"
              disabled={pending}
              onClick={() => onAction('in_progress')}
            >
              Başlat
            </button>
          )}
          <button
            className="btn-success btn-sm"
            disabled={pending}
            onClick={complete}
          >
            Tamamla
          </button>
          <button
            className="btn-danger-soft btn-sm"
            disabled={pending}
            onClick={cancel}
          >
            İptal
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`card space-y-3 ${selected ? 'ring-2 ring-blue-400' : ''}`}>
      {/* Telefonda durum/tutar/WhatsApp alt satıra iner; yanda kalınca iş adı hece hece bölünüyordu. */}
      <div className="flex flex-wrap items-start justify-between gap-3 sm:flex-nowrap">
        {handle}
        {pick}
        <div className="min-w-0 flex-1">
          <p className="break-words font-semibold">{jobName(job)}</p>
          <p className="truncate text-sm text-slate-600">
            {job.customer?.name ?? 'Müşterisiz'} · {jobMeasure(job)}
          </p>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="text-xs text-slate-500">
              İşlenme: {formatDate(job.processedAt)} · {relativeDay(job.processedAt)}
            </p>
            <PromisedDay job={job} />
            <JobEstimate job={job} load={load} />
          </div>
          {job.note && (
            <p className="mt-0.5 line-clamp-2 text-xs italic text-slate-500">“{job.note}”</p>
          )}
          <RemainingTag plate={job.plate} />
        </div>
        <div className="flex basis-full flex-wrap items-center justify-end gap-2 text-right sm:block sm:shrink-0 sm:basis-auto">
          <StatusBadge status={job.status} />
          {job.priceEditedAt && (
            <span className="badge bg-amber-100 text-amber-800" title="Bağlı teklifin fiyatı onaydan sonra düzeltildi">
              💲 fiyat düzeltildi
            </span>
          )}
          <p className="text-lg font-bold sm:mt-1">{jobAmount(job)}</p>
          {job.customer && <WaNotifyButton relatedType="job" relatedId={job.id} className="btn-ghost btn-sm sm:mt-1" />}
        </div>
      </div>

      {/* İsteğe bağlı tamamlama alanları — telefonda katlı, masaüstünde açık. */}
      <button
        type="button"
        className="flex w-full items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-left text-xs font-medium text-slate-600 md:hidden"
        aria-expanded={optsOpen}
        onClick={() => setOptsOpen((v) => !v)}
      >
        <span>
          Tamamlama seçenekleri (ops.)
          {filledOpts > 0 && (
            <span className="ml-2 rounded-full bg-blue-600 px-1.5 text-[11px] font-semibold text-white">
              {filledOpts}
            </span>
          )}
        </span>
        <Chevron open={optsOpen} />
      </button>
      <div
        className={`${optsOpen ? 'grid' : 'hidden'} grid-cols-1 gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-2 md:grid lg:grid-cols-4 dark:bg-slate-900/40`}
      >
        {/* İş bitimi pazarlık fiyatı (opsiyonel) */}
        {!job.inTotal && <MiniField label={`Nihai fiyat (${currencySymbol(job.currency)}, ops.)`} hint="Boş = hesaplanan ücret">
          <NumberInput
            money
            className="input"
            inputMode="decimal"
            min={0}
            placeholder={formatMoney(job.totalCost, job.currency)}
            value={finalPrice}
            onChange={(e) => setFinalPrice(e.target.value)}
          />
        </MiniField>}

        {/* ✂ Fire/kalan parça (ops.) — yalnızca tabaka (AREA) işlerinde. */}
        {isAreaPlate && (
          <MiniField
            label="✂ Kalan parçayı stoğa ekle (ops.)"
            hint={
              fromCutReport
                ? 'iyiCAM kesim raporundan önerildi; tamamlanınca kesik plaka olarak stoğa girer (silebilirsiniz)'
                : 'Tamamlanınca kesik plaka olarak stoğa girer (sahiplik korunur)'
            }
          >
            <span className="flex items-center gap-1.5">
              <NumberInput
                className="input min-w-0"
                inputMode="numeric"
                min={1}
                placeholder="En (mm)"
                aria-label="Kalan parça eni (mm)"
                value={offW}
                onChange={(e) => setOffW(e.target.value)}
              />
              <span className="text-xs text-slate-400">×</span>
              <NumberInput
                className="input min-w-0"
                inputMode="numeric"
                min={1}
                placeholder="Boy (mm)"
                aria-label="Kalan parça boyu (mm)"
                value={offH}
                onChange={(e) => setOffH(e.target.value)}
              />
            </span>
          </MiniField>
        )}

        {/* #2 Tamamla öncesi tarihler (ops.) — boş bırakılırsa işlenme tarihi
            korunur, tamamlanma "şimdi" olur. */}
        <MiniField label="İşlenme tarihi (ops.)" hint="Boş = korunur">
          <input
            className="input"
            type="date"
            value={processedAt}
            onChange={(e) => setProcessedAt(e.target.value)}
          />
        </MiniField>
        <MiniField label="Tamamlanma tarihi (ops.)" hint="Boş = şimdi">
          <input
            className="input"
            type="date"
            value={completedAt}
            onChange={(e) => setCompletedAt(e.target.value)}
          />
        </MiniField>
      </div>

      {/* Eylemler: sıradaki adım dolgulu; yazdırma ikincil; İptal en sonda. */}
      <div className="flex flex-wrap items-center gap-2">
        {job.status === 'pending' && (
          <button
            className="btn-primary btn-sm"
            disabled={pending}
            onClick={() => onAction('in_progress')}
          >
            Başlat
          </button>
        )}
        <button
          className="btn-success btn-sm"
          disabled={pending}
          onClick={complete}
        >
          Tamamla
        </button>
        <button
          className="btn-secondary btn-sm"
          title="İş emri özetini yazdır"
          onClick={() => openPdf(`/processing/${job.id}/print`)}
        >
          Fiş
        </button>
        <Link
          className="btn-secondary btn-sm"
          to={`/is/${job.id}`}
          title="İş föyü: QR'ı telefondan okutup başla / bitir"
        >
          📄 Föy
        </Link>
        {job.quoteId && (
          <button
            className="btn-secondary btn-sm"
            title="Bu işin kaynak teklifini aç"
            onClick={() => openPdf(`/quotes/${job.quoteId}/print`)}
          >
            Teklif
          </button>
        )}
        <button
          className="btn-danger-soft btn-sm ml-auto"
          disabled={pending}
          onClick={cancel}
        >
          İptal
        </button>
      </div>
    </div>
  );
}
