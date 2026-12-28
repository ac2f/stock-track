import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  approveRequest,
  fetchAllRequests,
  fetchRequestDetail,
  fetchRequestSummary,
  rejectRequest,
  REQUEST_TYPES,
  STATUS_LABELS,
  type ChangeRequest,
  type ChangeRequestStatus,
} from '../../api/changeRequests.api';
import { Pagination } from '../../components/Pagination';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingBlock, Spinner } from '../../components/ui/Loading';
import { apiErrorMessage, toast } from '../../lib/toast';
import { RequestDiff } from '../changeRequests/RequestDiff';
import { StatusBadge } from '../changeRequests/statusBadge';

/** Sekme rozeti için bekleyen talep sayısı. */
export function usePendingRequestCount(): number {
  const { data } = useQuery({
    queryKey: ['platform', 'change-requests', 'summary'],
    queryFn: fetchRequestSummary,
    refetchInterval: 60_000,
  });
  return data?.total ?? 0;
}

const fmt = (iso: string) => new Date(iso).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' });

/**
 * Platform › Onay bekleyenler: işletmelerin katalog, işletme bilgisi ve logo talepleri. Eski/yeni farkı
 * görülür; değişiklik YALNIZ onaylanınca uygulanır, ret notu zorunludur.
 */
export function ChangeRequestsTab() {
  const [status, setStatus] = useState<ChangeRequestStatus | ''>('pending');
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const summary = useQuery({
    queryKey: ['platform', 'change-requests', 'summary'],
    queryFn: fetchRequestSummary,
    refetchInterval: 60_000,
  });
  const list = useQuery({
    queryKey: ['platform', 'change-requests', status, type, page, pageSize],
    queryFn: () => fetchAllRequests({ status: status || undefined, type: type || undefined, page, limit: pageSize }),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="label">Durum</span>
          <select
            className="input"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as ChangeRequestStatus | '');
              setPage(1);
            }}
          >
            <option value="">Hepsi</option>
            {(Object.keys(STATUS_LABELS) as ChangeRequestStatus[]).map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">Tür</span>
          <select
            className="input"
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Hepsi</option>
            {REQUEST_TYPES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
                {summary.data?.byType[t.id] ? ` (${summary.data.byType[t.id]})` : ''}
              </option>
            ))}
          </select>
        </label>
        <p className="ml-auto text-sm text-slate-500">
          Bekleyen: <b>{summary.data?.total ?? 0}</b>
        </p>
      </div>

      {list.isLoading && <LoadingBlock rows={3} />}
      {list.isError && <p className="card text-sm text-red-700">Talepler yüklenemedi.</p>}
      {list.data?.items.length === 0 && (
        <EmptyState icon="✅" title="Talep yok" hint="Seçili süzgece uyan değişiklik talebi bulunmuyor." />
      )}
      <ul className="space-y-3">
        {list.data?.items.map((r) => (
          <RequestCard key={r.id} request={r} />
        ))}
      </ul>
      {list.data && list.data.meta.pageCount > 0 && (
        <Pagination
          page={list.data.meta.page}
          pageCount={list.data.meta.pageCount}
          total={list.data.meta.total}
          pageSize={pageSize}
          onPage={setPage}
          onPageSize={(n) => {
            setPageSize(n);
            setPage(1);
          }}
        />
      )}
    </div>
  );
}

function RequestCard({ request }: { request: ChangeRequest }) {
  const qc = useQueryClient();
  const pending = request.status === 'pending';
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  // Çakışma (talepten sonra veri değişti): sunucu yalnız ayrıntıda söyler; onay 409 verirse de belirir.
  const [forceNeeded, setForceNeeded] = useState(false);
  const detail = useQuery({
    queryKey: ['platform', 'change-requests', 'detail', request.id],
    queryFn: () => fetchRequestDetail(request.id),
    enabled: pending,
  });
  const conflicts = detail.data?.conflicts ?? [];
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['platform', 'change-requests'] });
    void qc.invalidateQueries({ queryKey: ['material-categories'] });
    void qc.invalidateQueries({ queryKey: ['material-templates'] });
  };
  const approve = useMutation({
    mutationFn: (force: boolean) => approveRequest(request.id, { force, seenUpdatedAt: request.updatedAt }),
    onSuccess: () => {
      toast.success('Onaylandı, değişiklik uygulandı');
      refresh();
    },
    onError: (e) => {
      const code = (e as { response?: { data?: { code?: string } } }).response?.data?.code;
      if (code === 'CHANGE_REQUEST_CONFLICT') setForceNeeded(true);
      else refresh(); // talep bu arada değişmiş ya da karara bağlanmış olabilir
      toast.error('Onaylanamadı', apiErrorMessage(e));
    },
  });
  const reject = useMutation({
    mutationFn: () => rejectRequest(request.id, note.trim()),
    onSuccess: () => {
      toast.success('Reddedildi');
      setRejecting(false);
      refresh();
    },
    onError: (e) => toast.error('Reddedilemedi', apiErrorMessage(e)),
  });
  const hasConflict = conflicts.length > 0 || forceNeeded;

  return (
    <li className="card space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium">{request.title}</p>
          <p className="text-xs text-slate-500">
            {request.shopName ?? 'İşletme'} · {request.typeLabel} · {request.requestedBy.name || 'bilinmiyor'} · {fmt(request.createdAt)}
          </p>
        </div>
        <StatusBadge status={request.status} />
      </div>
      <RequestDiff request={request} admin />
      {hasConflict && (
        <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-900/30 dark:text-amber-100">
          Talep açıldıktan sonra mevcut veri değişmiş{conflicts.length ? `: ${conflicts.join('; ')}` : ''}. İnceleyip yine de
          uygulayabilir ya da reddedebilirsiniz.
        </div>
      )}
      {!pending && (
        <p className="text-xs text-slate-500">
          {request.decidedBy?.name ?? ''} {request.decidedAt ? `· ${fmt(request.decidedAt)}` : ''}
          {request.decisionNote ? ` · Not: ${request.decisionNote}` : ''}
        </p>
      )}
      {pending && !rejecting && (
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary btn-sm" disabled={approve.isPending} onClick={() => approve.mutate(hasConflict)}>
            {approve.isPending && <Spinner />} {hasConflict ? 'Yine de uygula' : 'Onayla'}
          </button>
          <button className="btn-secondary btn-sm" onClick={() => setRejecting(true)}>
            Reddet
          </button>
        </div>
      )}
      {pending && rejecting && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (note.trim().length >= 3 && !reject.isPending) reject.mutate();
          }}
        >
          <label className="block">
            <span className="label">Ret nedeni (işletme görür, zorunlu)</span>
            <textarea className="input" rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} autoFocus />
          </label>
          <div className="flex gap-2">
            <button className="btn-danger btn-sm" disabled={note.trim().length < 3 || reject.isPending}>
              {reject.isPending && <Spinner />} Reddet
            </button>
            <button type="button" className="btn-secondary btn-sm" onClick={() => setRejecting(false)}>
              Vazgeç
            </button>
          </div>
        </form>
      )}
    </li>
  );
}
