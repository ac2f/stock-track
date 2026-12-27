import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, DataSource, EntityManager, FindOptionsWhere, LessThan, Repository } from 'typeorm';
import { buildPaginatedResult, PaginatedResult } from '../../common/dto/paginated-result';
import { LedgerSourceType } from '../../common/enums/ledger-source-type.enum';
import { ShopContext } from '../../common/shop/shop-context';
import { roundMoney } from '../../common/utils/area.util';
import { CustomerAccountService } from '../customers/services/customer-account.service';
import { CustomersService } from '../customers/services/customers.service';
import { Cheque, CHEQUE_STATUS_LABELS, CHEQUE_TRANSITIONS, ChequeStatus } from './entities/cheque.entity';
import { CreateChequeDto, QueryChequeDto, UpdateChequeStatusDto } from './dto/cheque.dto';
import { trDay } from '../../common/utils/tr-day.util';

const today = (): string => trDay(ShopContext.now());

export interface PortfolioSummary {
  byStatus: Record<ChequeStatus, { count: number; amount: number }>;
  /** Portföydeki toplam tutar (henüz tahsil/ciro edilmemiş). */
  portfolioAmount: number;
  /** Portföyde vadesi geçmiş evrak. */
  overdue: { count: number; amount: number };
  /** Önümüzdeki 7 gün içinde vadesi gelen portföy evrakı. */
  dueSoon: { count: number; amount: number };
}

/** Çek/senet portföyü (docs/MALI.md § Çek ve senet). */
@Injectable()
export class ChequesService {
  constructor(
    @InjectRepository(Cheque) private readonly repo: Repository<Cheque>,
    private readonly dataSource: DataSource,
    private readonly customers: CustomersService,
    private readonly account: CustomerAccountService,
  ) {}

  /** Evrak kaydı + müşterinin alacaklanması TEK transaction'da. */
  async create(dto: CreateChequeDto): Promise<Cheque> {
    await this.customers.findOne(dto.customerId);
    const received = dto.receivedDate ?? today();
    if (dto.dueDate.slice(0, 10) < received.slice(0, 10) && dto.kind === 'note') {
      throw new BadRequestException('Senedin vadesi alınış gününden önce olamaz.');
    }
    return this.dataSource.transaction(async (manager) => {
      const saved = await manager.save(
        manager.create(Cheque, {
          customerId: dto.customerId,
          kind: dto.kind,
          serialNo: dto.serialNo.trim(),
          bankName: dto.bankName?.trim() || null,
          drawer: dto.drawer?.trim() || null,
          amount: roundMoney(dto.amount),
          receivedDate: received.slice(0, 10),
          dueDate: dto.dueDate.slice(0, 10),
          status: 'in_portfolio',
          note: dto.note?.trim() || null,
        }),
      );
      await this.account.applyCredit(manager, {
        customerId: dto.customerId,
        amount: saved.amount,
        sourceType: LedgerSourceType.PAYMENT,
        sourceId: saved.id,
        description: `${saved.kind === 'cheque' ? 'Çek' : 'Senet'} alındı (No ${saved.serialNo}, vade ${saved.dueDate})`,
        occurredAt: new Date(`${saved.receivedDate}T12:00:00`),
      });
      return saved;
    });
  }

  async findAll(query: QueryChequeDto): Promise<PaginatedResult<Cheque>> {
    const qb = this.repo.createQueryBuilder('c').leftJoinAndSelect('c.customer', 'customer').where('1 = 1');
    if (query.status) qb.andWhere('c.status = :status', { status: query.status });
    if (query.customerId) qb.andWhere('c.customer_id = :cid', { cid: query.customerId });
    if (query.dueFrom) qb.andWhere('c.due_date >= :from', { from: query.dueFrom.slice(0, 10) });
    if (query.dueTo) qb.andWhere('c.due_date <= :to', { to: query.dueTo.slice(0, 10) });
    if (query.overdue) {
      qb.andWhere("c.status = 'in_portfolio'").andWhere('c.due_date < :today', {
        today: today(),
      });
    }
    if (query.search?.trim()) {
      qb.andWhere(
        '(c.serial_no ILIKE :q OR c.drawer ILIKE :q OR c.bank_name ILIKE :q OR customer.name ILIKE :q)',
        {
          q: `%${query.search.trim()}%`,
        },
      );
    }
    const [items, total] = await qb
      .orderBy('c.dueDate', 'ASC')
      .addOrderBy('c.id', 'ASC')
      .skip(query.skip)
      .take(query.limit)
      .getManyAndCount();
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async findOne(id: string): Promise<Cheque> {
    const c = await this.repo.findOne({ where: { id } });
    if (!c) throw new NotFoundException('Çek/senet bulunamadı.');
    return c;
  }

  /**
   * Evrak satırını kilitleyip okur. Müşteri ilişkisi eager olduğundan ORM'in `lock` seçeneği dış birleşimde
   * hata verir; bu yüzden kilit düz sorguyla alınır, satır ilişkisiz okunur.
   */
  private async lockOne(manager: EntityManager, id: string): Promise<Cheque | null> {
    await manager.query(`SELECT 1 FROM cheques WHERE id = $1 AND shop_id = $2 FOR UPDATE`, [
      id,
      ShopContext.requireShopId(),
    ]);
    return manager.findOne(Cheque, { where: { id }, loadEagerRelations: false });
  }

  /** Durum geçişi. Karşılıksız çıkarsa müşteri aynı tutarla yeniden borçlanır. */
  async setStatus(id: string, dto: UpdateChequeStatusDto): Promise<Cheque> {
    return this.dataSource.transaction(async (manager) => {
      const c = await this.lockOne(manager, id);
      if (!c) throw new NotFoundException('Çek/senet bulunamadı.');
      if (!CHEQUE_TRANSITIONS[c.status].includes(dto.status)) {
        throw new BadRequestException(
          `"${CHEQUE_STATUS_LABELS[c.status]}" durumundaki evrak "${CHEQUE_STATUS_LABELS[dto.status]}" durumuna geçirilemez.`,
        );
      }
      if (dto.status === 'endorsed' && !dto.endorsedTo?.trim()) {
        throw new BadRequestException('Ciro edilen kişi/firma yazılmalıdır.');
      }
      const date = (dto.date ?? today()).slice(0, 10);
      c.status = dto.status;
      c.statusDate = date;
      if (dto.endorsedTo) c.endorsedTo = dto.endorsedTo.trim();
      if (dto.bankAccountId) c.bankAccountId = dto.bankAccountId;
      if (dto.note) c.note = [c.note, dto.note.trim()].filter(Boolean).join(' — ');
      const saved = await manager.save(c);
      if (dto.status === 'bounced') {
        await this.account.applyDebit(manager, {
          customerId: c.customerId,
          amount: Number(c.amount),
          sourceType: LedgerSourceType.PAYMENT,
          sourceId: c.id,
          description: `Karşılıksız ${c.kind === 'cheque' ? 'çek' : 'senet'} (No ${c.serialNo})`,
          occurredAt: new Date(`${date}T12:00:00`),
        });
      }
      return saved;
    });
  }

  /** Yalnız portföydeki (hiç işlem görmemiş) evrak silinir; alınırken yazılan cari hareketi de geri alınır. */
  async remove(id: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const c = await this.lockOne(manager, id);
      if (!c) throw new NotFoundException('Çek/senet bulunamadı.');
      if (c.status !== 'in_portfolio') {
        throw new BadRequestException('Yalnızca portföydeki evrak silinebilir.');
      }
      await this.account.removeBySource(manager, LedgerSourceType.PAYMENT, c.id);
      await this.account.recomputeBalances(manager, c.customerId);
      await manager.softDelete(Cheque, { id: c.id });
    });
  }

  async summary(): Promise<PortfolioSummary> {
    const rows: { status: ChequeStatus; count: string; amount: string }[] = await this.repo
      .createQueryBuilder('c')
      .select('c.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .addSelect('COALESCE(SUM(c.amount), 0)', 'amount')
      .groupBy('c.status')
      .getRawMany();
    const byStatus = {
      in_portfolio: { count: 0, amount: 0 },
      collected: { count: 0, amount: 0 },
      endorsed: { count: 0, amount: 0 },
      bounced: { count: 0, amount: 0 },
    } as PortfolioSummary['byStatus'];
    for (const r of rows) {
      byStatus[r.status] = {
        count: Number(r.count),
        amount: roundMoney(Number(r.amount)),
      };
    }
    const t = today();
    const soon = new Date(`${t}T00:00:00Z`);
    soon.setUTCDate(soon.getUTCDate() + 7);
    const range = async (where: FindOptionsWhere<Cheque>) => {
      const r: { count: string; amount: string } = (await this.repo
        .createQueryBuilder('c')
        .select('COUNT(*)', 'count')
        .addSelect('COALESCE(SUM(c.amount), 0)', 'amount')
        .where({ status: 'in_portfolio', ...where })
        .getRawOne()) as never;
      return { count: Number(r.count), amount: roundMoney(Number(r.amount)) };
    };
    return {
      byStatus,
      portfolioAmount: byStatus.in_portfolio.amount,
      overdue: await range({ dueDate: LessThan(t) }),
      dueSoon: await range({
        dueDate: Between(t, soon.toISOString().slice(0, 10)),
      }),
    };
  }
}
