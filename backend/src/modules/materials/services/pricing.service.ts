import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { MeasurementType } from '../../../common/enums/measurement-type.enum';
import { PriceUnit } from '../../../common/enums/price-unit.enum';
import { roundMoney } from '../../../common/utils/area.util';
import { CurrencyService } from '../../currency/currency.service';
import { SettingsService } from '../../settings/settings.service';
import { MaterialPlate } from '../entities/material-plate.entity';
import { MaterialSize } from '../entities/material-size.entity';
import { MaterialTemplate } from '../entities/material-template.entity';
import { SupplierMaterialPrice } from '../entities/supplier-material-price.entity';
import { PriceRule } from '../entities/price-rule.entity';
import { PriceRulesService, supplierGone } from './price-rules.service';
import { PlateCost, PlateCostService } from './plate-cost.service';
import { ruleLabel } from '../price-rule-match.util';

/** Kaleme uyan fiyat çatısı ve referans fiyatı. */
export interface PricingRuleRef {
  id: string;
  /** "Pleksi · 2.8 mm · Beyaz" */
  label: string;
  supplierId: string | null;
  /** Referans malzemeci; boşsa işletmenin liste fiyatı. */
  supplierName: string | null;
  /** Referans fiyat — girildiği para biriminde ve çatının biriminde. */
  price: number;
  currency: string;
  unit: PriceUnit;
  /** Referans seçilmemiş, en ucuz fiyat alındı. */
  autoPicked: boolean;
  priceUpdatedAt: Date;
  /** Referansın bu kalemin ölçü birimine ve baz para birimine çevrilmiş hali. */
  unitPriceBase: number | null;
  /** Çatıya özel kâr yüzdesi (yoksa null). */
  markupPercent: number | null;
}

/** Tabakanın tam ebadı (mm). */
type SheetSize = Pick<MaterialSize, 'widthMm' | 'heightMm'>;

/** Bir malzemenin satış fiyatı önerisi ve piyasa karşılaştırması. */
export interface PlatePricing {
  plateId: string;
  /** Fiyatın hangi ölçü birimi üzerinden olduğu (m² / metre / adet). */
  unit: MeasurementType;
  /** Perakende (liste) birim fiyatı — GİRİLDİĞİ para biriminde. */
  retailPrice: number | null;
  /** Perakende fiyatın para birimi (TRY / USD / EUR). */
  retailCurrency: string;
  /** Perakende fiyatın baz para birimindeki karşılığı (çevrilemezse null). */
  retailPriceBase: number | null;
  /**
   * Önerinin dayandığı fiyat: kalemin kendi perakende fiyatı ('plate'), fiyat
   * çatısı ('rule') ya da hiçbiri (null → fiyat elle girilir).
   */
  priceSource: 'plate' | 'rule' | null;
  /** Kâr eklenmeden önceki birim fiyat (baz para biriminde, ölçü birimi başına). */
  basePrice: number | null;
  /**
   * Kaleme uyan en özel fiyat çatısı (kalem fiyatı öncelikli olsa da
   * gösterilir: "çatı fiyatı da var").
   */
  rule: PricingRuleRef | null;
  /** Sistemin baz para birimi — önerilen fiyat ve piyasa bu birimdedir. */
  baseCurrency: string;
  /** Uygulanan kâr yüzdesi (plakaya özel varsa o, yoksa genel ayar). */
  markupPercent: number;
  /** Kâr eklenmiş önerilen satış birim fiyatı. */
  suggestedUnitPrice: number | null;
  /** Malzemecilerin en ucuzu — aynı ölçü birimine çevrilmiş. */
  marketCheapest: number | null;
  /** Malzemecilerin ortalaması — aynı ölçü birimine çevrilmiş. */
  marketAverage: number | null;
  /**
   * Malzemecilerin en ucuzuna göre ne kadar uygun satıyoruz (%).
   * Pozitifse müşteri piyasadan bu oranda ucuza alıyor demektir; piyasadan
   * pahalıysak null döner (indirim yoktur).
   */
  discountPercent: number | null;
  /** Konsinye (başkasının malzemesi) satışında varsayılan komisyon yüzdesi. */
  commissionPercent: number;
  /** Satın almalardan alış maliyeti (alış kaydı yoksa null). */
  cost: PlateCost | null;
  /** Önerilen fiyatta alışa göre kâr yüzdesi (maliyet bilinmiyorsa null). */
  marginPercent: number | null;
}

/**
 * Aynı türdeki başka bir malzemenin perakende fiyatı — fiyatı olmayan bir
 * malzemeye "aynısını uygula" demek için listelenir.
 */
export interface RetailPriceSuggestion {
  plateId: string;
  name: string;
  brand: string | null;
  color: string | null;
  thicknessMm: number | null;
  retailPrice: number;
  retailCurrency: string;
  /** Baz para birimindeki karşılığı (kur tanımsızsa null). */
  retailPriceBase: number | null;
  /** Bu malzeme ile aynı kalınlıkta mı (en yakın eşleşme önce gelsin). */
  sameThickness: boolean;
}

/**
 * Satış fiyatlandırması.
 *
 * Kural: satış birim fiyatı = taban fiyat × (1 + kâr%). Taban fiyat kalemin
 * kendi perakende fiyatıdır; yoksa kaleme uyan en özel fiyat çatısının
 * referans fiyatı (son kurla TRY'ye çevrilir). Kâr yüzdesi plakaya özel
 * girilmişse o, yoksa çatınınki, yoksa ayarlardaki genel oran kullanılır.
 *
 * Ayrıca malzemecilerin (tedarikçi) fiyatlarıyla karşılaştırılır: bizim
 * fiyatımız daha düşükse aradaki fark "indirim yüzdesi" olarak teklif ve cari
 * ekranlarında gösterilir.
 *
 * Tedarikçi fiyatları tabaka başına (per_plate) girilebildiği için, ölçü birimi
 * m² olan malzemelerde standart tabaka alanına bölünerek m² fiyatına çevrilir —
 * aksi halde elma ile armut karşılaştırılırdı.
 */
@Injectable()
export class PricingService {
  constructor(
    @InjectRepository(MaterialPlate)
    private readonly platesRepo: Repository<MaterialPlate>,
    @InjectRepository(SupplierMaterialPrice)
    private readonly pricesRepo: Repository<SupplierMaterialPrice>,
    @InjectRepository(MaterialTemplate)
    private readonly templatesRepo: Repository<MaterialTemplate>,
    private readonly settings: SettingsService,
    private readonly currency: CurrencyService,
    private readonly rules: PriceRulesService,
    private readonly costs: PlateCostService,
    @InjectRepository(MaterialSize)
    private readonly sizesRepo: Repository<MaterialSize>,
  ) {}

  async forPlate(plateId: string): Promise<PlatePricing> {
    const plate = await this.platesRepo.findOne({
      where: { id: plateId },
      relations: { template: { defaultSize: true } },
    });
    if (!plate) {
      return this.empty(plateId);
    }
    const [prices, settings, rules, costs] = await Promise.all([
      this.pricesRepo.find({ where: { plateId } }),
      this.settings.getPricing(),
      this.rules.activeRules(),
      this.costs.forPlates([plateId]),
    ]);
    const sheets = await this.sheetSizes([plate]);
    return this.compute(plate, prices, settings, rules, costs[plateId] ?? null, null, sheets);
  }

  /**
   * Stoksuz (serbest) teklif kalemi için fiyat: stokta kalem yok, ürün türünün özellikleriyle (marka, renk,
   * kalınlık, standart ebat) uyan en özel fiyat çatısı — ya da `ruleId` ile elle seçilen çatı. Sonuç
   * plaka fiyatıyla aynı biçimdedir (`plateId` = "template:<id>").
   */
  async forTemplate(templateId: string, ruleId?: string | null): Promise<PlatePricing> {
    const template = await this.templatesRepo.findOne({ where: { id: templateId } });
    if (!template) throw new NotFoundException('Ürün türü bulunamadı.');
    const plate = this.platesRepo.create({
      template,
      templateId: template.id,
      measurementType: template.measurementType,
      retailPrice: null,
      markupPercent: null,
    });
    plate.id = `template:${template.id}`;
    const [settings, rules] = await Promise.all([this.settings.getPricing(), this.rules.activeRules()]);
    const forced = ruleId ? rules.find((r) => r.id === ruleId) ?? (await this.rules.findOne(ruleId)) : null;
    if (forced && forced.categoryId !== template.categoryId) {
      throw new BadRequestException('Seçilen fiyat çatısı bu ürün türünün malzeme türüne ait değil.');
    }
    return this.compute(plate, [], settings, rules, null, forced);
  }

  /** Birden çok plaka için tek turda fiyatlandırma (teklif ekranı listesi). */
  async forPlates(plateIds: string[]): Promise<Record<string, PlatePricing>> {
    if (!plateIds.length) return {};
    const [plates, prices, settings, rules, costs] = await Promise.all([
      this.platesRepo.find({
        where: { id: In(plateIds) },
        relations: { template: { defaultSize: true } },
      }),
      this.pricesRepo
        .createQueryBuilder('p')
        .where('p.plate_id IN (:...ids)', { ids: plateIds })
        .getMany(),
      this.settings.getPricing(),
      this.rules.activeRules(),
      this.costs.forPlates(plateIds),
    ]);
    const sheets = await this.sheetSizes(plates);
    const byPlate = new Map<string, SupplierMaterialPrice[]>();
    for (const row of prices) {
      const list = byPlate.get(row.plateId);
      if (list) list.push(row);
      else byPlate.set(row.plateId, [row]);
    }
    const result: Record<string, PlatePricing> = {};
    for (const plate of plates) {
      result[plate.id] = await this.compute(
        plate,
        byPlate.get(plate.id) ?? [],
        settings,
        rules,
        costs[plate.id] ?? null,
        null,
        sheets,
      );
    }
    return result;
  }

  /**
   * Perakende fiyatı girer/günceller. Para birimi TRY (varsayılan), USD veya
   * EUR olabilir; hesaplarda baz para birimine çevrilir.
   */
  async setRetailPrice(
    plateId: string,
    input: { retailPrice: number; currency?: string; markupPercent?: number | null },
  ): Promise<PlatePricing> {
    const plate = await this.platesRepo.findOne({ where: { id: plateId } });
    if (!plate) {
      throw new NotFoundException('Stok kalemi bulunamadı.');
    }
    // Yalnız fiyat alanları yazılır: stok adedi bu arada değişmiş olabilir (bkz. definedFields).
    await this.platesRepo.update(plateId, {
      retailPrice: input.retailPrice,
      retailCurrency: (input.currency ?? this.currency.baseCurrency).toUpperCase(),
      ...(input.markupPercent !== undefined && { markupPercent: input.markupPercent }),
    });
    return this.forPlate(plateId);
  }

  /**
   * Kalemin kendi perakende fiyatını (ve kâr yüzdesini) kaldırır; öneri
   * varsa fiyat çatısından gelir.
   */
  async clearRetailPrice(plateId: string): Promise<PlatePricing> {
    const plate = await this.platesRepo.findOne({ where: { id: plateId } });
    if (!plate) {
      throw new NotFoundException('Stok kalemi bulunamadı.');
    }
    await this.platesRepo.update(plateId, { retailPrice: null, markupPercent: null });
    return this.forPlate(plateId);
  }

  /**
   * Aynı ÜRÜN TÜRÜNDEKİ (marka/renk farklı olabilir) fiyatı tanımlı
   * malzemeleri listeler. Kullanıcı bunlardan birinin fiyatını, fiyatı
   * olmayan malzemeye uygulayabilir.
   *
   * Aynı kalınlıktakiler önce gelir — en yakın karşılık genelde odur.
   */
  async retailSuggestions(plateId: string): Promise<RetailPriceSuggestion[]> {
    const plate = await this.platesRepo.findOne({
      where: { id: plateId },
      relations: { template: true },
    });
    if (!plate?.template) return [];

    // Her tabaka ayrı kayıttır: önce veri tabanında malzeme başına bir kayda indirilir, yoksa aynı
    // malzemenin 40 tabakası sınırı doldurup öteki fiyatları listeden düşürür.
    const picked = await this.platesRepo
      .createQueryBuilder('p')
      .select('p.id', 'id')
      .distinctOn(['p.brand_id', 'p.brand', 'p.color_id', 'p.color', 'p.thickness_id', 'p.retail_price', 'p.retail_currency'])
      .innerJoin('p.template', 't')
      .where('t.category_id = :categoryId', {
        categoryId: plate.template.categoryId,
      })
      .andWhere('p.retail_price IS NOT NULL')
      .andWhere('p.id != :id', { id: plateId })
      .orderBy('p.brand_id')
      .addOrderBy('p.brand')
      .addOrderBy('p.color_id')
      .addOrderBy('p.color')
      .addOrderBy('p.thickness_id')
      .addOrderBy('p.retail_price')
      .addOrderBy('p.retail_currency')
      .addOrderBy('p.updated_at', 'DESC')
      .getRawMany<{ id: string }>();
    if (!picked.length) return [];
    // `find` türü de yükler; ad ondan türer.
    const siblings = await this.platesRepo.find({
      where: { id: In(picked.map((r) => r.id)) },
      order: { updatedAt: 'DESC' },
      take: 40,
    });

    // Aynı malzemenin farklı parçaları aynı fiyatı taşır → tek satır göster.
    const seen = new Set<string>();
    const rows: RetailPriceSuggestion[] = [];
    for (const s of siblings) {
      const key = [
        s.brandId ?? s.brand ?? '',
        s.colorId ?? s.color ?? '',
        s.thicknessId ?? '',
        Number(s.retailPrice),
        s.retailCurrency,
      ].join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      const price = Number(s.retailPrice);
      const currency = (s.retailCurrency || this.currency.baseCurrency).toUpperCase();
      rows.push({
        plateId: s.id,
        name: s.name,
        brand: s.brand ?? null,
        color: s.color ?? null,
        thicknessMm: s.thicknessMm != null ? Number(s.thicknessMm) : null,
        retailPrice: price,
        retailCurrency: currency,
        retailPriceBase: await this.toBase(price, currency),
        sameThickness:
          s.thicknessId != null && s.thicknessId === plate.thicknessId,
      });
    }
    // Aynı kalınlıktakiler üstte.
    return rows.sort(
      (a, b) => Number(b.sameThickness) - Number(a.sameThickness),
    );
  }

  // ── Hesap ───────────────────────────────────────────────────────────
  private async compute(
    plate: MaterialPlate,
    prices: SupplierMaterialPrice[],
    settings: { saleMarkupPercent: number; consignmentCommissionPercent: number },
    rules: PriceRule[],
    cost: PlateCost | null = null,
    forcedRule: PriceRule | null = null,
    sheets: Map<string, SheetSize> = new Map(),
  ): Promise<PlatePricing> {
    const unit = (plate.measurementType ?? MeasurementType.AREA) as MeasurementType;
    const sheet = this.sheetOf(plate, sheets);
    const retailPrice =
      plate.retailPrice != null ? Number(plate.retailPrice) : null;
    const retailCurrency = (plate.retailCurrency || this.currency.baseCurrency)
      .toUpperCase();
    // Fiyat dövizle girilmiş olabilir; hesap her zaman baz para biriminde.
    const retailPriceBase =
      retailPrice == null ? null : await this.toBase(retailPrice, retailCurrency);

    // Fiyat çatısı: kaleme uyan en özel çatının referans fiyatı (son kurla
    // baz para birimine, sonra kalemin ölçü birimine çevrilir).
    const matched = forcedRule ?? this.rules.ruleFor(rules, plate);
    let rule: PricingRuleRef | null = null;
    if (matched) {
      const ref = await this.rules.referenceOf(matched);
      if (ref) {
        rule = {
          id: matched.id,
          label: ruleLabel(matched),
          supplierId: ref.supplierId,
          supplierName: ref.supplierName,
          price: ref.price,
          currency: ref.currency,
          unit: matched.unit,
          autoPicked: ref.autoPicked,
          priceUpdatedAt: ref.priceUpdatedAt,
          unitPriceBase:
            ref.priceBase == null
              ? null
              : this.roundOrNull(this.toUnitPrice(ref.priceBase, matched.unit, unit, matched.size ?? sheet)),
          markupPercent:
            matched.markupPercent != null ? Number(matched.markupPercent) : null,
        };
      }
    }

    // Öncelik: kalemin kendi fiyatı (en özel) → fiyat çatısı → yok.
    let priceSource: PlatePricing['priceSource'] = null;
    let basePrice: number | null = null;
    if (retailPriceBase != null) {
      priceSource = 'plate';
      basePrice = retailPriceBase;
    } else if (rule?.unitPriceBase != null) {
      priceSource = 'rule';
      basePrice = rule.unitPriceBase;
    }

    const markupPercent =
      plate.markupPercent != null
        ? Number(plate.markupPercent)
        : priceSource === 'rule' && rule?.markupPercent != null
          ? rule.markupPercent
          : Number(settings.saleMarkupPercent ?? 0);

    const suggestedUnitPrice =
      basePrice == null ? null : roundMoney(basePrice * (1 + markupPercent / 100));

    // Malzemeci fiyatları: kaleme girilenler + uyan çatıdakiler; hepsi baz
    // para birimine ve kalemin ölçü birimine çevrilir.
    const converted: number[] = [];
    for (const p of prices) {
      const base = await this.toBase(Number(p.price), (p.currency || this.currency.baseCurrency).toUpperCase());
      const v = base == null ? null : this.toUnitPrice(base, p.unit, unit, sheet);
      if (v != null && v > 0) converted.push(v);
    }
    for (const e of matched?.entries ?? []) {
      if (supplierGone(e)) continue;
      const base = await this.toBase(Number(e.price), (e.currency || this.currency.baseCurrency).toUpperCase());
      const v = base == null ? null : this.toUnitPrice(base, matched!.unit, unit, matched!.size ?? sheet);
      if (v != null && v > 0) converted.push(v);
    }

    const marketCheapest = converted.length ? Math.min(...converted) : null;
    const marketAverage = converted.length
      ? roundMoney(converted.reduce((a, b) => a + b, 0) / converted.length)
      : null;

    // Piyasadan ucuz muyuz? Değilsek indirim yok (null).
    const discountPercent =
      suggestedUnitPrice != null && marketCheapest && suggestedUnitPrice < marketCheapest
        ? Math.round((1 - suggestedUnitPrice / marketCheapest) * 1000) / 10
        : null;

    return {
      plateId: plate.id,
      unit,
      retailPrice,
      retailCurrency,
      retailPriceBase,
      priceSource,
      basePrice,
      rule,
      baseCurrency: this.currency.baseCurrency,
      markupPercent,
      suggestedUnitPrice,
      marketCheapest: marketCheapest != null ? roundMoney(marketCheapest) : null,
      marketAverage,
      discountPercent,
      commissionPercent: Number(settings.consignmentCommissionPercent ?? 0),
      cost,
      marginPercent:
        suggestedUnitPrice != null && cost?.unitCost
          ? Math.round(((suggestedUnitPrice - cost.unitCost) / cost.unitCost) * 1000) / 10
          : null,
    };
  }

  private roundOrNull(v: number | null): number | null {
    return v == null ? null : roundMoney(v);
  }

  /**
   * Tedarikçi fiyatını malzemenin ölçü birimine çevirir.
   * Tabaka başına fiyat, fiyatın geçerli olduğu tabakanın alanına bölünerek m² fiyatı olur.
   * Çevrilemiyorsa (alan bilinmiyor) null döner ve karşılaştırmaya girmez.
   */
  private toUnitPrice(
    price: number,
    from: PriceUnit,
    to: MeasurementType,
    sheet: SheetSize | null,
  ): number | null {
    if (to === MeasurementType.AREA) {
      if (from === PriceUnit.PER_M2) return price;
      if (from === PriceUnit.PER_PLATE) {
        const area = (Number(sheet?.widthMm) / 1000) * (Number(sheet?.heightMm) / 1000);
        return area > 0 ? price / area : null;
      }
      return null;
    }
    if (to === MeasurementType.LENGTH) {
      return from === PriceUnit.PER_METER ? price : null;
    }
    // Adet/kg bazlı malzemelerde tabaka başına fiyat doğrudan kullanılır.
    if (from === PriceUnit.PER_PLATE) return price;
    if (to === MeasurementType.WEIGHT && from === PriceUnit.PER_KG) return price;
    return null;
  }

  /** Tutarı baz para birimine çevirir; kur tanımlı değilse null döner. */
  private async toBase(amount: number, from: string): Promise<number | null> {
    if (from === this.currency.baseCurrency.toUpperCase()) return amount;
    try {
      return roundMoney(await this.currency.toBase(amount, from));
    } catch {
      // Kur tanımsız — satış fiyatı önerilmez, kullanıcı elle girer.
      return null;
    }
  }

  /** Kalemlerin kendi tabaka ebatları (ürün türünün standardından farklı olanlar), kimliğe göre. */
  private async sheetSizes(plates: MaterialPlate[]): Promise<Map<string, SheetSize>> {
    const ids = [...new Set(plates.filter((p) => p.sizeId && p.sizeId !== p.template?.defaultSizeId).map((p) => p.sizeId!))];
    if (!ids.length) return new Map();
    const rows = await this.sizesRepo.find({ where: { id: In(ids) }, withDeleted: true });
    return new Map(rows.map((r) => [r.id, r]));
  }

  /**
   * Kalemin tam tabakası: kendi ebadı, yoksa ürün türünün standardı. Kalan (kesilmiş) ölçü yalnız ikisi de
   * bilinmiyorsa kullanılır: kesildikçe küçülen alana bölünen tabaka fiyatı m² fiyatını şişirir.
   */
  private sheetOf(plate: MaterialPlate, sheets: Map<string, SheetSize>): SheetSize | null {
    const std = (plate.sizeId ? sheets.get(plate.sizeId) : null) ?? plate.template?.defaultSize;
    if (std) return std;
    return plate.widthMm && plate.heightMm ? { widthMm: Number(plate.widthMm), heightMm: Number(plate.heightMm) } : null;
  }

  private empty(plateId: string): PlatePricing {
    return {
      plateId,
      unit: MeasurementType.AREA,
      retailPrice: null,
      retailCurrency: this.currency.baseCurrency,
      retailPriceBase: null,
      priceSource: null,
      basePrice: null,
      rule: null,
      baseCurrency: this.currency.baseCurrency,
      markupPercent: 0,
      suggestedUnitPrice: null,
      marketCheapest: null,
      marketAverage: null,
      discountPercent: null,
      commissionPercent: 0,
      cost: null,
      marginPercent: null,
    };
  }
}
