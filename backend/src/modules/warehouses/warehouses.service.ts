import { createOrRevive, releaseDeletedKey } from '../../common/utils/create-or-revive';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';
import { StockLevel } from '../materials/entities/stock-level.entity';
import { Warehouse } from './entities/warehouse.entity';
import { CreateWarehouseDto } from './dto/create-warehouse.dto';
import { UpdateWarehouseDto } from './dto/update-warehouse.dto';

/** Düşülecek adet/metre/kg kalemi (tabaka ebattan düşer, depoya bakmaz). */
export interface StockNeed {
  plateId: string;
  quantity: number;
  ownerCustomerId?: string | null;
}

@Injectable()
export class WarehousesService {
  constructor(
    @InjectRepository(Warehouse)
    private readonly warehousesRepo: Repository<Warehouse>,
  ) {}

  create(dto: CreateWarehouseDto): Promise<Warehouse> {
    return createOrRevive(this.warehousesRepo, dto, ['code']);
  }

  findAll(): Promise<Warehouse[]> {
    return this.warehousesRepo.find({ order: { name: 'ASC' } });
  }

  async findOne(id: string, manager?: EntityManager): Promise<Warehouse> {
    const repo = manager ? manager.getRepository(Warehouse) : this.warehousesRepo;
    const warehouse = await repo.findOne({ where: { id } });
    if (!warehouse) {
      throw new NotFoundException('Depo bulunamadı.');
    }
    return warehouse;
  }

  /**
   * Varsayılan depoyu döndürür; yoksa verilen kodla oluşturur (idempotent).
   * Satın alma/işleme/satışta depo belirtilmediğinde kullanılır.
   * Opsiyonel EntityManager ile transaction içinden çağrılabilir.
   * `needs` verilirse ve varsayılan depodaki mal yetmiyorsa malın durduğu depo seçilir: ekranda depo
   * sorulmadığından ikinci depodaki mal "Mevcut: 0" denip satılamıyor, iş bitince stoktan düşmüyordu.
   */
  async resolveDefault(
    code: string,
    manager?: EntityManager,
    needs: StockNeed[] = [],
  ): Promise<Warehouse> {
    const repo = manager
      ? manager.getRepository(Warehouse)
      : this.warehousesRepo;
    let warehouse = await repo.findOne({ where: { code } });
    if (!warehouse) {
      warehouse = await createOrRevive(repo, { name: 'Merkez Depo', code, isActive: true }, ['code']);
    }
    return manager && needs.length ? this.holderOf(needs, warehouse, manager) : warehouse;
  }

  /** Kalemlerin en çoğunu karşılayan depo; eşitlikte varsayılan. */
  private async holderOf(needs: StockNeed[], fallback: Warehouse, manager: EntityManager): Promise<Warehouse> {
    const key = (plateId: string, owner?: string | null) => `${plateId}|${owner ?? ''}`;
    const wanted = new Map<string, number>();
    for (const n of needs) {
      const k = key(n.plateId, n.ownerCustomerId);
      wanted.set(k, (wanted.get(k) ?? 0) + Number(n.quantity));
    }
    const levels = await manager.find(StockLevel, {
      where: { plateId: In([...new Set(needs.map((n) => n.plateId))]) },
      loadEagerRelations: false,
    });
    const score = (id: string): [number, number] => {
      let covered = 0;
      let held = 0;
      for (const [k, qty] of wanted) {
        const level = levels.find((l) => l.warehouseId === id && key(l.plateId, l.ownerCustomerId) === k);
        const have = Math.max(0, Number(level?.quantity ?? 0));
        if (have >= qty) covered++;
        held += Math.min(have, qty) / qty;
      }
      return [covered, held];
    };
    let best = fallback;
    let top = score(fallback.id);
    if (top[0] === wanted.size) return fallback;
    for (const w of await manager.find(Warehouse, { where: { isActive: true }, order: { name: 'ASC' } })) {
      const s = score(w.id);
      if (s[0] > top[0] || (s[0] === top[0] && s[1] > top[1])) {
        best = w;
        top = s;
      }
    }
    return best;
  }

  async update(id: string, dto: UpdateWarehouseDto): Promise<Warehouse> {
    const warehouse = await this.findOne(id);
    await releaseDeletedKey(this.warehousesRepo, id, dto, 'code');
    Object.assign(warehouse, dto);
    return this.warehousesRepo.save(warehouse);
  }

  async remove(id: string): Promise<void> {
    const warehouse = await this.findOne(id);
    // İçinde mal varken silinirse o malın deposu görünmez olur, depoya göre sayılamaz.
    const [{ n }]: { n: number }[] = await this.warehousesRepo.query(
      `SELECT COUNT(*)::int AS n FROM stock_levels WHERE warehouse_id = $1 AND quantity <> 0 AND deleted_at IS NULL`,
      [id],
    );
    if (n > 0) throw new ConflictException(`Bu depoda ${n} kalem mal var; mal varken depo silinemez.`);
    await this.warehousesRepo.softRemove(warehouse);
  }
}
