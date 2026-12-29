import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PaymentDirection } from '../../../common/enums/payment-direction.enum';
import { Customer } from '../../customers/entities/customer.entity';
import { Payment } from '../../customers/entities/payment.entity';
import { ProcessingJob } from '../../processing/entities/processing-job.entity';
import { ShopContext } from '../../../common/shop/shop-context';
import { LOW_STOCK_SQL, LowStockRow } from '../../materials/low-stock.util';
import { MaterialPlate } from '../../materials/entities/material-plate.entity';
import { Sale } from '../../sales/entities/sale.entity';
import { ExpensesService } from '../../expenses/expenses.service';
import { reportPeriod, todayPeriod } from '../report-period';
import { roundMoney } from '../../../common/utils/area.util';
import { SupplierAccountsService } from '../../suppliers/supplier-accounts.service';
import { netSaleSql } from '../../sales/sale-calc.util';
import { ProfitAnalysisService } from './profit-analysis.service';

export interface DashboardSummary {
  baseCurrency: string;
  totalReceivable: number; // müşterilerden toplam alacak
  totalPayable: number; // sahiplere borç + tedarikçi borcu + bekleyen sürekli giderler
  supplierPayable: number; // tedarikçilere borç (baz para)
  /** Dövizli tedarikçi borcu: kura çevrilmez, toplama katılmaz, ayrıca yazılır. */
  supplierPayableOther: { currency: string; amount: number }[];
  pendingExpenses: number; // bu ay ödenmemiş sürekli giderler (kira vb.)
  todayCollected: number;
  monthCollected: number;
  monthProcessingRevenue: number;
  monthSalesTurnover: number;
  /** Satış brüt kârı: satış − malzeme maliyeti (konsinyede sahibin payı); maliyeti bilinmeyen satırlar hariç. */
  monthSalesMargin: number;
  /** Maliyeti bilinmediği için kâra katılmayan satış tutarı. */
  salesUnknownCostRevenue: number;
  criticalStockCount: number;
}

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(Customer)
    private readonly customersRepo: Repository<Customer>,
    @InjectRepository(Payment)
    private readonly paymentsRepo: Repository<Payment>,
    @InjectRepository(ProcessingJob)
    private readonly jobsRepo: Repository<ProcessingJob>,
    @InjectRepository(Sale)
    private readonly salesRepo: Repository<Sale>,
    @InjectRepository(MaterialPlate)
    private readonly platesRepo: Repository<MaterialPlate>,
    private readonly expensesService: ExpensesService,
    private readonly profitAnalysis: ProfitAnalysisService,
    private readonly suppliers: SupplierAccountsService,
  ) {}

  /**
   * Mali özet. `from`/`to` (YYYY-MM-DD, ikisi de dahil) verilirse dönem metrikleri (tahsilat, işleme
   * cirosu, satış cirosu/kârı) o aralığa göre; verilmezse içinde bulunulan ay. Gün sınırları Türkiye
   * saatiyle. Nokta-anı metrikler (alacak/borç, bugünkü tahsilat, kritik stok) aralıktan etkilenmez.
   *
   * İşleme cirosu: cariye borç yazılan işler, borç yazıldığı tarihe göre (tamamlanınca faturalanan işte
   * tamamlanma, hemen faturalananda işlem tarihi) — Kâr analizi ve Kâr-Zarar ile aynı kural.
   * Satış kârı: Kâr analiziyle aynı hesap (satış − malzeme maliyeti).
   */
  async summary(baseCurrency: string, from?: string, to?: string): Promise<DashboardSummary> {
    const { start: periodStart, end: periodEnd } = reportPeriod(from, to);
    const today = todayPeriod();

    const processingQb = this.jobsRepo
      .createQueryBuilder('j')
      .select('COALESCE(SUM(j.base_total_cost), 0)', 'v')
      .where('j.is_billed = true')
      .andWhere('CASE WHEN j.bill_on_completion THEN COALESCE(j.completed_at, j.processed_at) ELSE j.processed_at END >= :periodStart', { periodStart });
    const salesQb = this.salesRepo
      .createQueryBuilder('s')
      .select(`COALESCE(SUM(${netSaleSql('s')}), 0)`, 'turnover')
      .where('s.sale_date >= :periodStart', { periodStart });
    if (periodEnd) {
      processingQb.andWhere('CASE WHEN j.bill_on_completion THEN COALESCE(j.completed_at, j.processed_at) ELSE j.processed_at END < :periodEnd', { periodEnd });
      salesQb.andWhere('s.sale_date < :periodEnd', { periodEnd });
    }

    const [
      receivable,
      payable,
      todayCollected,
      monthCollected,
      processingRevenue,
      sales,
      criticalStockCount,
      pendingExpenses,
      supplierDebts,
    ] = await Promise.all([
      this.sum(this.customersRepo, 'c', 'c.current_balance', 'c.current_balance > 0'),
      this.sum(this.customersRepo, 'c', '-c.current_balance', 'c.current_balance < 0'),
      this.sumPayments(PaymentDirection.INCOMING, today.start, today.end),
      this.sumPayments(PaymentDirection.INCOMING, periodStart, periodEnd),
      processingQb.getRawOne<{ v: string }>(),
      salesQb.getRawOne<{ turnover: string }>(),
      this.platesRepo.query(LOW_STOCK_SQL, [ShopContext.requireShopId()]).then((rows: LowStockRow[]) => rows.length),
      this.expensesService.pendingRecurringTotal(),
      this.suppliers.totals(),
    ]);
    // Satış kârı Kâr analiziyle aynı kaynaktan (bitiş yoksa yarına kadar: ileri tarihli satış da dahil olsun).
    const pa = await this.profitAnalysis.analyze(periodStart, periodEnd ?? new Date(today.end.getTime() + 3650 * 86_400_000));
    const salesProfit = pa.totals.salesRevenue - pa.totals.unknownCostRevenue - pa.totals.materialCost;

    const supplierPayable = supplierDebts.find((d) => d.currency === baseCurrency)?.amount ?? 0;

    return {
      baseCurrency,
      totalReceivable: Number(receivable),
      // Sahiplere borç + tedarikçi borcu + bu ay ödenmemiş sürekli giderler.
      totalPayable: roundMoney(Number(payable) + supplierPayable + Number(pendingExpenses)),
      supplierPayable,
      supplierPayableOther: supplierDebts.filter((d) => d.currency !== baseCurrency),
      pendingExpenses: Number(pendingExpenses),
      todayCollected: Number(todayCollected),
      monthCollected: Number(monthCollected),
      monthProcessingRevenue: Number(processingRevenue?.v ?? 0),
      monthSalesTurnover: Number(sales?.turnover ?? 0),
      monthSalesMargin: Math.round(salesProfit * 100) / 100,
      salesUnknownCostRevenue: pa.totals.unknownCostRevenue,
      criticalStockCount,
    };
  }

  private async sum(
    repo: Repository<Customer>,
    alias: string,
    expr: string,
    where: string,
  ): Promise<number> {
    const row = await repo
      .createQueryBuilder(alias)
      .select(`COALESCE(SUM(${expr}), 0)`, 'v')
      .where(where)
      .getRawOne<{ v: string }>();
    return Number(row?.v ?? 0);
  }

  private async sumPayments(
    direction: PaymentDirection,
    from: Date,
    to?: Date,
  ): Promise<number> {
    const qb = this.paymentsRepo
      .createQueryBuilder('p')
      .select('COALESCE(SUM(p.base_amount), 0)', 'v')
      .where('p.direction = :direction', { direction })
      .andWhere('p.payment_date >= :from', { from });
    if (to) {
      qb.andWhere('p.payment_date < :to', { to });
    }
    const row = await qb.getRawOne<{ v: string }>();
    return Number(row?.v ?? 0);
  }
}
