/**
 * Kayıt bitince yalnız KAYDEDİLEN formu kapatır. Yavaş ağda kayıt sürerken başka bir satırın düzenlemesi
 * açılabilir; koşulsuz kapatmak o formu, içine yazılanlarla birlikte siliyordu.
 */
export function closeSaved<T>(keyOf: (open: T) => unknown, savedKey: unknown) {
  return (open: T | null): T | null => (open !== null && keyOf(open) === savedKey ? null : open);
}

/** Gönderilen kalemler listeden düşer; gönderim sürerken eklenenler kalır. */
export function withoutSent<T>(list: T[], sent: readonly T[], keyOf: (x: T) => unknown = (x) => x): T[] {
  const gone = new Set(sent.map(keyOf));
  return list.filter((x) => !gone.has(keyOf(x)));
}
