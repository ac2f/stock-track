import { EntityManager, In } from 'typeorm';
import { ShopContext } from '../../common/shop/shop-context';
import { MovementType, StockMovement } from './entities/stock-movement.entity';

/** Hareketin "neden"i: çağıran, değişimin hangi işten geldiğini bildirir. */
export interface MovementMeta {
  type: MovementType;
  refType?: string | null;
  refId?: string | null;
  note?: string | null;
  /** Yazılan satırların kimlikleri buraya eklenir (kaynak belge sonradan oluşuyorsa refId'yi bağlamak için). */
  collectIds?: string[];
}

/**
 * Hareket defterine satır yazar. Stok seviyesi değiştiren her yer (PlatesService.adjustStock) bunu AYNI
 * transaction içinde çağırır; seviye ile defter hiçbir zaman ayrışmaz. Delta 0 ise satır yazılmaz.
 */
export async function recordMovement(
  manager: EntityManager,
  input: {
    plateId: string;
    warehouseId: string;
    ownerCustomerId?: string | null;
    delta: number;
    balanceAfter: number;
    /** Miktarı 0 olan bilgi satırına (kısmi kesim notu) izin verir. */
    info?: boolean;
    unit?: string | null;
    meta?: MovementMeta;
  },
): Promise<void> {
  if (!input.delta && !input.info) return;
  const meta = input.meta ?? { type: 'adjustment' };
  const saved = await manager.save(
    StockMovement,
    manager.create(StockMovement, {
    plateId: input.plateId,
    warehouseId: input.warehouseId,
    ownerCustomerId: input.ownerCustomerId ?? null,
    type: meta.type,
    quantity: input.delta,
    balanceAfter: input.balanceAfter,
    unit: input.unit ?? null,
    refType: meta.refType ?? null,
    refId: meta.refId ?? null,
    userId: ShopContext.current()?.userId ?? null,
    note: meta.note ?? null,
    }),
  );
  meta.collectIds?.push(saved.id);
}

/** Önceden yazılmış hareket satırlarını kaynak belgeye bağlar (belge hareketten sonra oluştuğunda). */
export async function linkMovements(
  manager: EntityManager,
  ids: string[],
  refType: string,
  refId: string,
): Promise<void> {
  if (!ids.length) return;
  await manager.update(StockMovement, { id: In(ids) }, { refType, refId });
}
