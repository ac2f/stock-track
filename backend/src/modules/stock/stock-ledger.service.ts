import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, SelectQueryBuilder } from 'typeorm';
import { buildPaginatedResult, PaginatedResult } from '../../common/dto/paginated-result';
import { MeasurementType } from '../../common/enums/measurement-type.enum';
import { toCsv } from '../../common/utils/csv.util';
import { filterFrom, filterTo, trClockOf } from '../../common/utils/tr-day.util';
import { QueryMovementsDto } from './dto/stock.dto';
import { StockMovement } from './entities/stock-movement.entity';

/** Hareket türlerinin Türkçe etiketleri (CSV ve arayüz). */
export const MOVEMENT_LABELS: Record<string, string> = {
  initial: 'İlk giriş',
  purchase: 'Alış',
  sale: 'Satış',
  processing: 'İşleme',
  transfer_in: 'İşletmeler arası giriş',
  transfer_out: 'İşletmeler arası çıkış',
  ownership: 'Sahiplik devri',
  adjustment: 'Düzeltme',
  count: 'Sayım farkı',
  return: 'İade / iptal',
  depletion: 'Tükenme',
};

/** Hareketi doğuran belgenin Türkçe adı (CSV "Kaynak" sütunu). */
export const SOURCE_LABELS: Record<string, string> = {
  sale: 'Satış',
  processing_job: 'Üretim işi',
  purchase: 'Alış',
  shop_transfer: 'İşletmeler arası işlem',
  stock_count: 'Sayım',
  import: 'İçe aktarma',
  stock_entry: 'Silinen giriş',
};

/** Stok miktarının birimi. Tabakada miktar tabaka sayısıdır: 6 m²'lik bir tabakanın girişi "1 m2" yazmasın. */
export function stockUnitOf(plate?: { measurementType?: string; unitOfMeasure?: string | null } | null, unit = plate?.unitOfMeasure): string | null {
  return plate?.measurementType === MeasurementType.AREA ? 'adet' : unit ?? null;
}

const CSV_MAX_ROWS = 50_000;

/** Stok hareket defterini okur: kalem geçmişi, filtreli rapor, CSV. Yazma `recordMovement` ile (adjustStock). */
@Injectable()
export class StockLedgerService {
  constructor(
    @InjectRepository(StockMovement) private readonly repo: Repository<StockMovement>,
  ) {}

  private filtered(q: QueryMovementsDto): SelectQueryBuilder<StockMovement> {
    // Tükenip soft-delete olan kalemin geçmişi de görünür (withDeleted); dükkân süzgeci sorguda kendiliğinden.
    const qb = this.repo
      .createQueryBuilder('m')
      .withDeleted()
      .where('m.deleted_at IS NULL');
    if (q.plateId) qb.andWhere('m.plate_id = :plateId', { plateId: q.plateId });
    if (q.warehouseId) qb.andWhere('m.warehouse_id = :warehouseId', { warehouseId: q.warehouseId });
    if (q.type) qb.andWhere('m.type = :type', { type: q.type });
    if (q.refType) qb.andWhere('m.ref_type = :refType', { refType: q.refType });
    if (q.refId) qb.andWhere('m.ref_id = :refId', { refId: q.refId });
    if (q.userId) qb.andWhere('m.user_id = :userId', { userId: q.userId });
    if (q.from) qb.andWhere('m.created_at >= :from', { from: filterFrom(q.from) });
    if (q.to) qb.andWhere('m.created_at <= :to', { to: filterTo(q.to) });
    return qb.orderBy('m.createdAt', 'DESC').addOrderBy('m.id', 'DESC');
  }

  /** Kalem adı ürün türünden kurulur; süzgeçler bunlara bakmaz, yalnız gösterilecek satırlar için bağlanır. */
  private withPlate(qb: SelectQueryBuilder<StockMovement>): SelectQueryBuilder<StockMovement> {
    return qb
      .leftJoinAndSelect('m.plate', 'plate')
      .leftJoinAndSelect('plate.template', 'template')
      .leftJoinAndSelect('template.category', 'category')
      .leftJoinAndSelect('template.defaultSize', 'defaultSize');
  }

  async list(q: QueryMovementsDto): Promise<PaginatedResult<Record<string, unknown>>> {
    // Yüz binlerce harekette sayım ve sıralama yalnız hareket tablosunda yapılır.
    const [page, total] = await this.filtered(q)
      .select('m.id')
      .addSelect('m.createdAt')
      .skip((q.page - 1) * q.limit)
      .take(q.limit)
      .getManyAndCount();
    const rows = page.length
      ? await this.withPlate(this.filtered(q))
          .andWhere('m.id IN (:...ids)', { ids: page.map((m) => m.id) })
          .getMany()
      : [];
    return buildPaginatedResult(rows.map((r) => this.view(r)), total, q.page, q.limit);
  }

  /** Filtreli hareketleri CSV olarak verir (en çok 50 000 satır; hücreler formül enjeksiyonuna karşı kaçışlıdır). */
  async csv(q: QueryMovementsDto): Promise<string> {
    const rows = await this.withPlate(this.filtered(q)).take(CSV_MAX_ROWS).getMany();
    const head = ['Tarih', 'Kalem', 'Stok kodu', 'Tür', 'Miktar', 'Birim', 'Bakiye', 'Kaynak', 'Not'];
    const body = rows.map((r) => [
      `${trClockOf(r.createdAt).day} ${trClockOf(r.createdAt).time}`, // Türkiye saati (ekrandaki gibi)
      r.plate?.name ?? '',
      r.plate?.sku ?? '',
      MOVEMENT_LABELS[r.type] ?? r.type,
      Number(r.quantity),
      stockUnitOf(r.plate, r.unit) ?? '',
      Number(r.balanceAfter),
      r.refType ? SOURCE_LABELS[r.refType] ?? r.refType : '',
      r.note ?? '',
    ]);
    return toCsv([head, ...body]);
  }

  private view(r: StockMovement): Record<string, unknown> {
    return {
      id: r.id,
      createdAt: r.createdAt,
      plateId: r.plateId,
      plateName: r.plate?.name ?? null,
      sku: r.plate?.sku ?? null,
      warehouseId: r.warehouseId,
      ownerCustomerId: r.ownerCustomerId ?? null,
      type: r.type,
      typeLabel: MOVEMENT_LABELS[r.type] ?? r.type,
      quantity: Number(r.quantity),
      balanceAfter: Number(r.balanceAfter),
      unit: stockUnitOf(r.plate, r.unit),
      refType: r.refType ?? null,
      refId: r.refId ?? null,
      userId: r.userId ?? null,
      note: r.note ?? null,
    };
  }
}
