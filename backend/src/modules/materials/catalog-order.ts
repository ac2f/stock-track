import { ShopContext } from '../../common/shop/shop-context';
import { inOrder } from '../../common/utils/in-order';

/**
 * Kataloğa ekleme (tür, marka, renk, ebat, kalınlık, ürün türü) işletme başına sırayla yürür: "aynısı var mı" bakışı üst
 * üste binince çift tıklama ya da iki kişi aynı kaydın kopyalarını açıyordu. İç içe çağrılmaz (kendini bekler): stok
 * girişi sırayı kendisi alır ve `findOrCreate…` yollarını kullanır; `create` yalnız dışarıdan çağrılır.
 */
export function catalogInOrder<T>(fn: () => Promise<T>): Promise<T> {
  return inOrder(`katalog:${ShopContext.shopId() ?? '-'}`, fn);
}
