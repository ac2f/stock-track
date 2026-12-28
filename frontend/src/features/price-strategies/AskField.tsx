import type { AskedInput } from '../../api/priceStrategies.api';
import { NumberInput } from '../../components/ui/NumberInput';

type Value = string | number | boolean | null | undefined;

/** Sorulan bir girdi: sayı, seçenek listesi, evet/hayır ya da yazı. Boş bırakılan zorunlu değer 0 sayılmaz, sorulur. */
export function AskField({ ask, value, onChange, required = ask.required }: { ask: AskedInput; value: Value; onChange: (v: string | boolean | null) => void; required?: boolean }) {
  const fallback = ask.default === null || ask.default === undefined ? '' : ask.type === 'bool' ? (ask.default ? 'Evet' : 'Hayır') : String(ask.default).replace('.', ask.type === 'number' ? ',' : '.');
  const empty = fallback ? `varsayılan: ${fallback}` : required ? 'seçin' : '—';
  return (
    <label className="block min-w-0">
      <span className="label">
        {ask.label}
        {ask.unit && ` (${ask.unit})`}
        {required && (
          <span className="ml-0.5 text-red-500" aria-hidden>
            *
          </span>
        )}
      </span>
      {ask.type === 'number' ? (
        <NumberInput className="input" inputMode="decimal" placeholder={fallback ? empty : ''} value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)} />
      ) : ask.type === 'text' ? (
        <input className="input" maxLength={120} value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <select
          className="input"
          value={ask.type === 'bool' ? (value === true ? '1' : value === false ? '0' : '') : ((value as string) ?? '')}
          onChange={(e) => onChange(ask.type === 'bool' ? (e.target.value === '' ? null : e.target.value === '1') : e.target.value)}
        >
          <option value="">{empty}</option>
          {ask.type === 'bool' ? (
            <>
              <option value="1">Evet</option>
              <option value="0">Hayır</option>
            </>
          ) : (
            ask.options?.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))
          )}
        </select>
      )}
    </label>
  );
}
