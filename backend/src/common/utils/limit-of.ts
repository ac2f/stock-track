/** Adresteki `limit`: bozuk ya da boşsa varsayılan, büyükse üst sınır (NaN sorguyu 500 ile düşürüyordu). */
export function limitOf(raw: unknown, fallback: number, max: number): number {
  const n = Math.floor(Number(raw));
  return raw != null && raw !== '' && Number.isFinite(n) && n >= 1 ? Math.min(n, max) : fallback;
}
