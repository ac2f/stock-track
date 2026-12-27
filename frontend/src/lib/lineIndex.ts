/**
 * Teklif kalemleri sıra numarasıyla tutulur. Kalem silinince, geri alınınca ya da sürüklenince açık panelin
 * numarası da kaymalıdır; yoksa panel başka kaleme bağlanır.
 */
export function indexAfterRemove(open: number | null, removed: number): number | null {
  if (open === null || open === removed) return null;
  return open > removed ? open - 1 : open;
}

export function indexAfterInsert(open: number | null, at: number): number | null {
  return open !== null && open >= at ? open + 1 : open;
}

/** `ids`: yeni sıradaki kalemlerin eski numaraları. */
export function indexAfterReorder(open: number | null, ids: string[]): number | null {
  if (open === null) return null;
  const at = ids.indexOf(String(open));
  return at < 0 ? null : at;
}
