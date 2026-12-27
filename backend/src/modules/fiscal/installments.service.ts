import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { buildPaginatedResult, PaginatedResult } from '../../common/dto/paginated-result';
import { ShopContext } from '../../common/shop/shop-context';
import { roundMoney } from '../../common/utils/area.util';
import { toKurus } from '../../common/money/vat-calc';
import { CustomersService } from '../customers/services/customers.service';
import { PaymentsService } from '../customers/services/payments.service';
import { Installment, InstallmentPlan } from './entities/installment.entity';
import { buildSchedule } from './installment-schedule';
import {
  CreateInstallmentPlanDto,
  PayInstallmentDto,
  QueryDueInstallmentsDto,
  QueryInstallmentPlanDto,
} from './dto/installment.dto';
import { trDay } from '../../common/utils/tr-day.util';

/** Taksitleri sıra numarasına göre dizer (ilişkili sıralama sayfalı sorguda güvenilmez). */
function sortInstallments(p: InstallmentPlan): InstallmentPlan {
  p.installments?.sort((a, b) => a.seq - b.seq);
  return p;
}

/** Taksitli tahsilat planı (docs/MALI.md § Taksit). */
@Injectable()
export class InstallmentsService {
  constructor(
    @InjectRepository(InstallmentPlan)
    private readonly plans: Repository<InstallmentPlan>,
    @InjectRepository(Installment)
    private readonly rows: Repository<Installment>,
    private readonly dataSource: DataSource,
    private readonly customers: CustomersService,
    private readonly payments: PaymentsService,
  ) {}

  async create(dto: CreateInstallmentPlanDto): Promise<InstallmentPlan> {
    await this.customers.findOne(dto.customerId);
    const schedule = buildSchedule(
      dto.totalAmount,
      dto.count,
      dto.firstDueDate.slice(0, 10),
      dto.intervalMonths ?? 1,
    );
    if (!schedule.length) throw new BadRequestException('Taksit planı oluşturulamadı.');
    const plan = this.plans.create({
      customerId: dto.customerId,
      saleId: dto.saleId ?? null,
      totalAmount: roundMoney(dto.totalAmount),
      status: 'active',
      note: dto.note?.trim() || null,
      installments: schedule.map((r) =>
        this.rows.create({
          seq: r.seq,
          dueDate: r.dueDate,
          amount: r.amount,
          paidAmount: 0,
        }),
      ),
    });
    const saved = await this.plans.save(plan);
    return this.findOne(saved.id);
  }

  async findAll(q: QueryInstallmentPlanDto): Promise<PaginatedResult<InstallmentPlan>> {
    const qb = this.plans
      .createQueryBuilder('p')
      .leftJoinAndSelect('p.customer', 'customer')
      .leftJoinAndSelect('p.installments', 'i')
      .where('1 = 1');
    if (q.customerId) qb.andWhere('p.customer_id = :cid', { cid: q.customerId });
    if (q.status) qb.andWhere('p.status = :st', { st: q.status });
    const [items, total] = await qb
      .orderBy('p.createdAt', 'DESC')
      .skip(q.skip)
      .take(q.limit)
      .getManyAndCount();
    items.forEach(sortInstallments);
    return buildPaginatedResult(items, total, q.page, q.limit);
  }

  async findOne(id: string): Promise<InstallmentPlan> {
    const p = await this.plans.findOne({ where: { id } });
    if (!p) throw new NotFoundException('Taksit planı bulunamadı.');
    return sortInstallments(p);
  }

  /** Vadesi gelmiş (ya da `until` gününe kadar) ödenmemiş taksitler — tahsilat takibi için. */
  async due(q: QueryDueInstallmentsDto): Promise<Installment[]> {
    const until = q.until ? q.until.slice(0, 10) : trDay(ShopContext.now());
    return this.rows
      .createQueryBuilder('i')
      .innerJoinAndSelect('i.plan', 'p')
      .innerJoinAndSelect('p.customer', 'c')
      .where("p.status = 'active'")
      .andWhere('i.paid_amount < i.amount')
      .andWhere('i.due_date <= :until', { until })
      .orderBy('i.dueDate', 'ASC')
      .take(q.limit ?? 200)
      .getMany();
  }

  /**
   * Taksit tahsilatı: gerçek bir müşteri tahsilatı kaydedilir (cari alacaklanır) ve taksite bağlanır.
   * Kısmi ödeme olur; kalandan fazlası reddedilir. Tüm taksitler ödenince plan 'completed' olur.
   */
  async pay(planId: string, installmentId: string, dto: PayInstallmentDto): Promise<InstallmentPlan> {
    const plan = await this.findOne(planId);
    if (plan.status !== 'active') throw new BadRequestException('Plan etkin değil.');
    const inst = plan.installments.find((i) => i.id === installmentId);
    if (!inst) throw new NotFoundException('Taksit bulunamadı.');
    const remaining = roundMoney(Number(inst.amount) - Number(inst.paidAmount));
    if (remaining <= 0) throw new BadRequestException('Bu taksit zaten ödenmiş.');
    const amount = roundMoney(dto.amount ?? remaining);
    if (toKurus(amount) > toKurus(remaining)) {
      throw new BadRequestException(`Tutar taksitin kalanını (${remaining.toFixed(2)}) aşamaz.`);
    }
    const { payment } = await this.payments.create(plan.customerId, {
      amount,
      method: dto.method,
      paymentDate: dto.paymentDate,
      receivedById: dto.receivedById,
      bankAccountId: dto.bankAccountId,
      note: dto.note ?? `Taksit ${inst.seq}/${plan.installments.length}`,
    });
    await this.dataSource.transaction(async (manager) => {
      const row = await manager.findOneOrFail(Installment, {
        where: { id: inst.id },
        lock: { mode: 'pessimistic_write' },
      });
      row.paidAmount = roundMoney(Number(row.paidAmount) + amount);
      row.paymentId = payment.id;
      if (toKurus(Number(row.paidAmount)) >= toKurus(Number(row.amount))) row.paidAt = ShopContext.now();
      await manager.save(row);
      const left = await manager
        .createQueryBuilder(Installment, 'i')
        .where('i.plan_id = :id', { id: planId })
        .andWhere('i.paid_amount < i.amount')
        .getCount();
      if (left === 0) await manager.update(InstallmentPlan, { id: planId }, { status: 'completed' });
    });
    return this.findOne(planId);
  }

  async cancel(id: string): Promise<InstallmentPlan> {
    const plan = await this.findOne(id);
    if (plan.status === 'completed') throw new BadRequestException('Tamamlanmış plan iptal edilemez.');
    plan.status = 'cancelled';
    await this.plans.save(plan);
    return this.findOne(id);
  }
}
