import type { StatementDailyRow } from '../../api/customers.api';
import { formatMoney } from '../../lib/format';
import { balancesText, type Balances } from '../../lib/money';
import { dayTitle } from './StatementView';

const tone = (n: number) => (n > 0 ? 'text-red-600' : n < 0 ? 'text-emerald-700' : 'text-slate-500');

function Note({ children }: { children: string }) {
  return children ? <span className="block text-xs font-normal text-slate-500">{children}</span> : null;
}

/** Basit ekstre: gün başına yapılan iş, tahsilat ve gün sonu bakiyesi. PDF'i aynı satırlardan üretilir. */
export function StatementDaily({ rows, opening }: { rows: StatementDailyRow[]; opening?: Balances }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
      <table className="w-full text-xs tabular-nums sm:text-sm">
        <thead className="bg-slate-50 text-left text-xs text-slate-500 dark:bg-slate-900/40">
          <tr>
            <th className="px-1.5 py-2 font-medium sm:px-3">Gün</th>
            <th className="px-1.5 py-2 text-right font-medium">Yapılan iş</th>
            <th className="px-1.5 py-2 text-right font-medium">Tahsilat</th>
            <th className="px-1.5 py-2 text-right font-medium sm:px-3">Bakiye</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {opening !== undefined && (
            <tr className="italic text-slate-500">
              <td className="px-1.5 py-2 sm:px-3" colSpan={3}>
                Devir (önceki dönemden bakiye)
              </td>
              <td className="px-1.5 py-2 text-right sm:px-3">{balancesText(opening)}</td>
            </tr>
          )}
          {rows.map((r) => {
            return (
              <tr key={`${r.date}${r.currency ?? ''}`} className="align-top">
                <td className="px-1.5 py-2 font-medium sm:px-3">
                  <span className="whitespace-nowrap">{r.date.split('-').reverse().join('.')}</span>{' '}
                  <span className="hidden font-normal text-slate-500 sm:inline">{dayTitle(r.date).weekday}</span>
                </td>
                <td className="px-1.5 py-2 text-right">
                  {r.work ? formatMoney(r.work, r.currency) : '–'}
                  <Note>{r.workLabel}</Note>
                  <Note>{r.otherLabel && `${r.otherLabel} ${r.other > 0 ? '+' : ''}${formatMoney(r.other, r.currency)}`}</Note>
                </td>
                <td className="px-1.5 py-2 text-right text-emerald-700 dark:text-emerald-400">
                  {r.paid ? formatMoney(r.paid, r.currency) : '–'}
                  <Note>{r.paidLabel}</Note>
                  <Note>{r.discount ? `İndirim ${formatMoney(r.discount, r.currency)}` : ''}</Note>
                </td>
                <td className={`whitespace-nowrap px-1.5 py-2 text-right font-semibold sm:px-3 ${tone(r.balance)}`}>
                  {formatMoney(r.balance, r.currency)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
