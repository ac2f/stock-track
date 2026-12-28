import { stockTransaction } from '../../common/shop/stock-transaction';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, IsNull } from 'typeorm';
import { MeasurementType } from '../../common/enums/measurement-type.enum';
import { sortLines } from '../../common/utils/line-order';
import { trDay } from '../../common/utils/tr-day.util';
import { roundMoney } from '../../common/utils/area.util';
import { AuditService } from '../audit/audit.service';
import { PlatesService } from '../materials/services/plates.service';
import { reopenUnsettled } from '../suppliers/supplier-accounts.service';
import { MovementMeta } from '../stock/stock-ledger';
import { PurchaseOrderItem } from './entities/purchase-order-item.entity';
import { PurchaseOrder } from './entities/purchase-order.entity';
import { assignSheets, SheetState, sheetUsed } from './purchase-stock';
import { applyPurchaseTotals, lineUnitPrice } from './purchase-totals';

export interface UndoLine {
  itemId: string;
  name: string;
  unit: 'sheet' | 'length' | 'piece';
  quantity: number;
  /** Stoktan geri çıkarılabilecek miktar. */
  returnable: number;
  /** Geri alınamayanlar ve nedeni ("TÜR-000123: satıldı"). */
  used: string[];
}

export interface UndoPreview {
  /** Bütün mal yerinde: alım tümüyle geri alınır. */
  full: boolean;
  returnable: number;
  lines: UndoLine[];
}

export interface PurchaseLine extends UndoLine {
  item: PurchaseOrderItem;
  /** Geri alınacak tabakalar ve yerinde kalacaklar (yalnız tabaka alımında). */
  free: string[];
  kept: string[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Kalemi başka tabakaya bağlar. Yüklenmiş malzeme nesnesi de değişir: değişmezse kayıtta yeni kimliği ezer. */
function pointTo(item: PurchaseOrderItem, plateId: string): void {
  item.plateId = plateId;
  item.plate = Object.assign(Object.create(Object.getPrototypeOf(item.plate) as object), item.plate, { id: plateId });
}

/** İşletmeler arası alım karşı tarafın satışıyla aynı kalmalıdır; buradan değiştirilemez. */
export async function assertNotTransfer(manager: EntityManager, orderId: string): Promise<void> {
  const linked: unknown[] = await manager.query(
    `SELECT 1 FROM shop_transfers WHERE purchase_order_id = $1 AND deleted_at IS NULL LIMIT 1`,
    [orderId],
  );
  if (linked.length) {
    throw new BadRequestException(
      'Bu alım başka bir işletmeyle yapılan alım satımdan geldi; karşı tarafın satışıyla aynı kalması için buradan düzeltilemez.',
    );
  }
}

/** Alımı geri alma: gelen mal stoktan çıkar, alım listeden kalkar. Kullanılmış mala ve satışlara dokunulmaz. */
@Injectable()
export class PurchaseUndoService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly plates: PlatesService,
    private readonly audit: AuditService,
  ) {}

  async preview(id: string): Promise<UndoPreview> {
    const order = await this.dataSource.manager.findOne(PurchaseOrder, { where: { id }, loadEagerRelations: false });
    if (!order) throw new NotFoundException('Satın alma kaydı bulunamadı.');
    await assertNotTransfer(this.dataSource.manager, id);
    return toPreview(await this.inspect(this.dataSource.manager, order, false));
  }

  /** `expected`: ekranda görülen geri alınabilir miktar; arada satış ya da kesim olduysa hiçbir şey yapılmaz. */
  async undo(id: string, expected: number): Promise<{ removed: boolean }> {
    const { summary, removed } = await stockTransaction(this.dataSource, async (manager) => {
      const order = await manager.findOne(PurchaseOrder, {
        where: { id },
        loadEagerRelations: false,
        lock: { mode: 'pessimistic_write' },
      });
      if (!order) throw new NotFoundException('Satın alma kaydı bulunamadı.');
      await assertNotTransfer(manager, id);
      const lines = await this.inspect(manager, order, true);
      const { returnable, full } = toPreview(lines);
      if (returnable <= 0) {
        throw new BadRequestException('Bu alımdan stokta geri alınacak mal kalmamış.');
      }
      if (Math.abs(returnable - expected) > 0.004) {
        throw new ConflictException('Bu arada stok değişti; geri alınacak miktarı yeniden kontrol edin.');
      }
      const movement: MovementMeta = {
        type: 'adjustment',
        refType: 'purchase',
        refId: id,
        note: 'Alım geri alındı',
      };
      for (const l of lines) await this.takeBack(manager, order, l, movement);

      const oldTotal = Number(order.totalAmount);
      if (full) {
        for (const l of lines) await manager.softRemove(PurchaseOrderItem, l.item);
        await manager.softRemove(PurchaseOrder, order);
      } else {
        const left: PurchaseOrderItem[] = [];
        for (const l of lines) {
          const quantity = round2(l.quantity - l.returnable);
          if (quantity <= 0) {
            await manager.softRemove(PurchaseOrderItem, l.item);
            continue;
          }
          const price = lineUnitPrice(l.item);
          l.item.quantity = quantity;
          l.item.lineTotal = roundMoney(quantity * price);
          // Satırın gösterdiği tabaka çıktıysa kalanlardan birini gösterir.
          if (l.kept.length && !l.kept.includes(l.item.plateId)) pointTo(l.item, l.kept[0]);
          left.push(l.item);
        }
        applyPurchaseTotals(order, left);
        await manager.save(PurchaseOrderItem, left);
        await manager.save(PurchaseOrder, order);
      }
      await reopenUnsettled(manager, [order.supplierId]);
      const parts = lines
        .filter((l) => l.returnable > 0)
        .map((l) => (full ? `${l.name}: ${l.quantity}` : `${l.name} adedi: ${l.quantity} → ${round2(l.quantity - l.returnable)}`));
      return {
        removed: full,
        summary: full
          ? `Alım geri alındı (${oldTotal.toFixed(2)} ${order.currency}) · ${parts.join(' · ')}`
          : `Alım düzeltildi · kalan mal geri alındı · ${parts.join(' · ')}`,
      };
    });
    await this.audit.record({
      action: removed ? 'delete' : 'update',
      entity: 'purchases',
      entityId: id,
      summary: summary.slice(0, 480),
    });
    return { removed };
  }

  /**
   * Kalemin miktarını düzeltir; stok aradaki fark kadar artar ya da azalır. Azaltmada yalnız dokunulmamış mal
   * çıkar; kullanılan kısmın altına inilemez.
   */
  async changeQuantity(manager: EntityManager, order: PurchaseOrder, l: PurchaseLine, target: number): Promise<void> {
    const diff = round2(target - l.quantity);
    if (!diff) return;
    if (l.unit === 'sheet' && !Number.isInteger(target)) {
      throw new BadRequestException(`${l.name}: tabaka alımında adet tam sayı olmalıdır (kesirli tabaka yok).`);
    }
    if (diff < 0) {
      if (-diff > l.returnable) {
        const why = l.used.slice(0, 5).join('; ') + (l.used.length > 5 ? ' …' : '');
        throw new BadRequestException(
          `${l.name}: miktar en az ${round2(l.quantity - l.returnable)} olabilir, gerisi kullanılmış (${why}).`,
        );
      }
      const movement: MovementMeta = { type: 'adjustment', refType: 'purchase', refId: order.id, note: 'Alım adedi düzeltildi' };
      // Kalemin gösterdiği ilk tabaka en son çıkar.
      const free = l.free.filter((id) => id !== l.item.plateId);
      if (free.length < l.free.length) free.unshift(l.item.plateId);
      const out = l.unit === 'sheet' ? free.slice(free.length + diff) : [];
      await this.takeBack(manager, order, { ...l, returnable: -diff, free: out }, movement);
      const left = [...l.kept, ...l.free].filter((id) => !out.includes(id));
      if (left.length && !left.includes(l.item.plateId)) pointTo(l.item, left[0]);
    } else {
      await this.addStock(manager, order, l, diff);
    }
    l.item.quantity = target;
  }

  private async addStock(manager: EntityManager, order: PurchaseOrder, l: PurchaseLine, quantity: number): Promise<void> {
    const movement: MovementMeta = { type: 'purchase', refType: 'purchase', refId: order.id, note: 'Alım adedi düzeltildi' };
    const p = l.item.plate;
    if (l.unit !== 'sheet') {
      if (p?.deletedAt) {
        throw new BadRequestException(`${l.name} stok listesinden silinmiş; eksik miktarı yeni alım olarak girin.`);
      }
      await this.plates.adjustStock(l.item.plateId, order.warehouseId, quantity, null, manager, false, movement);
      return;
    }
    // Alımdaki gibi: her tabaka ayrı kayıt, alışta yazılan ölçüde (yazılmadıysa tam ebat).
    await this.plates.create(
      {
        templateId: p.templateId,
        brandId: p.brandId ?? undefined,
        colorId: p.colorId ?? undefined,
        sizeId: p.sizeId ?? undefined,
        thicknessId: p.thicknessId ?? undefined,
        variant: p.variant ?? undefined,
        widthMm: l.item.widthMm != null ? Number(l.item.widthMm) : undefined,
        heightMm: l.item.heightMm != null ? Number(l.item.heightMm) : undefined,
        quantityInStock: quantity,
        warehouseId: order.warehouseId,
        addedAt: trDay(order.purchaseDate),
        reorderLevel: p.reorderLevel ?? undefined,
      },
      manager,
      movement,
    );
  }

  private async takeBack(manager: EntityManager, order: PurchaseOrder, l: PurchaseLine, movement: MovementMeta): Promise<void> {
    if (l.returnable <= 0) return;
    if (l.unit === 'sheet') {
      for (const plateId of l.free) await this.plates.removeMissingSheet(manager, plateId, movement, true);
      return;
    }
    await this.plates.adjustStock(l.item.plateId, order.warehouseId, -l.returnable, null, manager, false, movement);
  }

  /** Alımın kalemleri ve her birinin ne kadarının hâlâ dokunulmadan stokta olduğu. */
  async inspect(manager: EntityManager, order: PurchaseOrder, lock: boolean): Promise<PurchaseLine[]> {
    // withDeleted: tükenmiş malzemenin adı ve türü de okunsun.
    const items = await manager.find(PurchaseOrderItem, {
      where: { purchaseOrderId: order.id, deletedAt: IsNull() },
      withDeleted: true,
    });
    sortLines(items);
    const isSheet = (i: PurchaseOrderItem) => i.plate?.measurementType === MeasurementType.AREA;
    const sheetItems = items.filter(isSheet);
    const byItem = assignSheets(
      sheetItems.map((i) => ({ id: i.id, plateId: i.plateId, templateId: i.plate.templateId, quantity: Number(i.quantity) })),
      sheetItems.length ? await this.sheets(manager, order.id, lock) : [],
    );

    const stockLeft = new Map<string, number>();
    const lines: PurchaseLine[] = [];
    for (const item of items) {
      const quantity = Number(item.quantity);
      const base = { item, itemId: item.id, name: item.plate?.name ?? 'malzeme', quantity };
      if (isSheet(item)) {
        const free: string[] = [];
        const kept: string[] = [];
        const used: string[] = [];
        for (const s of byItem.get(item.id)!) {
          const why = sheetUsed(item, s);
          if (!why) free.push(s.id);
          else {
            kept.push(s.id);
            used.push(`${s.sku ?? 'Tabaka'}: ${why}`);
          }
        }
        const missing = quantity - free.length - kept.length;
        if (missing > 0) used.push(`${round2(missing)} tabakanın stok kaydı bulunamadı`);
        lines.push({ ...base, unit: 'sheet', returnable: free.length, used, free, kept });
        continue;
      }
      if (!stockLeft.has(item.plateId)) {
        const rows: { quantity: string }[] = await manager.query(
          `SELECT quantity FROM stock_levels
            WHERE plate_id = $1 AND warehouse_id = $2 AND owner_customer_id IS NULL AND deleted_at IS NULL
            ${lock ? 'FOR NO KEY UPDATE' : ''}`,
          [item.plateId, order.warehouseId],
        );
        stockLeft.set(item.plateId, Math.max(0, Number(rows[0]?.quantity ?? 0)));
      }
      const have = stockLeft.get(item.plateId)!;
      const returnable = round2(Math.min(quantity, have));
      stockLeft.set(item.plateId, round2(have - returnable));
      const unit = item.plate?.measurementType === MeasurementType.LENGTH ? 'length' : 'piece';
      const gone = round2(quantity - returnable);
      const used = gone > 0 ? [`${gone} ${unit === 'length' ? 'metre' : 'adet'} stokta kalmamış`] : [];
      lines.push({ ...base, unit, returnable, used, free: [], kept: [] });
    }
    return lines;
  }

  /** Bu alımın açtığı tabakalar. Alımdan daha önce geri çıkarılanlar sayılmaz. */
  private async sheets(manager: EntityManager, orderId: string, lock: boolean): Promise<SheetState[]> {
    const ids: { id: string }[] = await manager.query(
      `SELECT p.id FROM material_plates p
        WHERE p.measurement_type = 'area'
          AND EXISTS (SELECT 1 FROM stock_movements m WHERE m.plate_id = p.id AND m.ref_type = 'purchase' AND m.ref_id = $1
                         AND m.type = 'purchase' AND m.deleted_at IS NULL)
          AND NOT EXISTS (SELECT 1 FROM stock_movements m WHERE m.plate_id = p.id AND m.ref_type = 'purchase' AND m.ref_id = $1
                             AND m.type = 'adjustment' AND m.deleted_at IS NULL)
        ORDER BY p.id ${lock ? 'FOR NO KEY UPDATE OF p' : ''}`,
      [orderId],
    );
    if (!ids.length) return [];
    // Kilitten SONRA okunur: beklerken biten satış ya da kesim görülsün.
    const rows: Record<string, unknown>[] = await manager.query(
      `SELECT p.id, p.sku, p.template_id, p.width_mm, p.height_mm, p.quantity_in_stock, p.deleted_at,
              z.width_mm AS size_w, z.height_mm AS size_h,
              EXISTS (SELECT 1 FROM sale_items i JOIN sales s ON s.id = i.sale_id AND s.deleted_at IS NULL
                       WHERE i.plate_id = p.id AND i.deleted_at IS NULL) AS sold,
              EXISTS (SELECT 1 FROM processing_jobs j
                       WHERE j.plate_id = p.id AND j.deleted_at IS NULL AND j.status <> 'cancelled') AS job,
              EXISTS (SELECT 1 FROM quote_items i JOIN quotes q ON q.id = i.quote_id AND q.deleted_at IS NULL
                       WHERE i.plate_id = p.id AND i.deleted_at IS NULL AND q.status IN ('draft', 'sent', 'accepted')) AS quoted
         FROM material_plates p LEFT JOIN material_sizes z ON z.id = p.size_id
        WHERE p.id = ANY($1)`,
      [ids.map((r) => r.id)],
    );
    const num = (v: unknown) => (v == null ? null : Number(v));
    return rows.map((r) => ({
      id: r.id as string,
      sku: (r.sku as string | null) ?? null,
      templateId: r.template_id as string,
      widthMm: Number(r.width_mm ?? 0),
      heightMm: Number(r.height_mm ?? 0),
      sizeWidthMm: num(r.size_w),
      sizeHeightMm: num(r.size_h),
      quantity: Number(r.quantity_in_stock),
      deleted: !!r.deleted_at,
      sold: !!r.sold,
      job: !!r.job,
      quoted: !!r.quoted,
    }));
  }
}

function toPreview(lines: PurchaseLine[]): UndoPreview {
  const returnable = round2(lines.reduce((s, l) => s + l.returnable, 0));
  return {
    full: lines.length > 0 && lines.every((l) => l.returnable >= l.quantity),
    returnable,
    lines: lines.map(({ itemId, name, unit, quantity, returnable: r, used }) => ({ itemId, name, unit, quantity, returnable: r, used })),
  };
}
