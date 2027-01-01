import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomInt } from 'crypto';
import { DataSource, Repository } from 'typeorm';
import { MeasurementType } from '../../common/enums/measurement-type.enum';
import { ShopContext } from '../../common/shop/shop-context';
import { LimitsService } from '../licensing/limits.service';
import { MaterialPlate } from '../materials/entities/material-plate.entity';
import { MaterialTemplate } from '../materials/entities/material-template.entity';
import {
  CalculateStrategyDto,
  CreatePriceStrategyDto,
  QuoteItemStrategyDto,
  StrategyLineDto,
  TestPriceStrategyDto,
  UpdatePriceStrategyDto,
} from './dto/price-strategy.dto';
import { CurrencyService } from '../currency/currency.service';
import { PriceStrategy } from './entities/price-strategy.entity';
import type { StoredStrategy } from './stored-strategy';
import {
  askManual,
  cleanDefinition,
  compileStrategy,
  runStrategy,
  StrategyDefinition,
  StrategyOutcome,
  SYSTEM_INPUTS,
  SystemValues,
} from './strategy-definition';

/** Karışan harf ve rakamlar (0/O, 1/I/L) yok: numara telefonda okunabilsin. */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const CODE_RE = /^FS-[0-9A-Z]{8}$/;

export function newStrategyCode(): string {
  return `FS-${Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')}`;
}

export function normalizeStrategyCode(raw: string): string {
  const s = raw.toUpperCase().replace(/[^0-9A-Z]/g, '');
  return `FS-${s.length > 8 && s.startsWith('FS') ? s.slice(2) : s}`;
}

const pos = (v: unknown): number | null => {
  const n = Number(v);
  return v != null && Number.isFinite(n) && n > 0 ? n : null;
};
const round4 = (n: number) => Math.round((n + Number.EPSILON) * 10_000) / 10_000;

@Injectable()
export class PriceStrategiesService {
  constructor(
    @InjectRepository(PriceStrategy) private readonly repo: Repository<PriceStrategy>,
    private readonly ds: DataSource,
    private readonly limits: LimitsService,
    private readonly currency: CurrencyService,
  ) {}

  async list() {
    const [items, slots] = await Promise.all([this.repo.find({ order: { createdAt: 'ASC' } }), this.limits.strategySlots(ShopContext.requireShopId())]);
    return { items: items.map((s) => this.view(s)), slots };
  }

  async get(id: string) {
    return this.view(await this.findOne(id));
  }

  /** Teklif hazırlayana: hangi stratejiler var, ne soruyorlar. Formül ve sabitler gönderilmez. */
  async usable() {
    const rows = await this.repo.find({ order: { createdAt: 'ASC' } });
    return rows.flatMap((s) => {
      const c = compileStrategy(s.definition);
      if (!c.ok) return [];
      return [
        {
          id: s.id,
          code: s.code,
          name: s.name,
          description: s.description ?? null,
          days: s.definition.days,
          system: c.compiled.system.map((x) => x.key),
          inputs: c.compiled.manual.map((m) => askManual(m.key, m.input)),
        },
      ];
    });
  }

  create(dto: CreatePriceStrategyDto, copiedFromCode: string | null = null) {
    const definition = this.checked(dto.definition);
    return this.ds.transaction(async (m) => {
      await this.limits.assertStrategySlot(m, ShopContext.requireShopId());
      const row = m.create(PriceStrategy, {
        code: await this.allocateCode(),
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        definition,
        copiedFromCode,
      });
      return this.view(await m.save(row));
    });
  }

  async update(id: string, dto: UpdatePriceStrategyDto) {
    const row = await this.findOne(id);
    if (dto.revision !== undefined && dto.revision !== row.revision) {
      throw new ConflictException('Bu strateji siz düzenlerken başka biri tarafından kaydedildi. Sayfayı yenileyip değişikliğinizi yeniden yapın.');
    }
    const patch = {
      ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
      ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
      ...(dto.definition !== undefined ? { definition: this.checked(dto.definition) as never } : {}),
      revision: row.revision + 1,
    };
    const { affected } = await this.repo.update({ id, revision: row.revision }, patch);
    if (!affected) throw new ConflictException('Bu strateji aynı anda başka biri tarafından kaydedildi. Sayfayı yenileyin.');
    return this.get(id);
  }

  /** Silinen stratejinin yeri açılır; onunla hazırlanmış teklifler kendi kopyalarını taşıdığından değişmez. */
  async remove(id: string): Promise<void> {
    const row = await this.findOne(id);
    await this.repo.update({ id }, { sharedAt: null });
    await this.repo.softDelete({ id: row.id });
  }

  // ── Paylaşma ──

  async setShared(id: string, on: boolean) {
    const row = await this.findOne(id);
    if (!!row.sharedAt !== on) await this.repo.update({ id }, { sharedAt: on ? ShopContext.now() : null });
    return this.get(id);
  }

  /** Kopyalamadan önce gösterilen bilgi: yalnız stratejinin kendisi (sahibi, müşterisi, teklifi yok). */
  async sharedPreview(rawCode: string) {
    const s = await this.findShared(rawCode);
    return {
      code: s.code,
      name: s.name,
      description: s.description ?? null,
      constants: s.definition.constants.length,
      inputs: s.definition.inputs.map((i) => i.name),
      steps: s.definition.steps.map((x) => x.name),
      own: s.shopId === ShopContext.requireShopId(),
    };
  }

  async copyShared(rawCode: string) {
    const s = await this.findShared(rawCode);
    if (s.shopId === ShopContext.requireShopId()) throw new BadRequestException('Bu strateji zaten sizin işletmenizde.');
    return this.create({ name: s.name, description: s.description, definition: s.definition as unknown as Record<string, unknown> }, s.code);
  }

  private async findShared(rawCode: string): Promise<PriceStrategy> {
    const code = normalizeStrategyCode(rawCode);
    const s = await ShopContext.unscoped(() => this.repo.findOne({ where: { code } }));
    // Olmayan, silinmiş ve paylaşıma kapalı numara aynı yanıtı alır.
    if (!s?.sharedAt) throw new NotFoundException('Bu numarayla paylaşılan bir strateji yok. Numara yanlış ya da sahibi paylaşımı kapatmış olabilir.');
    return s;
  }

  // ── Hesap ──

  /** Kaydetmeden deneme: tanım hatalıysa sorunlar, değilse adım adım sonuç. */
  test(dto: TestPriceStrategyDto) {
    const c = compileStrategy(cleanDefinition(dto.definition));
    if (!c.ok) return { valid: false as const, problems: c.problems };
    const asks = [
      ...c.compiled.system.map((s) => ({ key: s.key, name: s.name, label: s.label, unit: s.unit, type: s.type === 'text' ? 'text' : 'number', required: true, system: true })),
      ...c.compiled.manual.map((m) => askManual(m.key, m.input)),
    ];
    return { valid: true as const, asks, outcome: runStrategy(c.compiled, {}, dto.values ?? {}) };
  }

  /** Teklif formunda: kalemin ölçüleri ve müşteriyle hesap. Hiçbir şey kaydetmez. */
  async calculate(id: string, dto: CalculateStrategyDto) {
    const s = await this.findOne(id);
    return { code: s.code, name: s.name, ...(await this.inCurrency(await this.run(s.definition, dto.line, dto.customerId, dto.values ?? {}), dto.currency)) };
  }

  /** Strateji ₺ ile hesaplar; teklif başka birimdeyse sonuç bugünkü kurla çevrilir, dökümde son adım olarak görünür. */
  private async inCurrency(r: StrategyOutcome, currency?: string): Promise<StrategyOutcome> {
    if (!r.ok || !currency || currency === this.currency.baseCurrency) return r;
    const { amount: price, rate } = await this.currency.convert(r.price, this.currency.baseCurrency, currency);
    const kur = (1 / rate).toLocaleString('tr-TR', { maximumFractionDigits: 4 });
    return { ...r, price, steps: [...r.steps, { name: `${currency} karşılığı (1 ${currency} = ${kur} ${this.currency.baseCurrency})`, value: price }] };
  }

  private async run(def: StrategyDefinition, line: StrategyLineDto, customerId: string, values: Record<string, unknown>): Promise<StrategyOutcome> {
    const c = compileStrategy(def);
    if (!c.ok) throw new BadRequestException('Strateji hesaplanamıyor; Fiyat Stratejileri ekranından düzeltin.');
    const keys = new Set(c.compiled.system.map((s) => s.key));
    const system: SystemValues = { ...(await this.lineValues(line)) };
    if (keys.has('is sayisi') || keys.has('ciro')) Object.assign(system, await this.customerValues(customerId, def.days));
    return runStrategy(c.compiled, system, values);
  }

  /** Kalemden gelen değerler. Bilinmeyen boş kalır (0 değil): hesap onu sorar. */
  private async lineValues(line: StrategyLineDto): Promise<SystemValues> {
    // Tükenip stoktan kalkmış tabakanın türü ve kalınlığı da okunur.
    const plate = line.plateId ? await this.ds.getRepository(MaterialPlate).findOne({ where: { id: line.plateId }, withDeleted: true }) : null;
    const template = plate?.template ?? (line.templateId ? await this.ds.getRepository(MaterialTemplate).findOne({ where: { id: line.templateId }, withDeleted: true }) : null);
    const material = plate?.measurementType ?? template?.measurementType ?? null;
    const unit = line.billingUnit ?? plate?.measurementType ?? MeasurementType.AREA;
    const en = pos(line.widthMm) ?? pos(plate?.widthMm);
    const boy = pos(line.heightMm) ?? pos(plate?.heightMm);
    const adet = pos(line.quantity);
    const metres = pos(line.lengthMeters);
    return {
      en,
      boy,
      adet,
      m2: en && boy && adet ? pos(round4((en / 1000) * (boy / 1000) * adet)) : null,
      kalinlik: pos(plate?.thicknessMm) ?? pos(template?.defaultThickness?.valueMm),
      malzeme: template?.category?.name?.trim() || null,
      // Metreyle ücretlenen tabaka işinde metre kesim uzunluğudur; ruloda malzemenin boyudur, kesim metresi değil.
      metre: unit === MeasurementType.LENGTH && material !== MeasurementType.LENGTH && metres && adet ? round4(metres * adet) : null,
      dakika: unit === MeasurementType.TIME ? pos(line.durationMinutes) : null,
    };
  }

  /** Müşterinin son `days` günde TAMAMLANMIŞ işleme işleri: sayısı ve cirosu (0 gerçek bir değerdir). */
  private async customerValues(customerId: string, days: number): Promise<SystemValues> {
    const since = new Date(ShopContext.now().getTime() - days * 86_400_000);
    const [r]: { n: string; total: string }[] = await this.ds.query(
      `SELECT COUNT(*) AS n, COALESCE(SUM(base_total_cost), 0) AS total FROM processing_jobs
        WHERE shop_id = $1 AND customer_id = $2 AND deleted_at IS NULL AND status = 'completed'
          AND COALESCE(completed_at, processed_at) >= $3`,
      [ShopContext.requireShopId(), customerId, since],
    );
    return { 'is sayisi': Number(r.n), ciro: Number(r.total) };
  }

  /**
   * Kaydedilen teklif kalemine yazılacak kopya. Hesap sunucuda yeniden yapılır; ekranda görülen fiyat artık tutmuyorsa
   * (strateji ya da müşterinin geçmişi bu arada değişti) kayıt durur, kimse görmediği fiyatı kaydetmez.
   */
  async forQuoteLine(dto: QuoteItemStrategyDto, line: StrategyLineDto, customerId: string, lineNo: number, currency?: string): Promise<StoredStrategy> {
    // Yerel sunucudan aktarılan teklif merkezde geri çevrilmez: kişi o fiyatı görüp kaydetti.
    const replay = !!ShopContext.current()?.sync?.replay;
    const changed = (why: string) =>
      new ConflictException({ code: 'STRATEGY_CHANGED', message: `${lineNo}. kalem: ${why} Fiyatı yeniden hesaplayın ya da stratejiyi kaldırın.` });
    const s = dto.strategyId ? await this.repo.findOne({ where: { id: dto.strategyId }, withDeleted: replay }) : null;
    if (!s) throw changed('kullanılan fiyat stratejisi artık yok.');
    const r = await this.inCurrency(await this.run(s.definition, line, customerId, dto.values ?? {}), currency);
    if (!r.ok) throw new BadRequestException(`${lineNo}. kalem, fiyat stratejisi: ${r.message}`);
    if (!replay && dto.price !== undefined && Math.abs(dto.price - r.price) >= 0.005) {
      throw changed('ölçüler, müşterinin geçmişi ya da strateji hesaptan sonra değişti.');
    }
    return {
      strategyId: s.id,
      code: s.code,
      name: s.name,
      revision: s.revision,
      definition: s.definition,
      inputs: r.inputs,
      steps: r.steps,
      price: r.price,
      calculatedAt: ShopContext.now().toISOString(),
    };
  }

  private checked(raw: unknown): StrategyDefinition {
    const def = cleanDefinition(raw);
    const c = compileStrategy(def);
    if (c.ok) return def;
    const [p] = c.problems;
    const row = p.where === 'step' ? def.steps[p.index!]?.name : p.where === 'constant' ? def.constants[p.index!]?.name : p.where === 'input' ? def.inputs[p.index!]?.name : null;
    throw new BadRequestException({
      code: 'STRATEGY_INVALID',
      message: `Strateji kaydedilmedi. ${row ? `“${row}”: ` : ''}${p.message}`,
      details: { problems: c.problems },
    });
  }

  /** Yerelde üretilen numara merkeze aktarılınca aynı kalır (teklif çıktısına basılmış olabilir). */
  private async allocateCode(): Promise<string> {
    const taken = (code: string) => ShopContext.unscoped(() => this.repo.exist({ where: { code }, withDeleted: true }));
    const [kept] = ShopContext.takeKept('price_strategies.code', 1);
    let code = kept && CODE_RE.test(kept) && !(await taken(kept)) ? kept : newStrategyCode();
    while (code !== kept && (await taken(code))) code = newStrategyCode();
    ShopContext.noteKept('price_strategies.code', [code]);
    return code;
  }

  private async findOne(id: string): Promise<PriceStrategy> {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Fiyat stratejisi bulunamadı.');
    return row;
  }

  private view(s: PriceStrategy) {
    return {
      id: s.id,
      code: s.code,
      name: s.name,
      description: s.description ?? null,
      definition: s.definition,
      revision: s.revision,
      shared: !!s.sharedAt,
      copiedFromCode: s.copiedFromCode ?? null,
      updatedAt: s.updatedAt,
    };
  }

  /** Ekran için: formülde kullanılabilen sistem girdileri ve işletmenin malzeme türü adları. */
  async vocabulary() {
    const rows: { name: string }[] = await this.ds.query(
      `SELECT name FROM material_categories WHERE shop_id = $1 AND deleted_at IS NULL ORDER BY name LIMIT 200`,
      [ShopContext.requireShopId()],
    );
    return { system: SYSTEM_INPUTS.map(({ key, name, label, unit, type }) => ({ key, name, label, unit, type })), materials: rows.map((r) => r.name) };
  }
}
