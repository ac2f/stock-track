import { useEffect, useRef, useState } from 'react';

/**
 * Listenin arama kutusu: yazma bitince (~300 ms) `commit` çağrılır. Arama dışarıdan değişirse (okutulan etiket, menü,
 * geri tuşu) kutu ona uyar; kutudaki eski yazı yeni aramayı silmez.
 */
export function useSearchBox(search: string | undefined, commit: (next: string | undefined) => void, ms = 300) {
  const [text, setText] = useState(search ?? '');
  const known = useRef(search ?? '');
  const cb = useRef(commit);
  cb.current = commit;
  useEffect(() => {
    if ((search ?? '') === known.current) return;
    known.current = search ?? '';
    setText(known.current);
  }, [search]);
  useEffect(() => {
    const next = text.trim();
    if (next === known.current) return;
    const t = window.setTimeout(() => {
      known.current = next;
      cb.current(next || undefined);
    }, ms);
    return () => window.clearTimeout(t);
  }, [text, ms]);
  return [text, setText] as const;
}
