import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ChangeEvent, type InputHTMLAttributes } from 'react';
import { editGrouped, groupText, normalizeNumber, numberProblem, numberText } from '../../lib/numberText';

/** Alıcılar yalnız `e.target.value` okur; değer her zaman noktalı sayı metnidir ("1250.5") ya da boştur. */
type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange' | 'defaultValue'> & {
  onChange: (e: { target: { value: string } }) => void;
  /** Tutar kutusu: yazarken binlik ayırıcı konur ("12.500,50"). */
  money?: boolean;
};

const same = (a: string, b: string) => a === b || (Number(a || 0) === Number(b || 0));

/**
 * Sayı kutusu: `<input type="number">` yerine. Tarayıcının dili ne olursa olsun Türkçe yazımı anlar (lib/numberText).
 * Yazarken metne dokunmaz (`money` dışında); kutudan çıkınca anladığı sayıyı gösterir ("1.250" → "1250").
 */
export const NumberInput = forwardRef<HTMLInputElement, Props>(function NumberInput(
  { value, onChange, onBlur, onKeyDown, min, max, step, inputMode, money = false, ...rest },
  outer,
) {
  const ref = useRef<HTMLInputElement>(null);
  useImperativeHandle(outer, () => ref.current!);
  // Yalnız yazılırken dolu: üst bileşen değeri değiştirirse (hazır tutar, temizleme) yazılan bırakılır.
  const [typed, setTyped] = useState<string | null>(null);
  const given = value === null || value === undefined ? '' : String(value);
  const typedValue = typed === null ? null : (normalizeNumber(typed) ?? '');
  const shown = typed !== null && typedValue !== null && same(typedValue, given) ? typed : money ? groupText(numberText(given)) : numberText(given);
  const problem = numberProblem(typedValue !== null && shown === typed ? typedValue : given, { min, max, step });
  useEffect(() => ref.current?.setCustomValidity(problem), [problem]);

  // Ayırıcı eklenince imleç, solundaki rakam sayısı aynı kalacak yere konur.
  const caret = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (caret.current === null || !el) return;
    let left = caret.current;
    let at = 0;
    while (left > 0 && at < el.value.length) if (el.value[at++] !== '.') left--;
    caret.current = null;
    el.setSelectionRange(at, at);
  });

  const emit = (raw: string, at?: number | null) => {
    const text = money ? editGrouped(shown, raw) : raw;
    const n = normalizeNumber(text);
    if (n === null) return; // harf ya da ikinci virgül yazılamaz
    if (at != null && at < raw.length && text.includes('.')) caret.current = raw.slice(0, at).replace(/\./g, '').length;
    setTyped(text);
    onChange({ target: { value: n } });
  };

  return (
    <input
      {...rest}
      ref={ref}
      type="text"
      inputMode={inputMode ?? 'decimal'}
      autoComplete={rest.autoComplete ?? 'off'}
      value={shown}
      onChange={(e: ChangeEvent<HTMLInputElement>) => emit(e.target.value, money ? e.target.selectionStart : null)}
      onBlur={(e) => {
        setTyped(null);
        onBlur?.(e);
      }}
      onKeyDown={(e) => {
        if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.altKey && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          const by = step === undefined || step === 'any' ? 1 : Number(step) || 1;
          let n = Number(((Number(normalizeNumber(shown) || 0) || 0) + (e.key === 'ArrowUp' ? by : -by)).toFixed(6));
          if (min !== undefined && min !== '') n = Math.max(n, Number(min));
          if (max !== undefined && max !== '') n = Math.min(n, Number(max));
          emit(money ? groupText(numberText(n)) : numberText(n));
        }
        onKeyDown?.(e);
      }}
    />
  );
});
