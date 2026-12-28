import { createHash } from 'crypto';
import { stockTransaction } from '../../common/shop/stock-transaction';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, IsNull, MoreThan } from 'typeorm';
import { MeasurementType } from '../../common/enums/measurement-type.enum';
import { stableId } from '../../common/utils/stable-id';
import { ShopContext } from '../../common/shop/shop-context';
import { AuditService } from '../audit/audit.service';
import { MaterialPlate } from '../materials/entities/material-plate.entity';
import { StockLevel } from '../materials/entities/stock-level.entity';
import { PlatesService } from '../materials/services/plates.service';
import { WarehousesService } from '../warehouses/warehouses.service';
import { AddCountLineDto, CreateStockCountDto, SaveCountLinesDto } from './dto/stock.dto';
import { StockCount, StockCountLine } from './entities/stock-count.entity';
import { stockUnitOf } from './stock-ledger.service';
import { trDay } from '../../common/utils/tr-day.util';

/** Bir sayım oturumundaki en çok satır (mobilde kullanılabilir kalsın; kapsam kategori/depo ile daraltılır). */
export const MAX_COUNT_LINES = 3000;

/**
 * Sayım satırının kimliği sayım + kalem + depodan üretilir. Satırlar kimlikleriyle kaydedildiği için, yerel sunucuda açılan
 * sayımın satırları merkezde ekleniş sırasına göre eşlenseydi sayılan miktar BAŞKA kaleme yazılırdı (iki tarafta satır
 * sırası ve stok listesi farklı olabilir).
 */
export function countLineId(countId: string, plateId: string, warehouseId: string): string {
  return stableId('stock_count_line', countId, plateId, warehouseId);
}

/**
 * Tabakada her kayıt tek bir fiziksel tabakadır: 0 (yok) ya da 1 (var) sayılır. 3 yazılırsa tek kayda 3 adet binip
 * birinin satışında üçü birden stoktan düşerdi. Eskiden birden çok adetle kalmış kayıt, o adede kadar sayılabilir.
 */
export function assertSheetCount(plate: Pick<MaterialPlate, 'measurementType' | 'sku'>, counted: number, current: number): void {
  if (plate.measurementType !== MeasurementType.AREA) return;
  if (Number.isInteger(counted) && counted <= Math.max(1, current)) return;
  throw new BadRequestException(
    `${plate.sku ?? 'Tabaka'}: her satır tek tabakadır, 1 (var) ya da 0 (yok) yazın. Fazla çıkan tabakayı stoka yeni tabaka olarak ekleyin.`,
  );
}

/** Sayımı onaylayabilen: işletme yöneticisi ya da sistem sahibi. */
export interface CountActor {
  userId: string;
  isAdmin: boolean;
}

/**
 * Sayılanların parmak izi: onaylayan, ekranda görmediği bir girişi stoğa işlemesin. Beklenen miktar girmez (yerel
 * sunucudan gelen sayımda merkezde yeniden hesaplanır).
 */
export function countRevision(lines: { id: string; countedQty?: number | string | null }[]): string {
  const counted = lines.filter((l) => l.countedQty != null).map((l) => `${l.id}:${Number(l.countedQty)}`);
  return createHash('sha256').update(counted.sort().join('|')).digest('hex').slice(0, 32);
}

/**
 * Stok sayımı: oturum aç → sayılanı gir → farkı gör → yönetici onaylayınca fark hareketleri yazılır.
 * Onaysız/iptal sayım stoğa DOKUNMAZ. Yalnız işletmenin kendi stoğu sayılır (konsinye stok müşterinindir).
 */
@Injectable()
export class StockCountsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly plates: PlatesService,
    private readonly warehouses: WarehousesService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {}

  async create(dto: CreateStockCountDto, actor: CountActor): Promise<StockCount> {
    return this.dataSource.transaction(async (manager) => {
      const qb = manager
        .getRepository(StockLevel)
        .createQueryBuilder('sl')
        .innerJoin('sl.plate', 'p')
        .innerJoin('p.template', 't')
        .where('sl.owner_customer_id IS NULL')
        // Müşteriye devredilmiş ya da başka depoya geçmiş tabakanın geride kalan boş satırı sayılmaz.
        .andWhere(
          `NOT (sl.quantity = 0 AND p.measurement_type = 'area' AND EXISTS (
             SELECT 1 FROM stock_levels o WHERE o.plate_id = sl.plate_id AND o.id <> sl.id AND o.quantity > 0 AND o.deleted_at IS NULL))`,
        )
        .select(['sl.plateId', 'sl.warehouseId', 'sl.quantity']);
      if (dto.warehouseId) qb.andWhere('sl.warehouse_id = :wh', { wh: dto.warehouseId });
      if (dto.categoryId) qb.andWhere('t.category_id = :cat', { cat: dto.categoryId });
      const levels = await qb.getMany();
      if (levels.length > MAX_COUNT_LINES) {
        throw new BadRequestException(
          `Sayım kapsamı ${MAX_COUNT_LINES} satırı aşıyor (${levels.length}); depo ya da kategori seçerek daraltın.`,
        );
      }
      const stamp = trDay(ShopContext.now());
      const count = await manager.save(
        manager.create(StockCount, {
          title: dto.title?.trim() || `Sayım ${stamp}`,
          status: 'open',
          warehouseId: dto.warehouseId ?? null,
          categoryId: dto.categoryId ?? null,
          note: dto.note?.trim() || null,
          createdById: actor.userId,
        }),
      );
      if (levels.length) {
        await manager.save(
          StockCountLine,
          levels.map((l) =>
            manager.create(StockCountLine, {
              id: countLineId(count.id, l.plateId, l.warehouseId),
              countId: count.id,
              plateId: l.plateId,
              warehouseId: l.warehouseId,
              expectedQty: Number(l.quantity),
              countedQty: null,
            }),
          ),
          { chunk: 500 },
        );
      }
      return count;
    });
  }

  async list(): Promise<(StockCount & { lineCount: number; countedCount: number; diffCount: number })[]> {
    const manager = this.dataSource.manager;
    const counts = await manager.find(StockCount, { order: { createdAt: 'DESC' }, take: 100 });
    const stats = counts.length
      ? await manager
          .getRepository(StockCountLine)
          .createQueryBuilder('l')
          .select('l.count_id', 'countId')
          .addSelect('COUNT(*)', 'lines')
          .addSelect('COUNT(l.counted_qty)', 'counted')
          .addSelect('COUNT(*) FILTER (WHERE l.counted_qty IS NOT NULL AND l.counted_qty <> l.expected_qty)', 'diff')
          .where('l.count_id IN (:...ids)', { ids: counts.map((c) => c.id) })
          .groupBy('l.count_id')
          .getRawMany<{ countId: string; lines: string; counted: string; diff: string }>()
      : [];
    const byId = new Map(stats.map((s) => [s.countId, s]));
    return counts.map((c) =>
      Object.assign(c, {
        lineCount: Number(byId.get(c.id)?.lines ?? 0),
        countedCount: Number(byId.get(c.id)?.counted ?? 0),
        diffCount: Number(byId.get(c.id)?.diff ?? 0),
      }),
    );
  }

  /** Sayım + satırlar (kalem adı, stok kodu, fark ile). */
  async get(id: string) {
    const count = await this.dataSource.manager.findOne(StockCount, { where: { id } });
    if (!count) throw new NotFoundException('Sayım bulunamadı.');
    const lines = await this.dataSource.manager
      .getRepository(StockCountLine)
      .createQueryBuilder('l')
      .withDeleted()
      .leftJoinAndSelect('l.plate', 'plate')
      .leftJoinAndSelect('plate.template', 'template')
      .leftJoinAndSelect('template.category', 'category')
      .leftJoinAndSelect('template.defaultSize', 'defaultSize')
      .where('l.count_id = :id AND l.deleted_at IS NULL', { id })
      .orderBy('category.name', 'ASC')
      .addOrderBy('plate.sku', 'ASC')
      .getMany();
    return {
      ...count,
      revision: countRevision(lines),
      lines: lines.map((l) => ({
        id: l.id,
        plateId: l.plateId,
        plateName: l.plate?.name ?? null,
        sku: l.plate?.sku ?? null,
        unit: stockUnitOf(l.plate),
        sheet: l.plate?.measurementType === MeasurementType.AREA,
        warehouseId: l.warehouseId,
        expectedQty: Number(l.expectedQty),
        countedQty: l.countedQty == null ? null : Number(l.countedQty),
        diff: l.countedQty == null ? null : Number(l.countedQty) - Number(l.expectedQty),
        appliedDelta: l.appliedDelta == null ? null : Number(l.appliedDelta),
        note: l.note ?? null,
      })),
    };
  }

  private async openCount(manager: EntityManager, id: string, lock = false): Promise<StockCount> {
    const count = await manager.findOne(StockCount, {
      where: { id },
      ...(lock ? { lock: { mode: 'for_no_key_update' as const } } : {}),
    });
    if (!count) throw new NotFoundException('Sayım bulunamadı.');
    if (count.status !== 'open') throw new BadRequestException('Bu sayım kapanmış (onaylanmış ya da iptal edilmiş).');
    return count;
  }

  /** İşletme stoğunun o depodaki şu anki miktarı. */
  private async levelOf(manager: EntityManager, plateId: string, warehouseId: string): Promise<number> {
    const level = await manager.findOne(StockLevel, {
      where: { plateId, warehouseId, ownerCustomerId: IsNull() },
      loadEagerRelations: false,
    });
    const quantity = Number(level?.quantity ?? 0);
    // Yerel sunucuda sayılıp merkeze sonradan ulaşan sayım: sayılan, SAYILDIĞI andaki raftır. O andan sonra merkezde
    // yazılan satış ve girişler çıkarılır; yoksa sayımdan sonraki satış, onayda geri alınmış olurdu.
    const countedAt = ShopContext.current()?.sync?.replay?.occurredAt;
    if (!countedAt) return quantity;
    const [later]: { sum: string }[] = await manager.query(
      `SELECT COALESCE(SUM(quantity), 0) AS sum FROM stock_movements
        WHERE shop_id = $1 AND plate_id = $2 AND warehouse_id = $3 AND owner_customer_id IS NULL AND deleted_at IS NULL AND created_at > $4`,
      [ShopContext.requireShopId(), plateId, warehouseId, countedAt],
    );
    return Math.round((quantity - Number(later.sum)) * 100) / 100;
  }

  /**
   * Tek tabakanın kendisi başka yerde duruyor mu (müşteriye devredilmiş ya da başka depoda)? Öyleyse burada 0 saymak
   * tabakayı listeden silmez, 1 saymak ikinci bir tabaka açmaz.
   */
  private async sheetElsewhere(manager: EntityManager, plateId: string, warehouseId: string): Promise<boolean> {
    const levels = await manager.find(StockLevel, { where: { plateId, quantity: MoreThan(0) }, loadEagerRelations: false });
    return levels.some((l) => l.ownerCustomerId != null || l.warehouseId !== warehouseId);
  }

  private async assertSheetHere(manager: EntityManager, plate: MaterialPlate, warehouseId: string, counted: number, current: number): Promise<void> {
    if (plate.measurementType !== MeasurementType.AREA || counted <= current) return;
    if (await this.sheetElsewhere(manager, plate.id, warehouseId)) {
      throw new BadRequestException(
        `${plate.sku ?? 'Tabaka'}: bu tabaka müşteriye ait ya da başka depoda görünüyor, burada sayılmaz. Gerekirse önce stokta sahibini ya da deposunu düzeltin.`,
      );
    }
  }

  /**
   * Sayılan miktarları toplu kaydeder (mobil: birkaç satırda bir). `countedQty: null` girişi siler.
   * Beklenen miktar, satırın SAYILDIĞI andaki stoktur: sayım açıldıktan sonra satılan mal sayılırken
   * zaten rafta değildir, açılıştaki miktarla karşılaştırmak onu ikinci kez düşerdi.
   */
  async saveLines(id: string, dto: SaveCountLinesDto, actor: CountActor): Promise<{ saved: number }> {
    return this.dataSource.transaction(async (manager) => {
      await this.openCount(manager, id);
      const repo = manager.getRepository(StockCountLine);
      const ids = dto.lines.map((l) => l.lineId);
      const own = ids.length ? await repo.find({ where: { countId: id, id: In(ids) }, loadEagerRelations: false }) : [];
      const byId = new Map(own.map((o) => [o.id, o]));
      const plates = new Map(
        (own.length
          ? await manager.find(MaterialPlate, { where: { id: In(own.map((o) => o.plateId)) }, loadEagerRelations: false, withDeleted: true })
          : []
        ).map((p) => [p.id, p]),
      );
      if (ids.some((lineId) => !byId.has(lineId))) throw new BadRequestException('Bu sayıma ait olmayan satır var.');
      for (const l of dto.lines) {
        const line = byId.get(l.lineId)!;
        const changed = l.countedQty != null && (line.countedQty == null || Number(line.countedQty) !== Number(l.countedQty));
        const plate = plates.get(line.plateId);
        if (plate && l.countedQty != null) assertSheetCount(plate, l.countedQty, Number(line.expectedQty));
        const current = changed ? await this.levelOf(manager, line.plateId, line.warehouseId) : Number(line.expectedQty);
        if (plate && changed) await this.assertSheetHere(manager, plate, line.warehouseId, l.countedQty!, current);
        await repo.update(
          { id: l.lineId, countId: id },
          {
            countedQty: l.countedQty == null ? null : l.countedQty,
            countedById: l.countedQty == null ? null : actor.userId,
            ...(changed ? { expectedQty: current } : {}),
            ...(l.note !== undefined ? { note: l.note.trim() || null } : {}),
          },
        );
      }
      return { saved: dto.lines.length };
    });
  }

  /** Listede olmayan bir kalemi sayıma ekler (ör. rafta bulunan ama sistemde o depoda görünmeyen). */
  async addLine(id: string, dto: AddCountLineDto, actor: CountActor): Promise<{ lineId: string }> {
    return this.dataSource.transaction(async (manager) => {
      await this.openCount(manager, id);
      const plate = await manager.findOne(MaterialPlate, { where: { id: dto.plateId }, loadEagerRelations: false });
      if (!plate) throw new NotFoundException('Stok kalemi bulunamadı.');
      const warehouseId = dto.warehouseId
        ? (await this.warehouses.findOne(dto.warehouseId, manager)).id
        : (await this.warehouses.resolveDefault(this.config.get<string>('business.defaultWarehouseCode') ?? 'MERKEZ', manager)).id;
      const current = await this.levelOf(manager, dto.plateId, warehouseId);
      assertSheetCount(plate, dto.countedQty, current);
      await this.assertSheetHere(manager, plate, warehouseId, dto.countedQty, current);
      const repo = manager.getRepository(StockCountLine);
      const existing = await repo.findOne({ where: { countId: id, plateId: dto.plateId, warehouseId } });
      if (existing) {
        await repo.update(
          { id: existing.id },
          {
            countedQty: dto.countedQty,
            countedById: actor.userId,
            expectedQty: current,
          },
        );
        return { lineId: existing.id };
      }
      const line = await repo.save(
        repo.create({
          id: countLineId(id, dto.plateId, warehouseId),
          countId: id,
          plateId: dto.plateId,
          warehouseId,
          expectedQty: current,
          countedQty: dto.countedQty,
          countedById: actor.userId,
        }),
      );
      return { lineId: line.id };
    });
  }

  /**
   * Onay (yalnız yönetici): sayılan satırlarda fark = sayılan − sayıldığı andaki miktar, stoğa
   * "sayım farkı" hareketi olarak yazılır (arada olan satış/alışlar korunur). Sayılmamış satırlar atlanır.
   */
  async approve(id: string, actor: CountActor, seen?: string): Promise<{ applied: number; unchanged: number; skipped: number }> {
    if (!actor.isAdmin) throw new ForbiddenException('Sayımı yalnızca işletme yöneticisi onaylayabilir.');
    const result = await stockTransaction(this.dataSource, async (manager) => {
      const count = await this.openCount(manager, id, true);
      const lines = await manager.find(StockCountLine, { where: { countId: id }, order: { id: 'ASC' } });
      if (seen && seen !== countRevision(lines)) {
        throw new ConflictException('Siz bakarken bu sayıma yeni giriş yapıldı. Stoğa bir şey işlenmedi; güncel farkları inceleyip yeniden onaylayın.');
      }
      let applied = 0;
      let unchanged = 0;
      let skipped = 0;
      for (const l of lines) {
        if (l.countedQty == null) {
          skipped++;
          continue;
        }
        let delta = Math.round((Number(l.countedQty) - Number(l.expectedQty)) * 100) / 100;
        const plate = await manager.findOne(MaterialPlate, { where: { id: l.plateId }, loadEagerRelations: false });
        if (!plate) {
          // Kalem bu arada tükendi/silindi: stoğu yeniden canlandırmayız.
          skipped++;
          continue;
        }
        const movement = { type: 'count' as const, refType: 'stock_count', refId: id, note: `Sayım: ${count.title}` };
        assertSheetCount(plate, Number(l.countedQty), Number(l.expectedQty));
        await this.assertSheetHere(manager, plate, l.warehouseId, Number(l.countedQty), Number(l.expectedQty));
        const missing = plate.measurementType === MeasurementType.AREA && Number(l.countedQty) === 0;
        if (missing && (await this.sheetElsewhere(manager, l.plateId, l.warehouseId))) {
          // Tabaka müşterinin ya da başka depoda: yalnız bu depodaki işletme stoğu kapanır, tabaka durur.
          delta = -(await this.levelOf(manager, l.plateId, l.warehouseId)) || 0;
        } else if (missing) {
          // Adedi zaten 0 kalmış tabaka da (eski sayımlar) böylece listeden kalkar.
          await this.plates.removeMissingSheet(manager, l.plateId, movement);
          await manager.update(StockCountLine, { id: l.id }, { appliedDelta: delta });
          applied++;
          continue;
        }
        if (delta === 0) {
          unchanged++;
          await manager.update(StockCountLine, { id: l.id }, { appliedDelta: 0 });
          continue;
        }
        await this.plates.adjustStock(l.plateId, l.warehouseId, delta, null, manager, true, movement);
        await manager.update(StockCountLine, { id: l.id }, { appliedDelta: delta });
        applied++;
      }
      await manager.update(StockCount, { id }, { status: 'approved', decidedById: actor.userId, decidedAt: ShopContext.now() });
      return { applied, unchanged, skipped, title: count.title };
    });
    await this.audit.record({
      action: 'approve',
      entity: 'stock_counts',
      entityId: id,
      summary: `Stok sayımı onaylandı: "${result.title}" (${result.applied} fark uygulandı, ${result.unchanged} aynı, ${result.skipped} atlandı)`,
    });
    return { applied: result.applied, unchanged: result.unchanged, skipped: result.skipped };
  }

  async cancel(id: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await this.openCount(manager, id, true);
      await manager.update(StockCount, { id }, { status: 'cancelled', decidedAt: ShopContext.now() });
    });
    await this.audit.record({ action: 'cancel', entity: 'stock_counts', entityId: id, summary: 'Stok sayımı iptal edildi' });
  }
}
