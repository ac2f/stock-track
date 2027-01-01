import { SkeletonLines } from '../../components/ui/Loading';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  addSupplierEntry,
  deleteSupplierPayment,
  fetchSupplierAccounts,
  fetchSupplierStatement,
  type SupplierBalance,
  type SupplierStatementRow,
} from '../../api/suppliers.api';
import { confirmDialog } from '../../components/ConfirmDialog';
import { formatDate, formatMoney, todayIso } from '../../lib/format';
import { apiErrorMessage } from '../../lib/toast';
import { NumberInput } from '../../components/ui/NumberInput';
import { CURRENCIES } from '../../lib/money';

/** Tedarikçi borcu değişince yenilenecekler: hesaplar, panodaki "Ödenecek", günün özeti. */
export const SUPPLIER_DEBT_KEYS = ['supplier-accounts', 'dashboard', 'morning-summary-preview'];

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


/** Ödeme ya da açılış borcu yazma. */
export function SupplierEntryForm({
  kind,
  supplierId,
  balances,
  onDone,
}: {
  kind: 'payments' | 'opening';
  supplierId: string;
  balances: SupplierBalance[];
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const opening = kind === 'opening';
  const currencies = opening ? CURRENCIES : balances.length ? balances.map((b) => b.currency) : ['TRY'];
  const [currency, setCurrency] = useState((!opening && balances.find((b) => b.balance > 0)?.currency) || currencies[0]);
  const [amount, setAmount] = useState('');
  const [paidOn, setPaidOn] = useState(todayIso());
  const [note, setNote] = useState('');
  const save = useMutation({
    mutationFn: () => addSupplierEntry(supplierId, kind, { amount: Number(amount), currency, paidOn: paidOn || undefined, note: note.trim() || undefined }),
    onSuccess: () => {
      for (const k of SUPPLIER_DEBT_KEYS) void qc.invalidateQueries({ queryKey: [k] });
      onDone();
    },
  });
  const debt = opening ? 0 : Math.max(0, balances.find((b) => b.currency === currency)?.balance ?? 0);
  const extra = Math.round((Number(amount) - debt) * 100) / 100;
  return (
    <div className="w-full space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-700 dark:bg-slate-900/40">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <label className="block min-w-0">
          <span className="label">
            {opening ? 'Açılış borcu' : 'Ödenen tutar'} ({currency === 'TRY' ? '₺' : currency})
          </span>
          <NumberInput
            money
            className="input text-right tabular-nums"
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
          <span className="label">{opening ? 'Hangi gün itibarıyla' : 'Ödeme tarihi'}</span>
          <input className="input" type="date" max={todayIso()} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
        </label>
        <label className="block min-w-0">
          <span className="label">Not (ops.)</span>
          <input
            className="input"
            maxLength={300}
            placeholder={opening ? 'Eski defterden vb.' : 'Havale, çek no vb.'}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
      </div>
      {debt > 0 && (
        <button type="button" className="btn-ghost btn-sm" onClick={() => setAmount(String(debt))}>
          Borcun tamamı: {formatMoney(debt, currency)}
        </button>
      )}
      {!opening && Number(amount) > 0 && extra > 0 && (
        <p className="text-sm text-amber-700 dark:text-amber-400">Borçtan {formatMoney(extra, currency)} fazla; fazlası sonraki alımdan düşer.</p>
      )}
      <p className="text-xs text-slate-500">
        {opening
          ? 'Eski alımlardan kalan toplam borcunuzu yazın. Borç yazılmış alımları eklemeyin, onlar zaten sayılıyor.'
          : 'Ödeme gider sayılmaz, kârı değiştirmez. Ayrıca Gider olarak yazmayın.'}
      </p>
      {save.isError && (
        <p role="alert" className="text-sm text-red-600">
          {apiErrorMessage(save.error)}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary btn-sm" disabled={!(Number(amount) > 0) || save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? 'Kaydediliyor…' : opening ? 'Açılış borcunu kaydet' : 'Ödemeyi kaydet'}
        </button>
        <button className="btn-secondary btn-sm" onClick={onDone}>
          Vazgeç
        </button>
      </div>
    </div>
  );
}

function rowTitle(r: SupplierStatementRow): string {
  if (r.kind === 'opening') return 'Açılış borcu';
  if (r.kind === 'payment') return 'Ödeme';
  if (!r.onCredit) return 'Alım (borç yazılmadı)';
  return `Alım${r.dueDate ? ` · vade ${formatDate(r.dueDate)}` : ''}`;
}

const STEP = 30;

/** Tedarikçi ekstresi: alımlar, ödemeler, açılış borcu; her satırda kalan borç. */
export function SupplierStatement({ supplierId, canWrite, canDelete }: { supplierId: string; canWrite: boolean; canDelete: boolean }) {
  const qc = useQueryClient();
  const [opening, setOpening] = useState(false);
  const [shown, setShown] = useState(STEP);
  const { data: rows, isError } = useQuery({
    queryKey: ['supplier-accounts', 'statement', supplierId],
    queryFn: () => fetchSupplierStatement(supplierId),
  });
  const del = useMutation({
    mutationFn: (id: string) => deleteSupplierPayment(supplierId, id),
    onSuccess: () => {
      for (const k of SUPPLIER_DEBT_KEYS) void qc.invalidateQueries({ queryKey: [k] });
    },
  });
  if (isError) return <p role="alert" className="w-full text-sm text-red-600">Hesap yüklenemedi.</p>;
  if (!rows) return <SkeletonLines />;
  return (
    <div className="w-full space-y-2 border-t border-slate-200 pt-2 dark:border-slate-700">
      {opening ? (
        <SupplierEntryForm kind="opening" supplierId={supplierId} balances={[]} onDone={() => setOpening(false)} />
      ) : (
        canWrite && (
          <button className="btn-ghost btn-sm" onClick={() => setOpening(true)}>
            Açılış borcu yaz
          </button>
        )
      )}
      {del.isError && (
        <p role="alert" className="text-sm text-red-600">
          {apiErrorMessage(del.error)}
        </p>
      )}
      {!rows.length && <p className="text-sm text-slate-500">Bu tedarikçide henüz alım ya da ödeme yok.</p>}
      <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
        {rows.slice(0, shown).map((r) => (
          <li key={r.id} className="flex items-start justify-between gap-3 py-2">
            <div className="min-w-0">
              <p>
                <span className="tabular-nums text-slate-500">{formatDate(r.day)}</span> {rowTitle(r)}
              </p>
              {r.note && <p className="break-words text-xs text-slate-500">{r.note}</p>}
              {canDelete && r.kind !== 'purchase' && (
                <button
                  className="-ml-2 px-2 py-1.5 text-xs text-red-600 underline"
                  disabled={del.isPending}
                  onClick={async () => {
                    const what = r.kind === 'opening' ? 'açılış borcu' : 'ödeme';
                    if (await confirmDialog({ message: `${formatMoney(r.amount, r.currency)} ${what} silinsin mi? Kalan borç yeniden hesaplanır.`, confirmText: 'Sil', danger: true }))
                      del.mutate(r.id);
                  }}
                >
                  Sil
                </button>
              )}
            </div>
            <div className="shrink-0 text-right tabular-nums">
              <p className={r.kind === 'payment' ? 'font-medium text-emerald-700 dark:text-emerald-400' : 'font-medium'}>
                {r.kind === 'payment' ? '−' : ''}
                {formatMoney(r.amount, r.currency)}
              </p>
              <p className="text-xs text-slate-500">kalan {formatMoney(r.balance, r.currency)}</p>
            </div>
          </li>
        ))}
      </ul>
      {rows.length > shown && (
        <button className="btn-secondary btn-sm" onClick={() => setShown(shown + STEP)}>
          Daha eskileri göster ({rows.length - shown})
        </button>
      )}
    </div>
  );
}
