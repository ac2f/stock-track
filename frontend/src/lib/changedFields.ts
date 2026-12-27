const norm = (v: unknown) => JSON.stringify(typeof v === 'string' ? v.trim() || null : (v ?? null));

/**
 * Formdan yalnız değişen alanlar (boş metin ile null aynı sayılır). Onaya giden bilgilerde bütün form gönderilmez:
 * onay beklerken form eski değerleri gösterir, dokunulmamış eski değer bekleyen değişikliği geri alırdı.
 */
export function changedFields<T extends object>(base: T, next: T): Partial<T> {
  return Object.fromEntries(Object.entries(next).filter(([k, v]) => norm(v) !== norm(base[k as keyof T]))) as Partial<T>;
}
