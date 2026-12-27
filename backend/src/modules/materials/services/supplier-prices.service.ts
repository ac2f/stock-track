import { createOrRevive } from '../../../common/utils/create-or-revive';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ShopContext } from '../../../common/shop/shop-context';
import { roundMoney } from '../../../common/utils/area.util';
import { PriceUnit } from '../../../common/enums/price-unit.enum';
import { SuppliersService } from '../../suppliers/suppliers.service';
import { CurrencyService } from '../../currency/currency.service';
import { SupplierMaterialPrice } from '../entities/supplier-material-price.entity';
import { UpsertSupplierPriceDto } from '../dto/upsert-supplier-price.dto';
import { PlatesService } from './plates.service';

export interface PriceComparisonRow {
  supplierId: string;
  supplier: string;
  price: number;
  currency: string;
  unit: PriceUnit;
  updatedAt: Date;
}

export interface PriceComparison {
  plateId: string;
  cheapest: PriceComparisonRow | null;
  mostRecent: PriceComparisonRow | null;
  average: { amount: number; currency: string } | null;
  prices: PriceComparisonRow[];
}

@Injectable()
export class SupplierPricesService {
  constructor(
    @InjectRepository(SupplierMaterialPrice)
    private readonly pricesRepo: Repository<SupplierMaterialPrice>,
    private readonly platesService: PlatesService,
    private readonly suppliersService: SuppliersService,
    private readonly currencyService: CurrencyService,
  ) {}

  /**
   * Bir tedarikçinin bu plaka için fiyatını ekler veya günceller.
   * Her güncellemede priceUpdatedAt = şimdi yazılır → "en son ne zaman
   * güncellendi" bilgisi otomatik tutulur.
   */
  async upsert(
    plateId: string,
    dto: UpsertSupplierPriceDto,
  ): Promise<SupplierMaterialPrice> {
    await this.platesService.findOne(plateId);
    await this.suppliersService.findOne(dto.supplierId);

    const unit = dto.unit ?? PriceUnit.PER_PLATE;
    const price = await this.pricesRepo.findOne({
      where: { plateId, supplierId: dto.supplierId, unit },
    });

    if (price) {
      price.price = dto.price;
      price.currency = dto.currency ?? price.currency;
      price.note = dto.note ?? price.note;
      price.priceUpdatedAt = ShopContext.now();
    } else {
      return createOrRevive(
        this.pricesRepo,
        {
          plateId,
          supplierId: dto.supplierId,
          price: dto.price,
          currency: dto.currency ?? 'TRY',
          unit,
          note: dto.note,
          priceUpdatedAt: ShopContext.now(),
        },
        ['plateId', 'supplierId', 'unit'],
      );
    }
    return this.pricesRepo.save(price);
  }

  list(plateId: string): Promise<SupplierMaterialPrice[]> {
    return this.pricesRepo.find({
      where: { plateId },
      order: { price: 'ASC' },
    });
  }

  /**
   * Fiyat karşılaştırması: en ucuz tedarikçi, en güncel fiyat ve tüm satırlar.
   * Yalnızca aynı birimdeki (unit) fiyatlar adil biçimde karşılaştırılır.
   */
  async compare(
    plateId: string,
    unit: PriceUnit = PriceUnit.PER_PLATE,
  ): Promise<PriceComparison> {
    await this.platesService.findOne(plateId);
    const rows = await this.pricesRepo.find({
      where: { plateId, unit },
      order: { price: 'ASC' },
    });

    const mapped: PriceComparisonRow[] = rows.map((r) => ({
      supplierId: r.supplierId,
      supplier: r.supplier?.name ?? 'Bilinmeyen',
      price: Number(r.price),
      currency: r.currency,
      unit: r.unit,
      updatedAt: r.priceUpdatedAt,
    }));

    // Farklı para birimleri rakama göre değil baz para birimindeki karşılığıyla sıralanır (10 USD, 100 TL'den ucuz
    // değildir); kuru olmayan sona kalır. 0 fiyat "bilinmiyor" demektir: en ucuza ve ortalamaya girmez.
    const priced: { row: PriceComparisonRow; base: number | null }[] = [];
    for (const row of mapped) if (row.price > 0) priced.push({ row, base: await this.baseOf(row) });
    const cheapest = [...priced].sort((a, b) => (a.base ?? Infinity) - (b.base ?? Infinity) || 0)[0]?.row ?? null;
    const mostRecent = mapped.length
      ? [...mapped].sort(
          (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime(),
        )[0]
      : null;

    const average = this.averageOf(priced.map((p) => p.base));

    return { plateId, cheapest, mostRecent, average, prices: mapped };
  }

  /** Baz para birimine çevrilmiş fiyatların aritmetik ortalaması; kuru tanımsız olan (null) hariç, hiçbiri yoksa `null`. */
  private averageOf(bases: (number | null)[]): { amount: number; currency: string } | null {
    const converted = bases.filter((b): b is number => b != null);
    if (!converted.length) return null;
    const sum = converted.reduce((acc, v) => acc + v, 0);
    return {
      amount: roundMoney(sum / converted.length),
      currency: this.currencyService.baseCurrency,
    };
  }

  /** Baz para birimindeki karşılığı; kur tanımsızsa null. */
  private async baseOf(row: PriceComparisonRow): Promise<number | null> {
    try {
      return await this.currencyService.toBase(row.price, row.currency);
    } catch {
      return null;
    }
  }

  async remove(plateId: string, priceId: string): Promise<void> {
    const price = await this.pricesRepo.findOne({
      where: { id: priceId, plateId },
    });
    if (price) {
      await this.pricesRepo.softRemove(price);
    }
  }
}
