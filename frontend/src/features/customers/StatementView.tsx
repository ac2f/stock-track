import type { ReactNode } from 'react';
import type { CustomerLedgerEntry } from '../../types';
import type {
  CustomerStatement,
  StatementBlock,
  StatementDay,
  StatementEntryDetail,
  StatementLine,
} from '../../api/customers.api';
import { formatMoney } from '../../lib/format';
import { balancesOf, balancesText, debtSign, isForeign, LEDGER_CURRENCY, type Balances } from '../../lib/money';

/**
 * Cari ekstresi: gün → teklif / teklifsiz satış grubu → malzeme türü → kalem.
 * Yazdırılan / indirilen ekstre (PDF, CSV) aynı yapıyı arka uçtan alır.
 */

/** Miktar dört haneye kadar: küçük parçada 0,0165 m² "0,02" görünürse ölçü × fiyat tutara çıkmaz. */
const qty = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 4 });
const dayFmt = new Intl.DateTimeFormat('tr-TR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const weekdayFmt = new Intl.DateTimeFormat('tr-TR', { weekday: 'long', timeZone: 'UTC' });

export function dayTitle(date: string): { day: string; weekday: string } {
  const d = new Date(`${date}T00:00:00Z`);
  return { day: dayFmt.format(d), weekday: weekdayFmt.format(d) };
}

function tone(balance: number): string {
  if (balance > 0) return 'text-red-600';
  if (balance < 0) return 'text-emerald-700';
  return 'text-slate-500';
}

/** Arka uç gruplu görünüm göndermediyse (eski sürüm) her hareket kendi satırında. */
export function fallbackDays(entries: CustomerLedgerEntry[]): StatementDay[] {
  const days: StatementDay[] = [];
  const running: Balances = {};
  for (const e of entries) {
    const date = new Date(e.occurredAt).toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
    let day = days[days.length - 1];
    if (!day || day.date !== date) {
      day = { date, balances: {}, blocks: [] };
      days.push(day);
    }
    const amount = Number(e.amount);
    const debit = e.entryType === 'debit' ? amount : 0;
    const credit = e.entryType === 'credit' ? amount : 0;
    const currency = e.currency ?? LEDGER_CURRENCY;
    running[currency] = Number(e.balanceAfter);
    day.balances = Object.fromEntries(Object.entries(running).filter(([, v]) => v !== 0));
    day.blocks.push({
      kind: 'entry',
      entryIds: [e.id],
      currency,
      debit,
      credit,
      balanceAfter: Number(e.balanceAfter),
      groups: [],
    });
  }
  return days;
}

/** "Satış (Teklif TKF-1 → satış): A; B" → başlık + kalemler (ayrıntısı olmayan eski hareket). */
export function splitLegacy(desc: string): { head: string; items: string[] } {
  const m = /^([^:]{1,80}):\s*([\s\S]+)$/.exec(desc.trim());
  if (!m) return { head: desc.trim(), items: [] };
  const items = m[2]
    .split(/;\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return items.length > 1 ? { head: m[1].trim(), items } : { head: desc.trim(), items: [] };
}

function Line({ line }: { line: StatementLine }) {
  const processing = line.kind === 'processing';
  const adjust = line.kind === 'adjust';
  return (
    <li className="flex items-baseline gap-3 py-1">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          {processing && (
            <span className="font-medium text-blue-700 dark:text-blue-300">⚙ {line.title}</span>
          )}
          {!processing && !adjust && (
            <span className="font-medium text-amber-700 dark:text-amber-300">▦ Malzeme</span>
          )}
          {adjust && <span className="italic text-slate-500">{line.title}</span>}
          {line.detail && (
            <span className="font-medium text-slate-800 dark:text-slate-100">{line.detail}</span>
          )}
          {line.size && (
            <span className="rounded bg-slate-100 px-1.5 py-px text-xs tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              {line.size} mm
            </span>
          )}
          {line.pieces ? (
            <span className="text-xs text-slate-500">{qty.format(line.pieces)} adet</span>
          ) : null}
          {!line.detail && !processing && !adjust && (
            <span className="text-slate-600">{line.group}</span>
          )}
        </div>
        {line.measure != null && line.unit ? (
          <div className="text-xs tabular-nums text-slate-500 sm:hidden">
            {qty.format(line.measure)} {line.unit}
            {line.unitPrice != null ? ` × ${formatMoney(line.unitPrice, line.currency, 4)}` : ''}
          </div>
        ) : null}
        {line.note && <div className="text-xs italic text-slate-400">{line.note}</div>}
      </div>
      {line.measure != null && line.unit ? (
        <span className="hidden whitespace-nowrap text-xs tabular-nums text-slate-500 sm:inline">
          {qty.format(line.measure)} {line.unit}
          {line.unitPrice != null ? ` × ${formatMoney(line.unitPrice, line.currency, 4)}` : ''}
        </span>
      ) : null}
      <span className="w-24 shrink-0 whitespace-nowrap text-right tabular-nums text-slate-700 dark:text-slate-200">
        {formatMoney(line.amount, line.currency)}
      </span>
    </li>
  );
}

function GroupedBlock({
  block,
  entries,
  details,
  labels,
}: {
  block: StatementBlock;
  entries: Map<string, CustomerLedgerEntry>;
  details: Record<string, StatementEntryDetail>;
  labels: Record<string, string>;
}) {
  const notes = [
    ...new Set(block.entryIds.map((id) => details[id]?.label).filter((x): x is string => !!x)),
  ];
  const kinds = new Set(block.entryIds.map((id) => entries.get(id)?.sourceType));
  const quote = block.quote;
  return (
    <div
      className={`overflow-hidden rounded-xl border ${
        quote
          ? 'border-blue-200 dark:border-blue-900/60'
          : 'border-slate-200 dark:border-slate-700'
      }`}
    >
      <div
        className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2 text-sm ${
          quote ? 'bg-blue-50 dark:bg-blue-950/40' : 'bg-slate-50 dark:bg-slate-900/40'
        }`}
      >
        <div className="min-w-0">
          {quote ? (
            <>
              <span className="badge mr-2 bg-blue-100 text-blue-800">Teklif</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {quote.quoteNo}
              </span>
              <span className="ml-2 text-xs text-slate-600 dark:text-slate-300">
                Teklif toplamı{' '}
                <b className="tabular-nums">{formatMoney(quote.total, quote.currency)}</b>
              </span>
            </>
          ) : (
            <span className="font-semibold text-slate-800 dark:text-slate-100">
              {kinds.size === 1 ? labels[[...kinds][0] ?? ''] ?? 'Satış' : 'Satış ve işlemeler'}
            </span>
          )}
          {notes.length > 0 && (
            <span className="ml-2 text-xs text-slate-500">{notes.join(' · ')}</span>
          )}
        </div>
        <div className="text-right">
          <span className="font-semibold tabular-nums text-red-600">
            Borç {formatMoney(block.debit, block.currency)}
          </span>
        </div>
      </div>
      <div className="divide-y divide-slate-100 px-3 dark:divide-slate-800">
        {block.groups.map((g) => (
          <div key={g.group} className="py-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              {g.group}
            </div>
            <ul className="pl-2 text-sm">
              {g.lines.map((l, i) => (
                <Line key={i} line={l} />
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

function EntryRow({
  entry,
  labels,
  badges,
  action,
  multi,
}: {
  /** Ekstrede birden çok birim var: satırda o birimin kalan bakiyesi de yazılır. */
  multi: boolean;
  entry: CustomerLedgerEntry;
  labels: Record<string, string>;
  badges: Record<string, string>;
  action?: ReactNode;
}) {
  const legacy =
    entry.description && (entry.sourceType === 'sale' || entry.sourceType === 'processing')
      ? splitLegacy(entry.description)
      : null;
  const debit = entry.entryType === 'debit';
  return (
    <div className="flex items-start gap-2 rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700">
      <span className={`badge mt-0.5 ${badges[entry.sourceType] ?? 'bg-slate-100 text-slate-700'}`}>
        {labels[entry.sourceType] ?? entry.sourceType}
      </span>
      <div className="min-w-0 flex-1 text-sm">
        {legacy ? (
          <>
            <div className="text-slate-700 dark:text-slate-200">{legacy.head}</div>
            {legacy.items.length > 0 && (
              <ul className="mt-0.5 space-y-0.5 text-xs text-slate-500">
                {legacy.items.map((it, i) => (
                  <li key={i}>· {it}</li>
                ))}
              </ul>
            )}
          </>
        ) : entry.description ? (
          <span className="break-words text-slate-600 dark:text-slate-300">
            {/* Rozet zaten "Teklif" der. */}
            {entry.sourceType === 'quote' ? entry.description.replace(/^Teklif /, '') : entry.description}
          </span>
        ) : null}
      </div>
      <span
        className={`whitespace-nowrap text-sm font-semibold tabular-nums ${
          debit ? 'text-red-600' : 'text-emerald-700'
        }`}
      >
        {debit ? 'Borç' : 'Ödeme'} {formatMoney(entry.amount, entry.currency)}
        {multi && <span className="block text-right text-xs font-normal text-slate-500">{formatMoney(entry.balanceAfter, entry.currency)}</span>}
      </span>
      {action}
    </div>
  );
}

export function StatementView({
  statement,
  labels,
  badges,
  renderAction,
}: {
  statement: CustomerStatement;
  labels: Record<string, string>;
  badges: Record<string, string>;
  /** Hareket satırının sağındaki işlem (ör. "Geri al"). */
  renderAction?: (entry: CustomerLedgerEntry) => ReactNode;
}) {
  const entries = new Map(statement.entries.map((e) => [e.id, e]));
  const details = statement.details ?? {};
  const days = statement.days ?? fallbackDays(statement.entries);
  const multi = isForeign(Object.fromEntries(statement.entries.map((e) => [e.currency ?? LEDGER_CURRENCY, 1])));
  const opening = statement.opening ?? balancesOf({ currentBalance: statement.openingBalance });
  return (
    <div className="space-y-4">
      {statement.hasEarlier && (
        <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm italic text-slate-500 dark:bg-slate-900/30">
          <span>Devir (önceki dönemden bakiye)</span>
          <span className={`font-semibold not-italic tabular-nums ${tone(debtSign(opening))}`}>
            {balancesText(opening)}
          </span>
        </div>
      )}
      {days.map((day) => {
        const t = dayTitle(day.date);
        return (
          <section key={day.date} className="space-y-2">
            <header className="flex items-center justify-between rounded-lg bg-slate-100 px-3 py-1.5 text-xs dark:bg-slate-800/60">
              <span>
                <b className="text-slate-800 dark:text-slate-100">{t.day}</b>{' '}
                <span className="text-slate-500">{t.weekday}</span>
              </span>
              <span className="text-slate-500">
                Gün sonu bakiye{' '}
                <b className={`tabular-nums ${tone(debtSign(day.balances))}`}>
                  {balancesText(day.balances)}
                </b>
              </span>
            </header>
            {day.blocks.map((b) => {
              if (b.kind === 'entry') {
                const e = entries.get(b.entryIds[0]);
                return e ? (
                  <EntryRow
                    multi={multi}
                    key={e.id}
                    entry={e}
                    labels={labels}
                    badges={badges}
                    action={renderAction?.(e)}
                  />
                ) : null;
              }
              return (
                <GroupedBlock
                  key={b.entryIds.join('-')}
                  block={b}
                  entries={entries}
                  details={details}
                  labels={labels}
                />
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
