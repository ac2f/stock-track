import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  addSupplierPayment,
  deleteSupplierPayment,
  fetchSupplierAccounts,
  fetchSupplierPayments,
  type SupplierBalance,
} from '../../api/suppliers.api';
import { confirmDialog } from '../../components/ConfirmDialog';
import { formatDate, formatMoney, todayIso } from '../../lib/format';
import { apiErrorMessage } from '../../lib/toast';

/** Tedarikçi → para birimi başına borç (yalnız hesabı olanlar). */
export function useSupplierAccounts(): Map<string, SupplierBalance[]> {
  const { data } = useQuery({ queryKey: ['supplier-accounts'], queryFn: fetchSupplierAccounts });
  return new Map((data ?? []).map((a) => [a.supplierId, a.balances]));
}

/** Bütün tedarikçilere toplam borç, para birimi başına ("30.000,00 ₺ · 100,00 $"); borç yoksa boş. */
export function totalDebtText(accounts: Map<string, SupplierBalance[]>): string {
  const sum = new Map<string, number>();
  for (const balances of accounts.values())
    for (const b of balances) if (b.balance > 0) sum.set(b.currency, (sum.get(b.currency) ?? 0) + b.balance);
  return [...sum].map(([c, n]) => formatMoney(n, c)).join(' · ');
}

/** "Borcunuz 18.000 ₺ · vade 09.02.2026" satırı. */
export function SupplierDebtLine({ balances }: { balances?: SupplierBalance[] }) {
  const open = balances?.filter((b) => b.balance !== 0) ?? [];
  if (!open.length) return null;
  return (
    <>
      {open.map((b) => {
        const late = !!b.nextDue && b.nextDue.date < todayIso();
        return (
          <p key={b.currency} className="text-sm tabular-nums">
            {b.balance > 0 ? (
              <>
                Borcunuz <b>{formatMoney(b.balance, b.currency)}</b>
                {b.nextDue && (
                  <span className={late ? 'text-red-600 dark:text-red-400' : 'text-slate-500'}>
                    {' '}
                    · {late ? 'vadesi geçti' : 'vade'} {formatDate(b.nextDue.date)}
                    {b.nextDue.amount !== b.balance && ` (${formatMoney(b.nextDue.amount, b.currency)})`}
                  </span>
                )}
              </>
            ) : (
              <span className="text-emerald-700 dark:text-emerald-400">Fazla ödeme {formatMoney(-b.balance, b.currency)}</span>
            )}
          </p>
        );
      })}
    </>
  );
}

/** Ödeme yazma ve son ödemeler. */
export function SupplierPaymentPanel({
  supplierId,
  balances,
  canDelete,
  onDone,
}: {
  supplierId: string;
  balances: SupplierBalance[];
  /** Yanlış ödemeyi yalnız yönetici siler. */
  canDelete: boolean;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const currencies = balances.length ? balances.map((b) => b.currency) : ['TRY'];
  const [currency, setCurrency] = useState(balances.find((b) => b.balance > 0)?.currency ?? currencies[0]);
  const [amount, setAmount] = useState('');
  const [paidOn, setPaidOn] = useState(todayIso());
  const [note, setNote] = useState('');
  const { data: payments } = useQuery({
    queryKey: ['supplier-accounts', 'payments', supplierId],
    queryFn: () => fetchSupplierPayments(supplierId),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['supplier-accounts'] });
  const pay = useMutation({
    mutationFn: () => addSupplierPayment(supplierId, { amount: Number(amount), currency, paidOn: paidOn || undefined, note: note.trim() || undefined }),
    onSuccess: () => {
      void refresh();
      onDone();
    },
  });
  const del = useMutation({ mutationFn: (id: string) => deleteSupplierPayment(supplierId, id), onSuccess: () => void refresh() });
  const debt = Math.max(0, balances.find((b) => b.currency === currency)?.balance ?? 0);
  const extra = Math.round((Number(amount) - debt) * 100) / 100;
  return (
    <div className="w-full space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-700 dark:bg-slate-900/40">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <label className="block min-w-0">
          <span className="label">Ödenen tutar ({currency === 'TRY' ? '₺' : currency})</span>
          <input
            className="input text-right tabular-nums"
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            autoFocus
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </label>
        {currencies.length > 1 && (
          <label className="block min-w-0">
            <span className="label">Para birimi</span>
            <select className="input" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {currencies.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        )}
        <label className="block min-w-0">
          <span className="label">Ödeme tarihi</span>
          <input className="input" type="date" max={todayIso()} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
        </label>
        <label className="block min-w-0">
          <span className="label">Not (ops.)</span>
          <input className="input" maxLength={300} placeholder="Havale, çek no vb." value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>
      {debt > 0 && (
        <button type="button" className="btn-ghost btn-sm" onClick={() => setAmount(String(debt))}>
          Borcun tamamı: {formatMoney(debt, currency)}
        </button>
      )}
      {Number(amount) > 0 && extra > 0 && (
        <p className="text-sm text-amber-700 dark:text-amber-400">Borçtan {formatMoney(extra, currency)} fazla; fazlası sonraki alımdan düşer.</p>
      )}
      <p className="text-xs text-slate-500">Ödeme gider sayılmaz, kârı değiştirmez. Ayrıca Gider olarak yazmayın.</p>
      {(pay.isError || del.isError) && (
        <p role="alert" className="text-sm text-red-600">
          {apiErrorMessage(pay.error ?? del.error)}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary btn-sm" disabled={!(Number(amount) > 0) || pay.isPending} onClick={() => pay.mutate()}>
          {pay.isPending ? 'Kaydediliyor…' : 'Ödemeyi kaydet'}
        </button>
        <button className="btn-secondary btn-sm" onClick={onDone}>
          Vazgeç
        </button>
      </div>
      {!!payments?.length && (
        <ul className="divide-y divide-slate-200 border-t border-slate-200 text-xs dark:divide-slate-700 dark:border-slate-700">
          {payments.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 py-1.5">
              <span className="min-w-0 break-words">
                {formatDate(p.paidOn)}
                {p.note && ` · ${p.note}`}
              </span>
              <span className="flex shrink-0 items-center gap-2 font-medium tabular-nums">
                {formatMoney(p.amount, p.currency)}
                {canDelete && (
                  <button
                    className="btn-ghost btn-sm text-red-600"
                    disabled={del.isPending}
                    onClick={async () => {
                      if (await confirmDialog({ message: `${formatMoney(p.amount, p.currency)} ödeme silinsin mi? Borç geri gelir.`, confirmText: 'Sil', danger: true }))
                        del.mutate(p.id);
                    }}
                  >
                    Sil
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
