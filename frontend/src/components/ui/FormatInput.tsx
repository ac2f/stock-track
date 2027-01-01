import { useLayoutEffect, useRef, useState, type FocusEvent, type InputHTMLAttributes } from 'react';
import { formatText, textProblem, type TextKind } from '../../lib/textFormat';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> & {
  kind: TextKind;
  value: string;
  onChange: (e: { target: { value: string } }) => void;
};

const MODES: Partial<Record<TextKind, InputHTMLAttributes<HTMLInputElement>>> = {
  phone: { type: 'tel', inputMode: 'tel', placeholder: '0532 123 45 67' },
  email: { type: 'email', inputMode: 'email', autoCapitalize: 'none', spellCheck: false },
  iban: { autoCapitalize: 'characters', spellCheck: false, autoComplete: 'off' },
  tax: { inputMode: 'numeric', autoComplete: 'off' },
  plate: { autoCapitalize: 'characters', autoComplete: 'off' },
  website: { inputMode: 'url', autoCapitalize: 'none', spellCheck: false },
};

/**
 * Yazılanı kutudan çıkınca tek biçime çevirir (lib/textFormat); hatalı değeri form gönderilirken söyler.
 * Yazarken metne dokunmaz. Sunucu aynı kuralları uygular.
 */
export function FormatInput({ kind, value, onChange, onBlur, ...rest }: Props) {
  const problem = textProblem(kind, formatText(kind, value));
  const ref = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => ref.current?.setCustomValidity(problem ?? ''), [problem]);
  // Hata yazarken değil, kutudan çıkınca gösterilir.
  const [left, setLeft] = useState(false);
  const shown = left ? problem : null;
  return (
    <input
      {...MODES[kind]}
      {...rest}
      ref={ref}
      title={shown ?? rest.title}
      aria-invalid={shown ? true : undefined}
      value={value}
      onChange={(e) => {
        setLeft(false);
        onChange(e);
      }}
      onBlur={(e: FocusEvent<HTMLInputElement>) => {
        setLeft(true);
        const next = formatText(kind, e.target.value);
        if (next !== value) onChange({ target: { value: next } });
        onBlur?.(e);
      }}
    />
  );
}
