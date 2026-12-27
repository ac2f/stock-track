import { Pagination } from '../../components/Pagination';
import { usePageSize } from '../../hooks/usePageSize';
import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchCustomerAccountStats, fetchCustomerAccounts, updateCustomerAccount, type CustomerAccountRow } from '../../api/platform.api';
import { confirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingBlock } from '../../components/ui/Loading';
import { useDebounced } from '../../hooks/useDebounced';
import { formatDate } from '../../lib/format';
import { apiErrorMessage, toast } from '../../lib/toast';

const STATUS: Record<CustomerAccountRow['status'], string> = { active: 'Etkin', pending: 'Onay bekliyor', suspended: 'Askıda' };

/** Sistem sahibi: sektör dışı müşteri hesapları (liste, onay, askıya alma). Vergi/TC no ve parola özeti listede yoktur. */
export function CustomerAccountsTab() {
  const qc = useQueryClient();
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize('customer-accounts', 50);
  const term = useDebounced(search, 300);
  const { data: stats } = useQuery({ queryKey: ['platform', 'customer-stats'], queryFn: fetchCustomerAccountStats });
  const { data, isLoading, isPlaceholderData } = useQuery({
    queryKey: ['platform', 'customer-accounts', status, term, page, pageSize],
    queryFn: () => fetchCustomerAccounts({ status: status || undefined, search: term || undefined, page, limit: pageSize }),
    placeholderData: keepPreviousData,
  });
  const pages = Math.max(1, data?.meta.pageCount ?? 1);
  if (data && !isPlaceholderData && page > pages) setPage(pages);
  const upd = useMutation({
    mutationFn: (p: { id: string; status: 'active' | 'suspended' }) => updateCustomerAccount(p.id, { status: p.status }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['platform'] }),
    onError: (e) => toast.error('Güncellenemedi', apiErrorMessage(e)),
  });
  return (
    <div className="space-y-3">
      {stats && (
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Toplam {stats.total} · etkin {stats.active} · onay bekleyen {stats.pending} · askıda {stats.suspended}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <input className="input !w-auto flex-1" placeholder="Ad, e-posta, telefon ara…" value={search} onChange={(e) => (setSearch(e.target.value), setPage(1))} />
        <select className="input !w-auto" value={status} onChange={(e) => (setStatus(e.target.value), setPage(1))} aria-label="Durum">
          <option value="">Tüm durumlar</option>
          <option value="active">Etkin</option>
          <option value="pending">Onay bekliyor</option>
          <option value="suspended">Askıda</option>
        </select>
      </div>
      {isLoading && <LoadingBlock rows={3} />}
      {data?.items.length === 0 && <EmptyState icon="🧑‍💼" title="Müşteri hesabı yok" />}
      <ul className="space-y-2">
        {data?.items.map((a) => (
          <li key={a.id} className="card flex flex-wrap items-center justify-between gap-2 text-sm">
            <div className="min-w-0">
              <p className="font-medium">
                {a.companyName || a.fullName} <span className="text-xs font-normal text-slate-500">· {STATUS[a.status]}</span>
              </p>
              <p className="truncate text-xs text-slate-500">
                {a.email} · {a.phone} · {a.district}/{a.province} · {formatDate(a.createdAt)} · {a.requestCount} talep · {a.activeLinkCount} bağ
              </p>
            </div>
            <div className="flex gap-2">
              {a.status !== 'active' && (
                <button className="btn-primary btn-sm" disabled={upd.isPending} onClick={() => upd.mutate({ id: a.id, status: 'active' })}>
                  {a.status === 'pending' ? 'Onayla' : 'Etkinleştir'}
                </button>
              )}
              {a.status !== 'suspended' && (
                <button
                  className="btn-secondary btn-sm"
                  disabled={upd.isPending}
                  onClick={async () => {
                    if (await confirmDialog({ title: 'Hesap askıya alınsın mı?', message: 'Müşteri giremez, açık oturumları kapanır.', confirmText: 'Askıya al' })) upd.mutate({ id: a.id, status: 'suspended' });
                  }}
                >
                  Askıya al
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {!!data?.items.length && (
        <Pagination
          page={page}
          pageCount={pages}
          total={data.meta.total}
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
