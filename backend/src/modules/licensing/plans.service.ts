import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { DEFAULT_LIMITS, Limits } from '../../common/licensing/limits';
import { mergeFeatures, resolveFeatures, ShopFeatures } from '../../common/shop/shop-features';
import type { SyncConfig } from '../../config/configuration';
import { CreatePlanDto, UpdatePlanDto } from './dto/licensing.dto';
import { Plan } from './entities/plan.entity';

export interface PlanView {
  id: string;
  key: string;
  name: string;
  description: string | null;
  limits: Limits;
  /** Paketin açtığı/kapattığı özellikler (yazılmayan varsayılanına düşer). */
  features: ShopFeatures;
  durationDays: number | null;
  priceText: string | null;
  isActive: boolean;
  sortOrder: number;
  /** Bu paketteki ana işletme sayısı. */
  shopCount: number;
}

/** Kurulumda hazır gelen paketler (eski `shops.plan` değerleri: 'standard', 'deneme'). */
export const DEFAULT_PLANS: Array<Pick<Plan, 'key' | 'name' | 'description' | 'durationDays' | 'sortOrder'>> = [
  { key: 'deneme', name: 'Deneme', description: 'Kayıt sonrası deneme süresi.', durationDays: null, sortOrder: 0 },
  { key: 'standard', name: 'Standart', description: 'Tek işletme, 1 şube, 1 çalışan, 2 cihaz.', durationDays: null, sortOrder: 10 },
];

/** Paket anahtarı: küçük harf, rakam, tire/alt çizgi (işletmenin `plan` alanına yazılır). */
export const PLAN_KEY = /^[a-z0-9][a-z0-9_-]{1,39}$/;

/** Eski serbest metin plan adından anahtar (yalnız biçime uymayan eski değerler için). */
export function planKeyOf(raw: string): string {
  return (raw ?? '').trim();
}

/**
 * Paketler: sistem sahibinin tanımladığı limit/özellik/süre/fiyat bilgisi. İşletmeye `shops.plan` ile bağlanır.
 * Açılışta (merkezde) hazır paketler ve işletmelerde yazılı olup tanımı olmayan eski plan adları için varsayılan
 * limitli paket kaydı açılır (tekrarı zararsız) — var olan hiçbir işletmenin paketi boşa düşmez.
 */
@Injectable()
export class PlansService implements OnModuleInit {
  private readonly logger = new Logger(PlansService.name);

  constructor(
    @InjectRepository(Plan) private readonly plans: Repository<Plan>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly config: ConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (this.config.get<SyncConfig>('sync')?.role === 'replica') return;
    await this.ensureDefaults().catch((err) => this.logger.warn(`Paketler hazırlanamadı: ${(err as Error).message}`));
  }

  /** Tekrarı zararsız: eksik hazır paketleri ve işletmelerde geçen tanımsız plan adlarını ekler. */
  async ensureDefaults(): Promise<number> {
    let added = 0;
    const used: { plan: string }[] = await this.dataSource.query(
      `SELECT DISTINCT plan FROM shops WHERE plan IS NOT NULL AND plan <> ''`,
    );
    const wanted = [
      ...DEFAULT_PLANS,
      ...used
        .map((r) => planKeyOf(r.plan))
        .filter((k) => !DEFAULT_PLANS.some((d) => d.key === k))
        .map((k, i) => ({ key: k, name: k, description: 'Eski plan adından oluşturuldu.', durationDays: null, sortOrder: 100 + i })),
    ];
    for (const p of wanted) {
      const rows: unknown[] = await this.dataSource.query(
        `INSERT INTO plans (key, name, description, max_branches, max_employees, max_devices, max_stock_items,
                            max_pending_quotes, max_customers, max_showcase_featured, duration_days, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) ON CONFLICT (key) DO NOTHING RETURNING id`,
        [
          p.key,
          p.name,
          p.description,
          DEFAULT_LIMITS.branches,
          DEFAULT_LIMITS.employees,
          DEFAULT_LIMITS.devices,
          DEFAULT_LIMITS.stockItems,
          DEFAULT_LIMITS.pendingQuotes,
          DEFAULT_LIMITS.customers,
          DEFAULT_LIMITS.showcaseFeatured,
          p.durationDays,
          p.sortOrder,
        ],
      );
      added += rows.length;
    }
    if (added) this.logger.log(`${added} paket tanımı eklendi.`);
    return added;
  }

  async list(): Promise<PlanView[]> {
    const rows = await this.plans.find({ order: { sortOrder: 'ASC', name: 'ASC' } });
    const counts: { plan: string; n: string }[] = await this.dataSource.query(
      `SELECT plan, COUNT(*) AS n FROM shops WHERE deleted_at IS NULL AND parent_shop_id IS NULL GROUP BY plan`,
    );
    const by = new Map(counts.map((c) => [c.plan, Number(c.n)]));
    return rows.map((p) => this.view(p, by.get(p.key) ?? 0));
  }

  async byKey(key: string): Promise<Plan | null> {
    return this.plans.findOne({ where: { key } });
  }

  async create(dto: CreatePlanDto): Promise<PlanView> {
    if (!PLAN_KEY.test(dto.key)) throw new BadRequestException('Paket kodu küçük harf, rakam ve tire içermeli (2-40).');
    if (await this.plans.findOne({ where: { key: dto.key }, withDeleted: true })) {
      throw new ConflictException('Bu kodla bir paket zaten var.');
    }
    const p = this.plans.create({
      key: dto.key,
      name: dto.name.trim(),
      description: dto.description?.trim() || null,
      maxBranches: dto.maxBranches === undefined ? DEFAULT_LIMITS.branches : dto.maxBranches,
      maxEmployees: dto.maxEmployees === undefined ? DEFAULT_LIMITS.employees : dto.maxEmployees,
      maxDevices: dto.maxDevices === undefined ? DEFAULT_LIMITS.devices : dto.maxDevices,
      maxStockItems: dto.maxStockItems === undefined ? DEFAULT_LIMITS.stockItems : dto.maxStockItems,
      maxPendingQuotes: dto.maxPendingQuotes === undefined ? DEFAULT_LIMITS.pendingQuotes : dto.maxPendingQuotes,
      maxCustomers: dto.maxCustomers === undefined ? DEFAULT_LIMITS.customers : dto.maxCustomers,
      maxShowcaseFeatured: dto.maxShowcaseFeatured === undefined ? DEFAULT_LIMITS.showcaseFeatured : dto.maxShowcaseFeatured,
      maxPriceStrategies: dto.maxPriceStrategies === undefined ? DEFAULT_LIMITS.priceStrategies : dto.maxPriceStrategies,
      features: mergeFeatures({}, dto.features ?? {}),
      durationDays: dto.durationDays ?? null,
      priceText: dto.priceText?.trim() || null,
      isActive: dto.isActive ?? true,
      sortOrder: dto.sortOrder ?? 0,
    });
    return this.view(await this.plans.save(p), 0);
  }

  async update(id: string, dto: UpdatePlanDto): Promise<PlanView> {
    const p = await this.plans.findOne({ where: { id } });
    if (!p) throw new NotFoundException('Paket bulunamadı.');
    if (dto.name !== undefined) p.name = dto.name.trim();
    if (dto.description !== undefined) p.description = dto.description?.trim() || null;
    if (dto.maxBranches !== undefined) p.maxBranches = dto.maxBranches;
    if (dto.maxEmployees !== undefined) p.maxEmployees = dto.maxEmployees;
    if (dto.maxDevices !== undefined) p.maxDevices = dto.maxDevices;
    if (dto.maxStockItems !== undefined) p.maxStockItems = dto.maxStockItems;
    if (dto.maxPendingQuotes !== undefined) p.maxPendingQuotes = dto.maxPendingQuotes;
    if (dto.maxCustomers !== undefined) p.maxCustomers = dto.maxCustomers;
    if (dto.maxShowcaseFeatured !== undefined) p.maxShowcaseFeatured = dto.maxShowcaseFeatured;
    if (dto.maxPriceStrategies !== undefined) p.maxPriceStrategies = dto.maxPriceStrategies;
    if (dto.features !== undefined) p.features = mergeFeatures(p.features, dto.features);
    if (dto.durationDays !== undefined) p.durationDays = dto.durationDays;
    if (dto.priceText !== undefined) p.priceText = dto.priceText?.trim() || null;
    if (dto.isActive !== undefined) p.isActive = dto.isActive;
    if (dto.sortOrder !== undefined) p.sortOrder = dto.sortOrder;
    await this.plans.save(p);
    const [{ n }]: { n: string }[] = await this.dataSource.query(
      `SELECT COUNT(*) AS n FROM shops WHERE deleted_at IS NULL AND parent_shop_id IS NULL AND plan = $1`,
      [p.key],
    );
    return this.view(p, Number(n));
  }

  /** Kullanılmayan paket silinir; kullanılan paket silinmez (pasife alınır). */
  async remove(id: string): Promise<void> {
    const p = await this.plans.findOne({ where: { id } });
    if (!p) throw new NotFoundException('Paket bulunamadı.');
    const [{ n }]: { n: string }[] = await this.dataSource.query(
      `SELECT COUNT(*) AS n FROM shops WHERE deleted_at IS NULL AND plan = $1`,
      [p.key],
    );
    if (Number(n) > 0) throw new ConflictException(`Bu paket ${n} işletmede kullanılıyor; silmek yerine pasife alın.`);
    await this.plans.delete({ id });
  }

  private view(p: Plan, shopCount: number): PlanView {
    return {
      id: p.id,
      key: p.key,
      name: p.name,
      description: p.description ?? null,
      limits: {
        branches: p.maxBranches,
        employees: p.maxEmployees,
        devices: p.maxDevices,
        stockItems: p.maxStockItems,
        pendingQuotes: p.maxPendingQuotes,
        customers: p.maxCustomers,
        showcaseFeatured: p.maxShowcaseFeatured,
        priceStrategies: p.maxPriceStrategies,
        // Paket kolonu yok: işletmeye özel değerle değişir (Platform > limitler).
        notificationsPerDay: DEFAULT_LIMITS.notificationsPerDay,
      },
      features: resolveFeatures(p.features),
      durationDays: p.durationDays ?? null,
      priceText: p.priceText ?? null,
      isActive: p.isActive,
      sortOrder: p.sortOrder,
      shopCount,
    };
  }
}
