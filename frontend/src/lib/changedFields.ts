const norm = (v: unknown) => JSON.stringify(typeof v === 'string' ? v.trim() || null : (v ?? null));

/**
 * Formdan yalnız değişen alanlar (boş metin ile null aynı sayılır). Onaya giden bilgilerde bütün form gönderilmez:
 * onay beklerken form eski değerleri gösterir, dokunulmamış eski değer bekleyen değişikliği geri alırdı. Düzenleme
 * formlarında da öyle: form açıkken (ya da çevrimdışı kuyrukta beklerken) başkasının yaptığı değişiklik geri alınırdı.
 * `base` formun AÇILDIĞI andaki hali olmalıdır (liste tazelenince değişen kayıt değil).
 * `together`: yalnız birlikte anlamlı alanlar; biri değiştiyse grubun hepsi gider.
 */
export function changedFields<T extends object>(base: T, next: T, together: (keyof T)[][] = []): Partial<T> {
  const changed = new Set(Object.keys(next).filter((k) => norm(next[k as keyof T]) !== norm(base[k as keyof T])));
  for (const group of together) if (group.some((k) => changed.has(k as string))) group.forEach((k) => changed.add(k as string));
  return Object.fromEntries(Object.entries(next).filter(([k]) => changed.has(k))) as Partial<T>;
}
