import { ShopContext } from '../shop/shop-context';

/**
 * Belge kalemlerinin (teklif, satış, alış) girildikleri sıra. Kalemler tek işlemde aynı ana yazıldığı ve sorgular sıra
 * istemediği için veritabanı onları karışık (çoğu kez tersten) döndürebiliyordu. Kalemlere birer milisaniye arayla
 * oluşturulma zamanı verilir, okunurken ona göre dizilir.
 */
export function stampLines<T extends object>(lines: T[], base: Date = ShopContext.now()): (T & { createdAt: Date })[] {
  return lines.map((l, i) => Object.assign(l, { createdAt: new Date(base.getTime() + i) }));
}

/** Yerinde sıralar; zamanı aynı (eski kayıt) ya da seçilmemiş kalemlerin sırasına dokunmaz. */
export function sortLines(lines: { createdAt?: Date }[] | undefined): void {
  if (!Array.isArray(lines) || lines.length < 2) return;
  const at = (l: { createdAt?: Date }) => (l.createdAt ? new Date(l.createdAt).getTime() : 0);
  lines.sort((a, b) => at(a) - at(b));
}

/** Eski kayıt: aynı ana yazılmış kalemi var mı (sıra zamandan okunamaz). */
export function hasTiedLines(lines: { createdAt?: Date }[] | undefined): boolean {
  const times = (lines ?? []).map((l) => new Date(l.createdAt ?? 0).getTime());
  return new Set(times).size !== times.length;
}
