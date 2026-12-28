import type { DataSource, EntityManager } from 'typeorm';
import { inOrder } from '../utils/in-order';
import { ShopContext } from './shop-context';

/**
 * Birden çok stok kalemine ya da müşteriye dokunan veritabanı işlemi: aynı işletmeninkiler sırayla yürür, başka işletme
 * beklemez. Aynı kalemleri farklı sırayla kilitleyen iki işlem (iki teklif dönüştürme, satış ile alım) birbirini
 * bekliyor, veritabanı birini "deadlock" ile düşürüyor, kullanıcı "Beklenmeyen bir hata" görüyordu.
 *
 * Sıra bu süreçte, bağlantı AÇILMADAN beklenir (bekleyenler bağlantı havuzunu tüketmesin); başka süreçlere karşı ayrıca
 * veritabanı kilidi alınır. İç içe çağrılmaz. İki işletmeli işlemde (`shopIds`) sıra hep aynıdır.
 */
export function stockTransaction<T>(
  dataSource: DataSource,
  fn: (manager: EntityManager) => Promise<T>,
  ...shopIds: string[]
): Promise<T> {
  // İşletme seçili değilse (süzgeçsiz yönetim kodu) sıra yoktur; satır kilitleri yine korur.
  const own = ShopContext.shopId();
  const ids = shopIds.length ? shopIds : own ? [own] : [];
  const keys = [...new Set(ids)].sort().map((id) => `shop-stock:${id}`);
  const run = () =>
    dataSource.transaction(async (manager) => {
      for (const key of keys) await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [key]);
      return fn(manager);
    });
  return keys.reduceRight<() => Promise<T>>((next, key) => () => inOrder(key, next), run)();
}
