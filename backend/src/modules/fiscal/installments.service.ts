import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Not, Repository } from 'typeorm';
import { buildPaginatedResult, PaginatedResult } from '../../common/dto/paginated-result';
import { ShopContext } from '../../common/shop/shop-context';
import { roundMoney } from '../../common/utils/area.util';
import { toKurus } from '../../common/money/vat-calc';
import { CustomersService } from '../customers/services/customers.service';
import { PaymentsService } from '../customers/services/payments.service';
import { Installment, InstallmentPlan } from './entities/installment.entity';
import { linkInstallmentPayment, saveInstallmentPaid } from './installment-link';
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
    sortInstallments(p);
    // Her taksidin tahsilatları (tarih sırasıyla). Bu tablodan önce ödenmiş taksitte yalnız son tahsilat bilinir.
    const paid: { iid: string; id: string; amount: string; at: Date; method: string }[] = await this.rows.query(
      `SELECT DISTINCT i.id AS iid, y.id, y.base_amount AS amount, y.payment_date AS at, y.method
         FROM installments i
         LEFT JOIN installment_payments l ON l.installment_id = i.id AND l.deleted_at IS NULL
         JOIN payments y ON (y.id = l.payment_id OR y.id = i.payment_id) AND y.deleted_at IS NULL
        WHERE i.plan_id = $1 AND i.shop_id = $2 ORDER BY y.payment_date`,
      [id, ShopContext.requireShopId()],
    );
    return Object.assign(p, {
      installments: p.installments.map((i) => ({
        ...i,
        payments: paid.filter((x) => x.iid === i.id).map((x) => ({ id: x.id, amount: Number(x.amount), paymentDate: x.at, method: x.method })),
      })),
    });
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
    // Kalan, müşteri kilitliyken yeniden okunur: çift basış aynı taksite iki tahsilat yazıyordu.
    let row: Installment;
    await this.payments.create(
      plan.customerId,
      {
        amount,
        method: dto.method,
        paymentDate: dto.paymentDate,
        receivedById: dto.receivedById,
        bankAccountId: dto.bankAccountId,
        note: dto.note ?? `Taksit ${inst.seq}/${plan.installments.length}`,
      },
      {
        link: {
          check: async (manager) => {
            const active = await manager.findOne(InstallmentPlan, {
              where: { id: planId, status: 'active' },
              loadEagerRelations: false,
              lock: { mode: 'for_no_key_update' },
            });
            row = await manager.findOneOrFail(Installment, { where: { id: inst.id }, lock: { mode: 'for_no_key_update' } });
            const left = roundMoney(Number(row.amount) - Number(row.paidAmount));
            if (!active || toKurus(amount) > toKurus(left)) {
              throw new ConflictException('Bu taksit az önce ödendi ya da değişti. Sayfayı yenileyin.');
            }
          },
          attach: async (manager, payment) => {
            await linkInstallmentPayment(manager, row, payment.id);
            await saveInstallmentPaid(manager, row, Number(row.paidAmount) + amount);
          },
        },
      },
    );
    return this.findOne(planId);
  }

  async cancel(id: string): Promise<InstallmentPlan> {
    const plan = await this.findOne(id);
    // Koşullu yazılır: plan bu arada tamamlandıysa ya da taksiti ödendiyse eski okunan hali üstüne yazılmaz.
    const done = plan.status === 'completed' || !(await this.plans.update({ id, status: Not('completed') }, { status: 'cancelled' })).affected;
    if (done) throw new BadRequestException('Tamamlanmış plan iptal edilemez.');
    return this.findOne(id);
  }
}
