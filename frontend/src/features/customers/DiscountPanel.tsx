import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { applyCustomerDiscount } from '../../api/customers.api';
import { Can } from '../../components/Can';
import { NumberInput } from '../../components/ui/NumberInput';
import { discountOf, roundingOptions, type DiscountMode } from '../../lib/discount';
import { formatMoney, todayIso } from '../../lib/format';
import { LEDGER_CURRENCY, sortCurrencies, type Balances } from '../../lib/money';
import { apiErrorMessage } from '../../lib/toast';

const MODES: { key: DiscountMode; label: string; field: string }[] = [
  { key: 'amount', label: 'Tutar', field: 'İndirim tutarı' },
  { key: 'percent', label: 'Yüzde', field: 'Borcun yüzde kaçı' },
  { key: 'target', label: 'Şu tutara indir', field: 'Yeni borç' },
];

interface Props {
  customerId: string;
  /** Müşterinin güncel bakiyeleri; hiçbir birimde borcu yoksa düğme çıkmaz. */
  balances: Balances;
  /** Verilirse indirimden sonra "Ekstreyi aç" düğmesi çıkar. */
  onOpenStatement?: () => void;
  /** Artınca panel açılır ve görünür alana gelir. */
  openSignal?: number;
}

/** Cariye doğrudan indirim: tahsilat ya da alacak girmeden borcu düşürür, ekstrede "İndirim" yazar. */
export function DiscountPanel({ customerId, balances, onOpenStatement, openSignal = 0 }: Props) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!openSignal) return;
    setOpen(true);
    requestAnimationFrame(() => root.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  }, [openSignal]);
  // İndirim tek birimdeki borçtan düşer; borç birden çok birimdeyse seçilir.
  const debts = sortCurrencies(Object.keys(balances).filter((c) => balances[c] > 0));
  const [picked, setPicked] = useState('');
  const currency = debts.includes(picked) ? picked : (debts[0] ?? LEDGER_CURRENCY);
  const balance = balances[currency] ?? 0;
  const [mode, setMode] = useState<DiscountMode>('amount');
  const [value, setValue] = useState('');
  // Küsurat düğmesiyle seçilen indirim; elle yazılınca bırakılır.
  const [rounded, setRounded] = useState(false);
  const [date, setDate] = useState(todayIso());
  const [note, setNote] = useState('');
  const { discount, error } = discountOf(mode, value, balance);
  const reset = () => {
    setValue('');
    setNote('');
    setRounded(false);
    setMode('amount');
    setDate(todayIso());
  };
  const mut = useMutation({
    mutationFn: (amount: number) =>
      applyCustomerDiscount(customerId, {
        amount,
        currency,
        expectedBalance: balance,
        description: note.trim() || (rounded ? 'Küsurat indirimi' : undefined),
        // Bugünse saati sunucu yazar: ekstrede aynı günün öteki hareketlerinden sonra gelir.
        occurredAt: date && date !== todayIso() ? date : undefined,
      }),
    onSuccess: () => {
      reset();
      setOpen(false);
    },
    onSettled: () => {
      for (const k of ['ledger', 'customers', 'payments', 'dashboard', 'aging', 'profit-analysis'])
        void qc.invalidateQueries({ queryKey: [k] });
    },
  });

  if (balance <= 0 && !mut.isSuccess) return null;
  const options = roundingOptions(balance);
  return (
    <Can module="payments" level="write">
      <div ref={root} className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          {balance > 0 && (
            <button
              type="button"
              className="btn-secondary btn-sm"
              aria-expanded={open}
              onClick={() => {
                mut.reset();
                setOpen(!open);
              }}
            >
              {open ? 'İndirimi kapat' : '✂️ İndirim yap'}
            </button>
          )}
          {mut.isSuccess && !open && onOpenStatement && (
            <span className="flex flex-wrap items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400" role="status">
              İndirim yazıldı.
              <button type="button" className="btn-secondary btn-sm" onClick={onOpenStatement}>
                📄 Ekstreyi aç
              </button>
            </span>
          )}
        </div>
        {open && balance > 0 && (
          <div className="space-y-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
            {debts.length > 1 && (
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="İndirimin düşeceği borç">
                {debts.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={c === currency}
                    className={`${c === currency ? 'btn-primary' : 'btn-secondary'} btn-sm`}
                    onClick={() => {
                      setPicked(c);
                      setValue('');
                      setRounded(false);
                    }}
                  >
                    {formatMoney(balances[c], c)} borçtan
                  </button>
                ))}
              </div>
            )}
            {options.length > 0 && (
              <div>
                <span className="label">Küsuratı sil</span>
                <div className="flex flex-wrap gap-2">
                  {options.map((o) => (
                    <button
                      key={o.label}
                      type="button"
                      aria-pressed={rounded && discount === o.discount}
                      className={`${rounded && discount === o.discount ? 'btn-primary' : 'btn-secondary'} btn-sm`}
                      onClick={() => {
                        setMode('target');
                        setValue(String(o.target));
                        setRounded(true);
                      }}
                    >
                      {o.label}: {formatMoney(o.target, currency)}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="flex flex-wrap gap-2" role="group" aria-label="İndirim türü">
              {MODES.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  aria-pressed={mode === m.key}
                  className={`${mode === m.key ? 'btn-primary' : 'btn-secondary'} btn-sm`}
                  onClick={() => {
                    setMode(m.key);
                    setValue('');
                    setRounded(false);
                  }}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <label className="block min-w-0">
                <span className="label">{MODES.find((m) => m.key === mode)!.field}</span>
                <NumberInput
                  className="input"
                  inputMode="decimal"
                  min={0}
                  placeholder={mode === 'percent' ? '5' : '0,00'}
                  value={value}
                  onChange={(e) => {
                    setValue(e.target.value);
                    setRounded(false);
                  }}
                />
              </label>
              <label className="block min-w-0">
                <span className="label">Tarih</span>
                <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </label>
              <label className="block min-w-0">
                <span className="label">Not (ekstrede görünür)</span>
                <input className="input" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
              </label>
            </div>
            {error && <p className="text-sm text-red-600">{error}</p>}
            {discount != null && (
              <p className="text-sm" aria-live="polite">
                Borç {formatMoney(balance, currency)} → <b>{formatMoney((Math.round(balance * 100) - Math.round(discount * 100)) / 100, currency)}</b>, indirim{' '}
                {formatMoney(discount, currency)}
              </p>
            )}
            {mut.isError && (
              <p role="alert" className="text-sm text-red-600">
                {apiErrorMessage(mut.error)}
              </p>
            )}
            <button
              type="button"
              className="btn-primary"
              disabled={discount == null || mut.isPending}
              onClick={() => discount != null && mut.mutate(discount)}
            >
              {mut.isPending ? 'Yazılıyor…' : 'İndirimi yaz'}
            </button>
          </div>
        )}
      </div>
    </Can>
  );
}
