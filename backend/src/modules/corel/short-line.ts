/** Runner'dan gelen metnin saklanan hâli: ilk satır, en çok `max` harf. Ayrıntı runner ekranındadır. */
export function shortLine(text: string | null | undefined, max = 160): string | null {
  const s = (text ?? '').trim().split(/\r?\n/)[0].trim();
  return s ? (s.length > max ? `${s.slice(0, max - 1)}…` : s) : null;
}
