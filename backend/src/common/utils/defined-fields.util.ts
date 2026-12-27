/**
 * Yalnız verilmiş (undefined olmayan) alanlar. Kayıt düzenlemede okunan satırın TAMAMI geri yazılmaz: arada başka bir
 * işlemin değiştirdiği bakiye ya da stok adedi eski değerine döner, defterle ayrışırdı.
 */
export function definedFields<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}
