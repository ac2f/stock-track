import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, IsNull, Repository } from 'typeorm';
import { reportAmountSql } from '../../common/money/rate-sql';
import { CurrencyService } from '../currency/currency.service';
import { ShopContext } from '../../common/shop/shop-context';
import { ProcessingStatus } from '../../common/enums/processing-status.enum';
import { QuoteStatus } from '../../common/enums/quote-status.enum';
import { LOW_STOCK_SQL, LowStockRow } from '../materials/low-stock.util';
import { MaterialPlate } from '../materials/entities/material-plate.entity';
import { StockLevel } from '../materials/entities/stock-level.entity';
import { ProcessingJob } from '../processing/entities/processing-job.entity';
import { Quote } from '../quotes/entities/quote.entity';
import { stockUseOf } from '../processing/processing-calc.util';
import { jobQuantityUnit, saleQuantityUnit } from '../quotes/quote-measure';
import { MeasurementType } from '../../common/enums/measurement-type.enum';
import { SupplierAccountsService } from '../suppliers/supplier-accounts.service';
import { trDay } from '../../common/utils/tr-day.util';
import { SettingsService } from '../settings/settings.service';
import {
  NotificationChannel,
  NotificationType,
} from './enums/notification.enums';
import { MachineLoadService } from '../processing/services/machine-load.service';
import { NotificationsService } from './notifications.service';
import { ShopAccessService } from '../shops/shop-access.service';
import {
  buildMorningSummary,
  cutFits,
  plateText,
  SummaryLow,
  SummaryNeed,
} from './morning-summary.util';

/** Tedarikçi ödemesi vadesinden bu kadar gün önce özete girer. */
const DUE_DAYS = 7;

const TIME_ZONE = process.env.MORNING_SUMMARY_TZ || 'Europe/Istanbul';

/**
 * Sabah özeti: her sabah (MORNING_SUMMARY_CRON, varsayılan 08:00, Türkiye
 * saati) Telegram'a günün bekleyen işleri, gereken plakalar ve stok
 * durumu, vadesi gelen tedarikçi ödemeleri, azalan stok ve onaylanıp işe dönüşmemiş teklifler. Ayarlar'dan
 * açılır; SCHEDULER_ENABLED=false ise zamanlı gönderim çalışmaz.
 */
@Injectable()
export class MorningSummaryService {
  private readonly logger = new Logger(MorningSummaryService.name);
  private readonly schedulerEnabled: boolean;

  constructor(
    @InjectRepository(ProcessingJob)
    private readonly jobsRepo: Repository<ProcessingJob>,
    @InjectRepository(MaterialPlate)
    private readonly platesRepo: Repository<MaterialPlate>,
    @InjectRepository(StockLevel)
    private readonly levelsRepo: Repository<StockLevel>,
    @InjectRepository(Quote)
    private readonly quotesRepo: Repository<Quote>,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    private readonly shops: ShopAccessService,
    configService: ConfigService,
    private readonly dataSource: DataSource,
    private readonly suppliers: SupplierAccountsService,
    private readonly machineLoad: MachineLoadService,
    private readonly currency: CurrencyService,
  ) {
    this.schedulerEnabled =
      configService.get<boolean>('scheduler.enabled') ?? true;
  }

  @Cron(process.env.MORNING_SUMMARY_CRON || '0 8 * * *', {
    timeZone: TIME_ZONE,
  })
  async scheduled(): Promise<void> {
    if (!this.schedulerEnabled) return;
    // Her dükkânın özeti kendi sohbetine; özeti kapalı dükkân atlanır.
    await this.shops.forEachShop('Sabah özeti', async () => {
      if (!(await this.settings.getMorningSummary()).enabled) return;
      await this.send();
    });
  }

  /** Özeti üretir ve Telegram'a gönderir; gönderilen metni döner. */
  async send(): Promise<string> {
    const text = await this.build();
    await this.notifications.notify({
      type: NotificationType.MORNING_SUMMARY,
      subject: 'Sabah özeti',
      body: text,
      channels: [NotificationChannel.LOG, NotificationChannel.TELEGRAM],
    });
    this.logger.log('Sabah özeti gönderildi.');
    return text;
  }

  /** Özet metni (göndermeden). `supplierDues: false`: satın alma yetkisi olmayan bakıyor, tedarikçi borcu yazılmaz. */
  async build({ supplierDues = true } = {}): Promise<string> {
    const business = await this.settings.getBusiness();

    const jobs = await this.jobsRepo.find({
      where: {
        status: In([ProcessingStatus.PENDING, ProcessingStatus.IN_PROGRESS]),
        deletedAt: IsNull(),
      },
      relations: ['machine', 'customer'],
      order: { processedAt: 'ASC' },
      withDeleted: true, // tükenip stoktan kalkan tabakanın adı da yazılsın
    });

    const needs = await this.needsOf(jobs);

    const lowRows: LowStockRow[] = await this.platesRepo.query(LOW_STOCK_SQL, [ShopContext.requireShopId()]);
    const lowPlates = lowRows.length
      ? new Map((await this.platesRepo.find({ where: { id: In(lowRows.map((r) => r.id)) }, withDeleted: true })).map((p) => [p.id, p]))
      : new Map<string, MaterialPlate>();
    const low: SummaryLow[] = lowRows
      .filter((r) => lowPlates.has(r.id))
      .map((r) => ({ plate: plateText(lowPlates.get(r.id)!), inStock: Number(r.qty), reorderLevel: Number(r.reorder), unit: saleQuantityUnit(lowPlates.get(r.id)!.measurementType) }));

    const quotes = await this.quotesRepo.find({
      where: { status: QuoteStatus.ACCEPTED },
      order: { createdAt: 'ASC' },
    });

    const extras = await this.extras();
    const now = ShopContext.now();
    const dues = supplierDues ? await this.suppliers.dues(trDay(new Date(now.getTime() + DUE_DAYS * 86_400_000))) : [];

    const finish = new Map((await this.machineLoad.loads()).flatMap((m) => m.jobs.map((j) => [j.id, j.finishDay] as const)));

    return buildMorningSummary({
      ...extras,
      business: business.name,
      date: now,
      dues,
      timeZone: TIME_ZONE,
      jobs: jobs.map((j) => ({
        machine: j.machine?.name ?? null,
        customer: j.customer?.companyName || j.customer?.name || null,
        // hizmet işinde malzeme yok: işin adı
        plate: j.plate ? plateText(j.plate) : j.title?.trim() || 'Hizmet',
        quantity: Number(j.quantity),
        unit: jobQuantityUnit({
          qty_basis: j.billingUnit,
          qty_length: j.lengthM,
          qty_plate: j.plateId,
          qty_value: j.quantityValue,
          quantity: j.quantity,
        }),
        minutes: j.durationMinutes != null ? Number(j.durationMinutes) : null,
        promisedDate: j.promisedDate ?? null,
        finishDay: finish.get(j.id) ?? null,
      })),
      needs,
      low,
      quotes: quotes.map((q) => ({
        quoteNo: q.quoteNo,
        customer: q.buyerCustomer?.companyName || q.buyerCustomer?.name || '',
        total: Number(q.total),
        currency: q.currency,
      })),
    });
  }

  /** Bitince stoktan düşecek işlerin malzemesi: ne gerekiyor, stokta ne var (eksik olan önce). */
  private async needsOf(jobs: ProcessingJob[]): Promise<SummaryNeed[]> {
    // Malzemesi düşülmüş iş, hizmet işi ve stoktan düşmeyecek (deposuz) iş malzeme beklemez.
    const open = jobs.filter((j) => !j.stockConsumed && j.plateId && j.warehouseId);
    if (!open.length) return [];
    // Aynı teklifte satılan tabaka işin kendisidir: satışta stoktan düştü, "yok" uyarısı verilmesin.
    const sold: { id: string }[] = await this.dataSource.query(
      `SELECT j.id FROM processing_jobs j
         JOIN quotes q ON q.id = j.quote_id AND q.shop_id = j.shop_id
         JOIN sale_items si ON si.sale_id = q.converted_sale_id AND si.plate_id = j.plate_id AND si.deleted_at IS NULL
        WHERE j.id = ANY($1)`,
      [open.map((j) => j.id)],
    );
    const soldIds = new Set(sold.map((r) => r.id));
    const byPlate = new Map<string, ProcessingJob[]>();
    for (const j of open) byPlate.set(j.plateId!, [...(byPlate.get(j.plateId!) ?? []), j]);
    const ids = [...byPlate.keys()];
    const levels = await this.levelsRepo.find({ where: { plateId: In(ids) } });
    const stockBy = new Map<string, number>();
    for (const l of levels) stockBy.set(l.plateId, (stockBy.get(l.plateId) ?? 0) + Number(l.quantity));
    const plates = await this.platesRepo.find({ where: { id: In(ids) }, withDeleted: true });
    const needs: SummaryNeed[] = [];
    for (const p of plates) {
      const inStock = stockBy.get(p.id) ?? 0;
      const own = byPlate.get(p.id) ?? [];
      if (p.measurementType === MeasurementType.AREA) {
        const cuts = own.filter((j) => !soldIds.has(j.id));
        if (!cuts.length) continue;
        const sheet = !(inStock > 0) ? 'missing' : cuts.every((j) => j.consumeWhole || cutFits(p, j)) ? 'ok' : 'small';
        needs.push({ plate: plateText(p), needed: 1, inStock: sheet === 'ok' ? 1 : 0, sheet });
        continue;
      }
      const needed = own.reduce((n, j) => n + stockUseOf(p.measurementType, Number(j.quantity), j.lengthM), 0);
      needs.push({ plate: plateText(p), needed, inStock, unit: saleQuantityUnit(p.measurementType) });
    }
    return needs.sort((a, b) => b.needed - b.inStock - (a.needed - a.inStock));
  }

  /** Dünün tahsilat/cirosu, yanıt bekleyen teklifler ve bugünün tekrarlayan işleri. */
  private async extras(): Promise<{
    yesterday: { collected: number; turnover: number; currency: string };
    waitingQuotes: number;
    recurringToday: number;
  }> {
    const shopId = ShopContext.requireShopId();
    // Dün = Türkiye saatine göre önceki takvim günü.
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const end = new Date(`${today}T00:00:00+03:00`);
    const start = new Date(end.getTime() - 86_400_000);
    const one = async (sql: string, params: unknown[]): Promise<number> => {
      try {
        const [r]: { v: string | null }[] = await this.dataSource.query(sql, params);
        return Number(r?.v ?? 0);
      } catch {
        return 0; // özet, ek bilgi okunamasa da gönderilir
      }
    };
    const unit = (await this.currency.shopPrefs()).main;
    const inUnit = (amount: string, base: string, at: string) => reportAmountSql(unit, { currency: 'currency', amount, base, at }, shopId);
    const [collected, sales, jobs, waiting, recurring] = await Promise.all([
      one(
        `SELECT COALESCE(SUM(${inUnit('amount', 'base_amount', 'payment_date')}), 0) AS v FROM payments
          WHERE shop_id = $1 AND deleted_at IS NULL AND direction = 'incoming' AND payment_date >= $2 AND payment_date < $3`,
        [shopId, start, end],
      ),
      one(
        `SELECT COALESCE(SUM(${inUnit('sale_total', 'base_sale_total', 'sale_date')}), 0) AS v FROM sales
          WHERE shop_id = $1 AND deleted_at IS NULL AND sale_date >= $2 AND sale_date < $3`,
        [shopId, start, end],
      ),
      one(
        `SELECT COALESCE(SUM(${inUnit('total_cost', 'base_total_cost', 'completed_at')}), 0) AS v FROM processing_jobs
          WHERE shop_id = $1 AND deleted_at IS NULL AND status = 'completed' AND completed_at >= $2 AND completed_at < $3`,
        [shopId, start, end],
      ),
      one(`SELECT COUNT(*) AS v FROM quotes WHERE shop_id = $1 AND deleted_at IS NULL AND status = 'sent'`, [shopId]),
      one(
        `SELECT COUNT(*) AS v FROM recurring_jobs WHERE shop_id = $1 AND deleted_at IS NULL AND active AND last_run_on = $2::date`,
        [shopId, today],
      ),
    ]);
    return {
      yesterday: { collected: Math.round(collected * 100) / 100, turnover: Math.round((sales + jobs) * 100) / 100, currency: unit },
      waitingQuotes: waiting,
      recurringToday: recurring,
    };
  }
}
