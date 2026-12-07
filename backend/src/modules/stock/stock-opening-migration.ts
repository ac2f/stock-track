import { Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ShopContext } from '../../common/shop/shop-context';

const logger = new Logger('StockOpeningMigration');

/**
 * Hareket defteri eklenmeden önceki stoklar için "açılış devri" satırı yazar: her (kalem, depo, sahip)
 * seviyesinde bakiye ile hareket toplamı arasındaki fark kadar ilk giriş. Böylece "bakiye = hareket toplamı"
 * eski verilerde de tutar. Her açılışta çalışır; fark kalmadıysa hiçbir şey yazmaz (tekrarı zararsız).
 */
export async function backfillStockOpening(dataSource: DataSource): Promise<number> {
  return ShopContext.unscoped(async () => {
    const rows: unknown[] = await dataSource.query(
      `INSERT INTO stock_movements
         (id, shop_id, plate_id, warehouse_id, owner_customer_id, type, quantity, balance_after, unit, note,
          created_at, updated_at)
       SELECT gen_random_uuid(), sl.shop_id, sl.plate_id, sl.warehouse_id, sl.owner_customer_id, 'initial',
              sl.quantity - COALESCE(m.total, 0), sl.quantity, p.unit_of_measure,
              'Açılış devri (hareket defteri öncesi stok)', now(), now()
         FROM stock_levels sl
         JOIN material_plates p ON p.id = sl.plate_id AND p.deleted_at IS NULL
         LEFT JOIN LATERAL (
              SELECT SUM(x.quantity) AS total FROM stock_movements x
               WHERE x.plate_id = sl.plate_id AND x.warehouse_id = sl.warehouse_id
                 AND x.owner_customer_id IS NOT DISTINCT FROM sl.owner_customer_id
                 AND x.deleted_at IS NULL) m ON true
        WHERE sl.deleted_at IS NULL AND sl.shop_id IS NOT NULL
          AND sl.quantity <> COALESCE(m.total, 0)
       RETURNING id`,
    );
    if (rows.length) logger.log(`${rows.length} stok seviyesi için açılış devri yazıldı.`);
    return rows.length;
  });
}
