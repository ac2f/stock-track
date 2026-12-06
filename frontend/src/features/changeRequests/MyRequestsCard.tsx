import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cancelRequest,
  fetchMyRequests,
  STATUS_LABELS,
  type ChangeRequestStatus,
} from '../../api/changeRequests.api';
import { confirmDialog } from '../../components/ConfirmDialog';
import { Pagination } from '../../components/Pagination';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingBlock } from '../../components/ui/Loading';
import { apiErrorMessage, toast } from '../../lib/toast';
import { RequestDiff } from './RequestDiff';
import { StatusBadge } from './statusBadge';

const fmt = (iso: string) => new Date(iso).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' });

/**
 * Taleplerim: işletmenin sistem sahibi onayına gönderdiği değişiklikler, durumları ve ret notları.
 * Yönetici hepsini, diğer üyeler yalnız kendi açtıklarını görür; bekleyen talep geri çekilebilir.
 */
export function MyRequestsCard() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<ChangeRequestStatus | ''>('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const list = useQuery({
    queryKey: ['change-requests', 'mine', status, page, pageSize],
    queryFn: () => fetchMyRequests({ status: status || undefined, page, limit: pageSize }),
    placeholderData: keepPreviousData,
  });
  const cancel = useMutation({
    mutationFn: cancelRequest,
    onSuccess: () => {
      toast.success('Talep geri çekildi');
      void qc.invalidateQueries({ queryKey: ['change-requests'] });
      void qc.invalidateQueries({ queryKey: ['business-profile'] });
      void qc.invalidateQueries({ queryKey: ['settings'] });
    },
    onError: (e) => toast.error('Geri çekilemedi', apiErrorMessage(e)),
  });

  return (
    <section className="card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Taleplerim</h2>
        <select
          className="input w-auto"
          aria-label="Durum süzgeci"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as ChangeRequestStatus | '');
            setPage(1);
          }}
        >
          <option value="">Tüm durumlar</option>
          {(Object.keys(STATUS_LABELS) as ChangeRequestStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </select>
      </div>
      <p className="text-xs text-slate-500">
        Katalog (ayrıntılı kip), işletme bilgisi ve logo değişiklikleri sistem yöneticisinin onayından sonra uygulanır.
      </p>
      {list.isLoading && <LoadingBlock rows={2} />}
      {list.data?.items.length === 0 && <EmptyState icon="📭" title="Talep yok" hint="Onaya gönderdiğiniz değişiklikler burada görünür." />}
      <ul className="space-y-3">
        {list.data?.items.map((r) => (
          <li key={r.id} className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-medium">{r.title}</p>
                <p className="text-xs text-slate-500">
                  {r.typeLabel} · {r.requestedBy.name} · {fmt(r.createdAt)}
                </p>
              </div>
              <StatusBadge status={r.status} />
            </div>
            <RequestDiff request={r} />
            {r.decisionNote && (
              <p className="text-sm text-slate-700 dark:text-slate-200">
                {r.status === 'rejected' ? 'Ret nedeni' : 'Not'}: {r.decisionNote}
              </p>
            )}
            {r.status === 'pending' && r.type !== 'catalog_template_review' && (
              <button
                className="btn-secondary btn-sm"
                disabled={cancel.isPending}
                onClick={async () => {
                  if (await confirmDialog({ title: 'Talebi geri çek', message: 'Bekleyen talep geri çekilsin mi? Hiçbir değişiklik uygulanmaz.' })) {
                    cancel.mutate(r.id);
                  }
                }}
              >
                Geri çek
              </button>
            )}
          </li>
        ))}
      </ul>
      {list.data && list.data.meta.pageCount > 1 && (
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
    </section>
  );
}
