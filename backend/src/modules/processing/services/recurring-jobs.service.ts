import { writeChanged } from '../../../common/utils/update-columns.util';
import { ShopContext } from '../../../common/shop/shop-context';
import { stockTransaction } from '../../../common/shop/stock-transaction';
import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, LessThanOrEqual, Repository } from 'typeorm';
import { MeasurementType } from '../../../common/enums/measurement-type.enum';
import { isReplicaRole } from '../../sync/sync-role';
import { ShopAccessService } from '../../shops/shop-access.service';
import { Customer } from '../../customers/entities/customer.entity';
import { CreateRecurringJobDto, UpdateRecurringJobDto } from '../dto/recurring-job.dto';
import { RecurringJob } from '../entities/recurring-job.entity';
import { ProcessingService } from './processing.service';
import { nextAfter, todayIn } from './recurring-date.util';

const TIME_ZONE = process.env.MORNING_SUMMARY_TZ || 'Europe/Istanbul';

/**
 * Tekrarlayan işler: her sabah günü gelenler kuyruğa malzemesiz hizmet işi
 * olarak düşer (tamamlanınca faturalanır); sonraki gün ileri alınır.
 */
@Injectable()
export class RecurringJobsService {
  private readonly logger = new Logger(RecurringJobsService.name);

  constructor(
    @InjectRepository(RecurringJob) private readonly repo: Repository<RecurringJob>,
    @InjectRepository(Customer) private readonly customers: Repository<Customer>,
    private readonly dataSource: DataSource,
    private readonly processing: ProcessingService,
    private readonly shops: ShopAccessService,
  ) {}

  list(): Promise<RecurringJob[]> {
    return this.repo.find({ order: { active: 'DESC', nextRunOn: 'ASC' } });
  }

  private async get(id: string): Promise<RecurringJob> {
    const r = await this.repo.findOne({ where: { id } });
    if (!r) throw new NotFoundException('Tekrarlayan iş bulunamadı.');
    return r;
  }

  private async assertCustomer(id: string): Promise<void> {
    if (!(await this.customers.exist({ where: { id } }))) throw new NotFoundException('Müşteri bulunamadı.');
  }

  async create(dto: CreateRecurringJobDto, userId: string): Promise<RecurringJob> {
    await this.assertCustomer(dto.customerId);
    const r = this.repo.create({
      ...dto,
      title: dto.title.trim(),
      billingUnit: dto.billingUnit ?? MeasurementType.PIECE,
      quantity: dto.quantity ?? 1,
      every: dto.every ?? 1,
      nextRunOn: dto.nextRunOn.slice(0, 10),
      monthDay: Number(dto.nextRunOn.slice(8, 10)),
      active: dto.active ?? true,
      createdById: userId,
    });
    return this.get((await this.repo.save(r)).id);
  }

  async update(id: string, dto: UpdateRecurringJobDto): Promise<RecurringJob> {
    const r = await this.get(id);
    const before = { ...r };
    if (dto.customerId && dto.customerId !== r.customerId) await this.assertCustomer(dto.customerId);
    Object.assign(r, { ...dto, ...(dto.nextRunOn ? { nextRunOn: dto.nextRunOn.slice(0, 10) } : {}), ...(dto.title ? { title: dto.title.trim() } : {}) });
    // Form günü her kayıtta gönderir: gün değişmediyse ayın 31'i Şubat'taki 28'e dönmesin.
    if (dto.nextRunOn && dto.nextRunOn.slice(0, 10) !== String(before.nextRunOn).slice(0, 10)) r.monthDay = Number(dto.nextRunOn.slice(8, 10));
    // Yalnız değişen sütunlar: iş o sırada açılıyorsa ilerleyen sıradaki tarih geri yazılıp aynı iş ikinci kez açılmasın.
    await writeChanged(this.repo, before, r);
    return this.get(id);
  }

  async remove(id: string): Promise<void> {
    await this.repo.softRemove(await this.get(id));
  }

  /**
   * Şimdi bir iş oluşturur ve sonraki günü ileri alır; oluşturulan işin kimliğini döner. `seen`: düğmeye basanın
   * gördüğü sıradaki gün. O dönemin işi bu arada açıldıysa (sabah görevi, başka ekran ya da yerel sunucuda basılıp
   * merkeze sonradan ulaşan istek) ikinci iş açılmaz.
   */
  async runNow(id: string, today = todayIn(TIME_ZONE, ShopContext.now()), seen?: string): Promise<{ jobId: string; nextRunOn: string }> {
    const r = await this.get(id);
    if (seen && seen.slice(0, 10) !== String(r.nextRunOn).slice(0, 10)) {
      throw new ConflictException('Bu dönemin işi bu arada kuyruğa eklenmiş ya da günü değişmiş; ikinci kez eklenmedi.');
    }
    return this.run(r, today);
  }

  private async run(r: RecurringJob, today: string): Promise<{ jobId: string; nextRunOn: string }> {
    if (r.customer?.anonymizedAt) throw new ConflictException('Müşterinin bilgileri silinmiş; bu tekrarlayan iş çalıştırılamaz.');
    // Erken çalıştırmada da planlı günden ilerler: ayın 1'indeki iş 27'sine kaymaz.
    const nextRunOn = nextAfter(r.nextRunOn, today, r.period, r.every, r.monthDay);
    return stockTransaction(this.dataSource, async (manager) => {
      // Önce gün ileri alınır: aynı anda ikinci basış (ya da sabah görevi) aynı dönem için ikinci iş açamaz.
      const claimed = await manager.update(RecurringJob, { id: r.id, nextRunOn: r.nextRunOn }, { lastRunOn: today, nextRunOn });
      if (!claimed.affected) throw new ConflictException('Bu iş az önce kuyruğa eklendi.');
      const job = await this.processing.persist(
        manager,
        {
          title: r.title,
          serviceTypeId: r.serviceTypeId ?? undefined,
          customerId: r.customerId,
          billingUnit: r.billingUnit,
          quantity: Number(r.quantity),
          overrideRatePerUnit: Number(r.unitPrice),
          billOnCompletion: true,
          processedAt: today,
          note: [`Tekrarlayan iş (${r.period === 'week' ? 'haftalık' : 'aylık'})`, r.note?.trim() || null].filter(Boolean).join(' — '),
        },
        r.createdById,
      );
      return { jobId: job.id, nextRunOn };
    });
  }

  /** Bu dükkânda günü gelmiş etkin tekrarlayan işleri kuyruğa düşürür. */
  async runDue(today = todayIn(TIME_ZONE)): Promise<number> {
    const due = await this.repo.find({ where: { active: true, nextRunOn: LessThanOrEqual(today), customer: { anonymizedAt: IsNull() } } });
    let n = 0;
    for (const r of due) {
      try {
        await this.run(r, today);
        n++;
      } catch (e) {
        this.logger.warn(`Tekrarlayan iş oluşturulamadı (${r.id}): ${(e as Error).message}`);
      }
    }
    return n;
  }

  /** Bugün kuyruğa düşecek (düşmüş) tekrarlayan iş sayısı — sabah özeti için. */
  countDue(today = todayIn(TIME_ZONE)): Promise<number> {
    return this.repo.count({ where: { active: true, nextRunOn: LessThanOrEqual(today), customer: { anonymizedAt: IsNull() } } });
  }

  @Cron('40 6 * * *', { timeZone: TIME_ZONE })
  async sweep(): Promise<void> {
    if (isReplicaRole() || process.env.NODE_ENV === 'test') return;
    await this.shops.forEachShop('Tekrarlayan işler', async () => void (await this.runDue()));
  }
}
