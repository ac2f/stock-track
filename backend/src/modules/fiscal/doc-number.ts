import { EntityManager } from 'typeorm';
import { ShopContext } from '../../common/shop/shop-context';
import { trDay } from '../../common/utils/tr-day.util';

export interface DocNoKind {
  /** Belgenin tablosu (yeniden oynatmada istenen numara bu adla gelir). */
  table: 'quotes' | 'sales' | 'purchase_orders';
  /** Numara sütunu. */
  column: 'quote_no' | 'doc_no';
  /** TKF | SAT | ALS */
  prefix: string;
  /** Sıra hane sayısı (TKF-2026-0001 → 4; SAT-2026-000123 → 6). */
  pad: number;
}

export const DOC_KINDS = {
  quote: { table: 'quotes', column: 'quote_no', prefix: 'TKF', pad: 4 },
  sale: { table: 'sales', column: 'doc_no', prefix: 'SAT', pad: 6 },
  purchase: {
    table: 'purchase_orders',
    column: 'doc_no',
    prefix: 'ALS',
    pad: 6,
  },
} as const satisfies Record<string, DocNoKind>;

export function formatDocNo(prefix: string, year: number, seq: number, pad: number): string {
  return `${prefix}-${year}-${String(seq).padStart(pad, '0')}`;
}

/**
 * İşletme başına YILLIK sıralı belge numarası (docs/MALI.md § Belge numarası).
 *
 * Sıra `shop_counters` üzerinde tek atomik `INSERT … ON CONFLICT DO UPDATE` ile artar; satırı güncelleyen
 * işlem bitene dek diğerleri bekler → eşzamanlı iki belge aynı numarayı alamaz. Sayaç çağıranın
 * transaction'ındadır: işlem geri alınırsa numara da geri döner (boşluk kalmaz).
 * `GREATEST(sayaç + 1, mevcut en büyük + 1)`: sayaç yoksa/geri kalmışsa (eski kayıtlar, yerel sunucudan
 * gelen numaralar) kendiliğinden mevcut numaraların ilerisinden başlar; eski kayıtlara dokunulmaz.
 * Yerel sunucudan yeniden oynatmada replikanın verdiği numara, merkezde boşsa korunur.
 */
export async function allocateDocNo(manager: EntityManager, kind: DocNoKind, at?: Date): Promise<string> {
  const shopId = ShopContext.requireShopId();
  const year = Number(trDay(at ?? ShopContext.now()).slice(0, 4));
  const head = `${kind.prefix}-${year}-`;

  const preferred = ShopContext.preferredDocNo(kind.table);
  if (preferred && new RegExp(`^${kind.prefix}-\\d{4}-\\d{4,}$`).test(preferred)) {
    const taken: unknown[] = await manager.query(
      `SELECT 1 FROM "${kind.table}" WHERE shop_id = $1 AND "${kind.column}" = $2`,
      [shopId, preferred],
    );
    if (!taken.length) return preferred;
  }

  const rows: { max: string | null }[] = await manager.query(
    `SELECT MAX(CAST(SUBSTRING("${kind.column}" FROM '^${head}([0-9]+)$') AS bigint)) AS max
       FROM "${kind.table}" WHERE shop_id = $1 AND "${kind.column}" LIKE $2`,
    [shopId, `${head}%`],
  );
  const seed = Number(rows[0]?.max ?? 0) + 1;
  const res: { value: string }[] = await manager.query(
    `INSERT INTO shop_counters (shop_id, key, value) VALUES ($1, $2, $3)
       ON CONFLICT (shop_id, key) DO UPDATE SET value = GREATEST(shop_counters.value + 1, EXCLUDED.value)
     RETURNING value`,
    [shopId, `doc_${kind.prefix}_${year}`, seed],
  );
  return formatDocNo(kind.prefix, year, Number(res[0].value), kind.pad);
}
