import { useEffect } from 'react';

/** Tohumun kimliği: içerik aynıysa aynıdır. `undefined`/`null` → veri henüz yok. */
export const seedKey = (seed: unknown): string | null => (seed == null ? null : JSON.stringify(seed));

/**
 * Sunucudan gelen değerlerle form doldurur; yalnız FORMA GİREN değerler değişince yeniden doldurur.
 * Etkiyi bütün yanıta bağlamak yanlıştır: aynı ekranda başka bir şey kaydedilince (fotoğraf, telefon,
 * bir anahtar) yanıt nesnesi yenilenir ve yazılıp henüz kaydedilmemiş bilgi sessizce silinir.
 */
export function useSeed<T>(seed: T | null | undefined, fill: (seed: T) => void): void {
  const key = seedKey(seed);
  useEffect(() => {
    if (key !== null) fill(seed as T);
    // `fill` her çizimde yenidir; içeriği yalnız tohum belirler.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
