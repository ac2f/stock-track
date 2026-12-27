import { NumberInput } from '../../components/ui/NumberInput';

/** Alımda ödeme: borç yaz (vadesiyle) ya da peşin. Alım ve düzeltme formunda aynı. */
export function PaymentChoice({
  onCredit,
  term,
  onCreditChange,
  onTermChange,
}: {
  onCredit: boolean;
  term: string;
  onCreditChange: (v: boolean) => void;
  onTermChange: (v: string) => void;
}) {
  return (
    <>
      <label className="block min-w-0">
        <span className="label">Ödeme</span>
        <select className="input" value={onCredit ? 'credit' : 'cash'} onChange={(e) => onCreditChange(e.target.value === 'credit')}>
          <option value="credit">Borç yaz</option>
          <option value="cash">Peşin ödedim</option>
        </select>
      </label>
      {onCredit && (
        <label className="block min-w-0">
          <span className="label">Vade (gün, ops.)</span>
          <NumberInput
            className="input text-right tabular-nums"
            inputMode="numeric"
            min={0}
            max={720}
            step={1}
            placeholder="30"
            value={term}
            onChange={(e) => onTermChange(e.target.value)}
          />
        </label>
      )}
    </>
  );
}
