import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { MeasurementType } from '../../common/enums/measurement-type.enum';
import { ShopContext } from '../../common/shop/shop-context';
import { stockTransaction } from '../../common/shop/stock-transaction';
import { AuditService } from '../audit/audit.service';
import { MaterialPlate } from '../materials/entities/material-plate.entity';
import { PlatesService } from '../materials/services/plates.service';
import { loadSheetStates, sheetUsed } from '../purchases/purchase-stock';
import { PurchaseUndoService } from '../purchases/purchase-undo.service';
import { ENTRY_GROUP_SQL, ENTRY_REMOVED } from './stock-history.service';
import { MovementMeta } from './stock-ledger';

export interface EntryRemovalPreview {
  name: string;
  unit: 'sheet' | 'length' | 'piece';
  /** Girişten bugüne kalan (daha önce silinenler düşülmüş). */
  quantity: number;
  returnable: number;
  /** Silinemeyenler ve nedeni. */
  used: string[];
  /** Alımla girdi: alım kaydı ve tedarikçi borcu da düzelir. */
  purchase: boolean;
}

interface Group {
  type: string;
  ref_type: string | null;
  ref_id: string | null;
  plate_ids: string[];
  movement_ids: string[];
}

interface Move {
  id: string;
  plate_id: string;
  warehouse_id: string;
  owner_customer_id: string | null;
  quantity: string;
  removed: string;
}

interface Plan extends EntryRemovalPreview {
  sheets: { plateId: string; movementId: string }[];
  /** Rulo, şerit ve adetli malda tek hareket. */
  move?: Move;
  /** Kalemin bundan başka hiçbir izi yok: kart da listeden kalkar. */
  wholeCard: boolean;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Yanlış girilen malı geçmişten silme. Yalnız kullanılmamış kısım stoktan çıkar; kesilen ve satılana dokunulmaz. Giriş
 * hareketi silinmez: karşısına çıkış yazılır, geçmişte üstü çizili görünür. Alımla giren mal alımın kendisinden geri alınır.
 */
@Injectable()
export class StockEntryRemovalService {
  constructor(
    private readonly ds: DataSource,
    private readonly plates: PlatesService,
    private readonly purchases: PurchaseUndoService,
    private readonly audit: AuditService,
  ) {}

  async preview(id: string): Promise<EntryRemovalPreview> {
    const group = await this.group(this.ds.manager, id);
    if (group.ref_type === 'purchase' && group.ref_id) {
      const { lines, returnable } = await this.purchases.preview(group.ref_id, group.plate_ids);
      if (!lines.length) throw new BadRequestException('Bu giriş alım kaydından zaten kaldırılmış.');
      return {
        name: lines[0].name,
        unit: lines[0].unit,
        quantity: round2(lines.reduce((s, l) => s + l.quantity, 0)),
        returnable,
        used: lines.flatMap((l) => l.used),
        purchase: true,
      };
    }
    const { sheets: _s, move: _m, wholeCard: _w, ...view } = await this.plan(this.ds.manager, group, false);
    return view;
  }

  async remove(id: string, expected: number): Promise<{ removed: number }> {
    const first = await this.group(this.ds.manager, id);
    if (first.ref_type === 'purchase' && first.ref_id) {
      await this.purchases.undo(first.ref_id, expected, first.plate_ids);
      return { removed: expected };
    }
    const plan = await stockTransaction(this.ds, async (manager) => {
      const p = await this.plan(manager, await this.group(manager, id), true);
      if (p.returnable <= 0) throw new BadRequestException('Bu girişten stokta silinecek mal kalmamış.');
      if (Math.abs(p.returnable - expected) > 0.004) {
        throw new ConflictException('Bu arada stok değişti; silinecek miktarı yeniden kontrol edin.');
      }
      const meta = (movementId: string): MovementMeta => ({ type: 'adjustment', refType: ENTRY_REMOVED, refId: movementId, note: 'Giriş silindi' });
      for (const s of p.sheets) await this.plates.removeMissingSheet(manager, s.plateId, meta(s.movementId));
      if (p.move && p.wholeCard) await this.plates.removeMissingSheet(manager, p.move.plate_id, meta(p.move.id));
      else if (p.move) {
        await this.plates.adjustStock(p.move.plate_id, p.move.warehouse_id, -p.returnable, p.move.owner_customer_id, manager, false, meta(p.move.id));
      }
      return p;
    });
    await this.audit.record({
      action: 'delete',
      entity: 'stock-entries',
      entityId: id,
      summary: `Stok girişi silindi · ${plan.name}: ${plan.returnable}${plan.returnable < plan.quantity ? ` / ${plan.quantity}` : ''}`.slice(0, 480),
    });
    return { removed: plan.returnable };
  }

  private async group(manager: EntityManager, id: string): Promise<Group> {
    const [row]: Group[] = await manager.query(ENTRY_GROUP_SQL, [ShopContext.requireShopId(), id]);
    if (!row) throw new NotFoundException('Stok girişi bulunamadı.');
    if (row.type === 'transfer_in') {
      throw new BadRequestException('Bu mal başka bir işletmeden geldi; karşı tarafın satışıyla aynı kalması için buradan silinemez.');
    }
    return row;
  }

  private async plan(manager: EntityManager, g: Group, lock: boolean): Promise<Plan> {
    const shopId = ShopContext.requireShopId();
    if (lock) await manager.query(`SELECT id FROM material_plates WHERE id = ANY($1) ORDER BY id FOR NO KEY UPDATE`, [g.plate_ids]);
    const moves: Move[] = await manager.query(
      `SELECT m.id, m.plate_id, m.warehouse_id, m.owner_customer_id, m.quantity,
              COALESCE((SELECT SUM(-r.quantity) FROM stock_movements r
                         WHERE r.ref_type = '${ENTRY_REMOVED}' AND r.ref_id = m.id AND r.deleted_at IS NULL), 0) AS removed
         FROM stock_movements m WHERE m.shop_id = $1 AND m.id = ANY($2) ORDER BY m.id`,
      [shopId, g.movement_ids],
    );
    const open = moves.filter((m) => Number(m.quantity) - Number(m.removed) > 0.004);
    const plate = await manager.findOne(MaterialPlate, { where: { id: g.plate_ids[0] }, withDeleted: true });
    const base = { name: plate?.kindName() || 'Malzeme', purchase: false, sheets: [], wholeCard: false };
    const levels: { plate_id: string; warehouse_id: string; owner_customer_id: string | null; quantity: string }[] = await manager.query(
      `SELECT plate_id, warehouse_id, owner_customer_id, quantity FROM stock_levels
        WHERE plate_id = ANY($1) AND deleted_at IS NULL AND quantity <> 0 ${lock ? 'FOR NO KEY UPDATE' : ''}`,
      [g.plate_ids],
    );
    const levelOf = (m: Move) =>
      Number(levels.find((l) => l.plate_id === m.plate_id && l.warehouse_id === m.warehouse_id && l.owner_customer_id === m.owner_customer_id)?.quantity ?? 0);

    if (plate?.measurementType === MeasurementType.AREA) {
      const states = new Map((await loadSheetStates(manager, open.map((m) => m.plate_id))).map((s) => [s.id, s]));
      const sheets: Plan['sheets'] = [];
      const used: string[] = [];
      for (const m of open) {
        const s = states.get(m.plate_id);
        // Ebat elle düzeltilmiş olabilir: kesildiği, iş ve satış kaydından anlaşılır.
        const why = !s ? 'stok kaydı bulunamadı' : s.deleted ? cutOr(s, 'stokta değil') : sheetUsed(s, { ...s, quantity: levelOf(m) === 1 ? 1 : 0 });
        if (why) used.push(`${s?.sku ?? 'Tabaka'}: ${why === 'işletme stoğunda değil' ? 'başka depoya ya da sahibe geçmiş' : why}`);
        else sheets.push({ plateId: m.plate_id, movementId: m.id });
      }
      return { ...base, unit: 'sheet', quantity: open.length, returnable: sheets.length, used, sheets };
    }

    const unit = plate?.measurementType === MeasurementType.LENGTH ? 'length' : 'piece';
    const move = open[0];
    if (!move) return { ...base, unit, quantity: 0, returnable: 0, used: [] };
    const quantity = round2(Number(move.quantity) - Number(move.removed));
    const returnable = plate?.deletedAt ? 0 : round2(Math.min(quantity, Math.max(0, levelOf(move))));
    const gone = round2(quantity - returnable);
    const used = gone > 0 ? [`${gone} ${unit === 'length' ? 'metre' : 'adet'} stokta kalmamış`] : [];
    const wholeCard = returnable === quantity && !(await this.hasOtherTrace(manager, move));
    return { ...base, unit, quantity, returnable, used, move, wholeCard };
  }

  /** Kalemin bu girişten başka hareketi, işi, satışı ya da teklifi var mı? */
  private async hasOtherTrace(manager: EntityManager, m: Move): Promise<boolean> {
    const [row]: { used: boolean }[] = await manager.query(
      `SELECT EXISTS (SELECT 1 FROM stock_movements WHERE plate_id = $1 AND id <> $2 AND deleted_at IS NULL)
           OR EXISTS (SELECT 1 FROM processing_jobs WHERE plate_id = $1 AND deleted_at IS NULL)
           OR EXISTS (SELECT 1 FROM sale_items WHERE plate_id = $1 AND deleted_at IS NULL)
           OR EXISTS (SELECT 1 FROM quote_items WHERE plate_id = $1 AND deleted_at IS NULL)
           OR EXISTS (SELECT 1 FROM purchase_order_items WHERE plate_id = $1 AND deleted_at IS NULL) AS used`,
      [m.plate_id, m.id],
    );
    return row.used;
  }
}

function cutOr(s: { sold: boolean; job: boolean }, fallback: string): string {
  return s.sold ? 'satıldı' : s.job ? 'bir işte kullanıldı' : fallback;
}
