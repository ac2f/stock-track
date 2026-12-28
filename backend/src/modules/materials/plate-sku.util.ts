import { BadRequestException, ConflictException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ShopContext } from '../../common/shop/shop-context';

/** Üretilen stok kodlarının eşitlemede taşındığı ad (ShopContext.noteKept / takeKept). */
const SKU_KEY = 'material_plates';

/** Bir girişte en çok kaç tabaka: her tabaka ayrı kayıttır; adet yerine okutulan bir barkod belleği tüketip sunucuyu kapatıyordu. */
export const MAX_SHEETS_PER_ENTRY = 5000;

export function assertSheetCount(count: number): void {
  if (count <= MAX_SHEETS_PER_ENTRY) return;
  throw new BadRequestException(
    `Bir girişte en çok ${MAX_SHEETS_PER_ENTRY.toLocaleString('tr-TR')} tabaka eklenebilir (yazılan: ${count.toLocaleString('tr-TR')}). Adedi kontrol edin.`,
  );
}

/** Stok kodu öneki: tür kodundan (büyük harf/rakam, en çok 10 karakter); yoksa "STK". */
export function skuPrefix(categoryCode?: string | null): string {
  const p = (categoryCode ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 10);
  return p || 'STK';
}

/** "PLEKSI" + 42 → "PLEKSI-000042". */
export function formatSku(prefix: string, n: number): string {
  return `${prefix}-${String(n).padStart(6, '0')}`;
}

/**
 * `count` adet stok kodunu TEK sayaç güncellemesiyle ayırır (işletme başına sıra; kodlar
 * `TÜR-000123` biçimindedir: kısa, okunur, tür/marka/renk/ebadı yeniden yazmaz — bunlar zaten kalemin
 * kendi alanlarındadır).
 *
 * Eskiden kod tür+marka+renk+kalınlık+ebattan üretilir ve benzersiz çıkana dek kalem başına
 * `findOne` döngüsüyle denenirdi (aynı özellikte N tabaka için O(N²) sorgu). Burada sayaç atomik
 * artar, çakışma (elle girilmiş/eski bir kod) tek sorguda denetlenir; çakışırsa sayaç zaten
 * ilerlediğinden yeni aralık alınır. Silinmiş kalemlerin kodları da dolu sayılır (benzersiz indeks
 * silinmişleri de kapsar).
 */
export async function allocatePlateSkus(
  manager: EntityManager,
  shopId: string,
  categoryCode: string | null | undefined,
  count: number,
): Promise<string[]> {
  if (count <= 0) return [];
  const prefix = skuPrefix(categoryCode);
  const takenOf = async (skus: string[]): Promise<Set<string>> => {
    if (!skus.length) return new Set();
    const rows: { sku: string }[] = await manager.query(
      `SELECT sku FROM material_plates WHERE shop_id = $1 AND sku = ANY($2::text[])`,
      [shopId, skus],
    );
    return new Set(rows.map((r) => r.sku));
  };

  // Yerel sunucudan aktarılan işlem: orada verilen (etikete basılmış olabilecek) kodlar burada boşsa korunur.
  const pattern = new RegExp(`^${prefix}-\\d{6,12}$`);
  const wanted = ShopContext.takeKept(SKU_KEY, count).map((s) => (pattern.test(s) ? s : ''));
  const busy = await takenOf(wanted.filter(Boolean));
  const kept = Array.from({ length: count }, (_, i) => (wanted[i] && !busy.has(wanted[i]) ? wanted[i] : null));
  const need = kept.filter((s) => s === null).length;
  const fresh = need ? await freshSkus(manager, shopId, prefix, need, kept.filter((s): s is string => !!s), takenOf) : [];
  const skus = kept.map((s) => s ?? fresh.shift()!);
  ShopContext.noteKept(SKU_KEY, skus);
  return skus;
}

async function freshSkus(
  manager: EntityManager,
  shopId: string,
  prefix: string,
  count: number,
  reserved: string[],
  takenOf: (skus: string[]) => Promise<Set<string>>,
): Promise<string[]> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const rows: { value: string }[] = await manager.query(
      `INSERT INTO shop_counters (shop_id, key, value) VALUES ($1, 'plate_sku', $2)
         ON CONFLICT (shop_id, key) DO UPDATE SET value = shop_counters.value + EXCLUDED.value
       RETURNING value`,
      [shopId, count],
    );
    const last = Number(rows[0].value);
    const skus = Array.from({ length: count }, (_, i) => formatSku(prefix, last - count + 1 + i));
    const taken = await takenOf(skus);
    if (!taken.size && !skus.some((s) => reserved.includes(s))) return skus;
    // Sayaç mevcut kodların gerisinde (yerel sunucuda sıfırdan başlar; merkezde yerelden gelen kodlar ileride olabilir):
    // teker teker denemek yerine bu türün en büyük kodunun ilerisine geçilir.
    const ahead = Math.max(0, ...reserved.map((s) => Number(s.slice(prefix.length + 1))));
    await manager.query(
      `UPDATE shop_counters SET value = GREATEST(value, $3::bigint, (
          SELECT COALESCE(MAX(CAST(SUBSTRING(sku FROM '([0-9]+)$') AS bigint)), 0)
            FROM material_plates WHERE shop_id = $1 AND sku ~ $2))
        WHERE shop_id = $1 AND key = 'plate_sku'`,
      [shopId, `^${prefix}-[0-9]{6,12}$`, ahead],
    );
  }
  throw new ConflictException('Stok kodu üretilemedi; lütfen tekrar deneyin.');
}
