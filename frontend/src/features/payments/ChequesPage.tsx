import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  CHEQUE_STATUS_LABELS,
  createCheque,
  deleteCheque,
  fetchChequeSummary,
  fetchCheques,
  setChequeStatus,
  type Cheque,
  type ChequeKind,
  type ChequeStatus,
} from '../../api/cheques.api';
import { Can } from '../../components/Can';
import { confirmDialog } from '../../components/ConfirmDialog';
import { CustomerPicker } from '../../components/CustomerPicker';
import { Pagination } from '../../components/Pagination';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingBlock } from '../../components/ui/Loading';
import { PageHeader } from '../../components/ui/PageHeader';
import { usePageSize } from '../../hooks/usePageSize';
import { PAYMENT_NOTE_HINT } from '../../lib/disclaimer';
import { formatDate, formatMoney, todayIso } from '../../lib/format';
import { apiErrorMessage, toast } from '../../lib/toast';
import { NumberInput } from '../../components/ui/NumberInput';

const STATUSES: ChequeStatus[] = ['in_portfolio', 'collected', 'endorsed', 'bounced'];

const today = () => todayIso();

/** Çek / senet portföyü: müşteriden alınan evrak, vade takibi, tahsil / ciro / karşılıksız (docs/MALI.md). */
export function ChequesPage() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<ChequeStatus | ''>('in_portfolio');
  const [overdue, setOverdue] = useState(false);
  const [adding, setAdding] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize('cheques', 50);
  // Vadesi geçen evrak yalnız portföyde olur: öbür durumlarla birlikte seçilirse liste hep boş kalırdı.
  const pickStatus = (st: ChequeStatus | '') => {
    setStatus(st);
    if (st && st !== 'in_portfolio') setOverdue(false);
    setPage(1);
  };
  const pickOverdue = (on: boolean) => {
    setOverdue(on);
    if (on && status && status !== 'in_portfolio') setStatus('in_portfolio');
    setPage(1);
  };

  const summary = useQuery({ queryKey: ['cheques', 'summary'], queryFn: fetchChequeSummary });
  const list = useQuery({
    queryKey: ['cheques', 'list', status, overdue, page, pageSize],
    queryFn: () => fetchCheques({ status: status || undefined, overdue, page, limit: pageSize }),
    placeholderData: keepPreviousData,
  });
  // Son sayfanın son evrakı da işlem görünce boş sayfada kalınmasın.
  const pages = Math.max(1, list.data?.meta.pageCount ?? 1);
  if (list.data && !list.isPlaceholderData && page > pages) setPage(pages);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['cheques'] });
    qc.invalidateQueries({ queryKey: ['customers'] });
  };

  const statusMut = useMutation({
    mutationFn: (v: { id: string; status: ChequeStatus; endorsedTo?: string }) =>
      setChequeStatus(v.id, { status: v.status, endorsedTo: v.endorsedTo }),
    onSuccess: refresh,
    onError: (e) => toast.error(apiErrorMessage(e)),
  });
  const delMut = useMutation({
    mutationFn: deleteCheque,
    onSuccess: refresh,
    onError: (e) => toast.error(apiErrorMessage(e)),
  });

  async function act(c: Cheque, next: ChequeStatus) {
    if (next === 'endorsed') {
      const to = window.prompt('Kime ciro edildi? (kişi / firma)');
      if (!to?.trim()) return;
      statusMut.mutate({ id: c.id, status: next, endorsedTo: to.trim() });
      return;
    }
    if (next === 'bounced') {
      const ok = await confirmDialog({
        title: 'Karşılıksız çıktı mı?',
        message: `${c.serialNo} numaralı evrak karşılıksız işaretlenir; ${formatMoney(c.amount)} müşterinin carisine yeniden borç yazılır.`,
        confirmText: 'Karşılıksız',
        danger: true,
      });
      if (!ok) return;
    }
    statusMut.mutate({ id: c.id, status: next });
  }

  const s = summary.data;
  return (
    <div className="space-y-4">
      <PageHeader
        icon="🧾"
        title="Çek / Senet"
        subtitle={`Müşteriden alınan çek ve senetler. Evrak alınınca müşterinin borcu düşer; karşılıksız çıkarsa geri yazılır. ${PAYMENT_NOTE_HINT}`}
        actions={
          <Can module="payments" level="write">
            <button className="btn-primary btn-sm" onClick={() => setAdding((v) => !v)}>
              {adding ? 'Vazgeç' : '+ Evrak ekle'}
            </button>
          </Can>
        }
      />

      {s && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Tile label="Portföyde" value={formatMoney(s.portfolioAmount)} sub={`${s.byStatus.in_portfolio.count} evrak`} />
          <Tile
            label="Vadesi geçmiş"
            value={formatMoney(s.overdue.amount)}
            sub={`${s.overdue.count} evrak`}
            tone={s.overdue.count ? 'warn' : undefined}
          />
          <Tile label="7 gün içinde" value={formatMoney(s.dueSoon.amount)} sub={`${s.dueSoon.count} evrak`} />
          <Tile
            label="Karşılıksız"
            value={formatMoney(s.byStatus.bounced.amount)}
            sub={`${s.byStatus.bounced.count} evrak`}
            tone={s.byStatus.bounced.count ? 'warn' : undefined}
          />
        </div>
      )}

      {adding && (
        <AddForm
          onDone={() => {
            setAdding(false);
            refresh();
          }}
        />
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button className={`btn-sm ${status === '' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => pickStatus('')}>
          Tümü
        </button>
        {STATUSES.map((st) => (
          <button
            key={st}
            className={`btn-sm ${status === st ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => pickStatus(st)}
          >
            {CHEQUE_STATUS_LABELS[st]}
          </button>
        ))}
        <label className="ml-2 flex items-center gap-1 text-sm">
          <input type="checkbox" checked={overdue} onChange={(e) => pickOverdue(e.target.checked)} />
          Yalnız vadesi geçmiş
        </label>
      </div>

      {list.isLoading ? (
        <LoadingBlock rows={3} />
      ) : !list.data?.items.length ? (
        <EmptyState icon="🧾" title="Evrak yok" hint="Seçili süzgece uyan çek/senet bulunamadı." />
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2">Vade</th>
                <th className="px-3 py-2">Müşteri</th>
                <th className="px-3 py-2">Evrak</th>
                <th className="px-3 py-2 text-right">Tutar</th>
                <th className="px-3 py-2">Durum</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {list.data.items.map((c) => {
                const late = c.status === 'in_portfolio' && c.dueDate < today();
                return (
                  <tr key={c.id} className="border-t border-slate-100 dark:border-slate-700">
                    <td className={`px-3 py-2 ${late ? 'font-semibold text-red-600' : ''}`}>{formatDate(c.dueDate)}</td>
                    <td className="px-3 py-2">{c.customer?.name ?? '—'}</td>
                    <td className="px-3 py-2">
                      {c.kind === 'cheque' ? 'Çek' : 'Senet'} {c.serialNo}
                      <span className="block text-xs text-slate-500">
                        {[c.bankName, c.drawer].filter(Boolean).join(' · ')}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right font-medium">{formatMoney(c.amount)}</td>
                    <td className="px-3 py-2">
                      {CHEQUE_STATUS_LABELS[c.status]}
                      {c.status === 'endorsed' && c.endorsedTo && (
                        <span className="block text-xs text-slate-500">{c.endorsedTo}</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <Can module="payments" level="write">
                        <span className="flex flex-wrap justify-end gap-1">
                          {(c.status === 'in_portfolio' || c.status === 'endorsed') && (
                            <button className="btn-secondary btn-sm" onClick={() => act(c, 'collected')}>
                              Tahsil edildi
                            </button>
                          )}
                          {c.status === 'in_portfolio' && (
                            <button className="btn-secondary btn-sm" onClick={() => act(c, 'endorsed')}>
                              Ciro
                            </button>
                          )}
                          {(c.status === 'in_portfolio' || c.status === 'endorsed') && (
                            <button className="btn-ghost btn-sm text-red-600" onClick={() => act(c, 'bounced')}>
                              Karşılıksız
                            </button>
                          )}
                          {c.status === 'in_portfolio' && (
                            <button
                              className="btn-ghost btn-sm"
                              onClick={async () => {
                                if (
                                  await confirmDialog({
                                    title: 'Evrak silinsin mi?',
                                    message: 'Alınırken müşteriye yazılan alacak da geri alınır.',
                                    confirmText: 'Sil',
                                    danger: true,
                                  })
                                )
                                  delMut.mutate(c.id);
                              }}
                            >
                              Sil
                            </button>
                          )}
                        </span>
                      </Can>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {!!list.data?.items.length && (
        <Pagination
          page={page}
          pageCount={pages}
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

function Tile({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: 'warn' }) {
  return (
    <div className="card">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`text-lg font-bold ${tone === 'warn' ? 'text-red-600' : ''}`}>{value}</div>
      <div className="text-xs text-slate-400">{sub}</div>
    </div>
  );
}

function AddForm({ onDone }: { onDone: () => void }) {
  const [customerId, setCustomerId] = useState('');
  const [kind, setKind] = useState<ChequeKind>('cheque');
  const [serialNo, setSerialNo] = useState('');
  const [bankName, setBankName] = useState('');
  const [drawer, setDrawer] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState(today);
  const mut = useMutation({
    mutationFn: () =>
      createCheque({
        customerId,
        kind,
        serialNo: serialNo.trim(),
        bankName: bankName.trim() || undefined,
        drawer: drawer.trim() || undefined,
        amount: Number(amount),
        dueDate,
      }),
    onSuccess: () => {
      toast.success('Evrak portföye eklendi; müşterinin borcu düşüldü.');
      onDone();
    },
    onError: (e) => toast.error(apiErrorMessage(e)),
  });
  const ok = customerId && serialNo.trim() && Number(amount) > 0 && dueDate;
  return (
    <div className="card space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <span className="label">Müşteri</span>
          <CustomerPicker onChange={(id) => setCustomerId(id)} />
        </div>
        <label className="block">
          <span className="label">Tür</span>
          <select className="input" value={kind} onChange={(e) => setKind(e.target.value as ChequeKind)}>
            <option value="cheque">Çek</option>
            <option value="note">Senet</option>
          </select>
        </label>
        <label className="block">
          <span className="label">Evrak no</span>
          <input className="input" value={serialNo} onChange={(e) => setSerialNo(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Banka</span>
          <input className="input" value={bankName} onChange={(e) => setBankName(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Keşideci</span>
          <input className="input" value={drawer} onChange={(e) => setDrawer(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Tutar</span>
          <NumberInput
            money
            className="input"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </label>
        <label className="block">
          <span className="label">Vade</span>
          <input className="input" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </label>
      </div>
      <button className="btn-primary" disabled={!ok || mut.isPending} onClick={() => mut.mutate()}>
        Portföye ekle
      </button>
    </div>
  );
}
