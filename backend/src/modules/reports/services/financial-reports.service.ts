import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  ObjectLiteral,
  Repository,
  SelectQueryBuilder,
} from 'typeorm';
import { LedgerEntryType } from '../../../common/enums/ledger-entry-type.enum';
import { LEDGER_CURRENCY, balanceValueSql } from '../../../common/money/currency';
import { roundMoney } from '../../../common/utils/area.util';
import { ShopContext } from '../../../common/shop/shop-context';
import { CurrencyService } from '../../currency/currency.service';
import { Customer } from '../../customers/entities/customer.entity';
import { CustomerLedgerEntry } from '../../customers/entities/customer-ledger-entry.entity';
import { PurchaseOrder } from '../../purchases/entities/purchase-order.entity';
import { todayPeriod } from '../report-period';
import { ProfitAnalysisService } from './profit-analysis.service';

export interface AgingBuckets {
  current: number; // 0–30 gün
  days31to60: number;
  days61to90: number;
  over90: number;
  total: number;
}

export interface CustomerAging extends AgingBuckets {
  currency: string;
  customerId: string;
  customerName: string;
}

export interface ProfitLoss {
  currency: string;
  from?: string;
  to?: string;
  processingRevenue: number;
  salesTurnover: number;
  /** Satılan malın alış maliyeti (konsinyede sahibin payı). */
  materialCost: number;
  /** Alış fiyatı bilinmediği için kâra katılmayan satış tutarı. */
  unknownCostRevenue: number;
  /** Satış cirosu − malzeme maliyeti (maliyeti bilinmeyen satış hariç). */
  salesMargin: number;
  /** Dönemdeki satın almalar; yalnız bilgi, nete girmez (mal satıldıkça maliyet sayılır). */
  purchaseCost: number;
  /** Kuru bulunamadığı için toplama katılmayan dövizli alımlar. */
  purchaseCostOther: { currency: string; amount: number }[];
  income: number; // işleme geliri + satış kârı
  expense: number; // gider kayıtları (kira, elektrik …)
  discounts: number; // cariye yapılan indirimler
  net: number;
}

/** Dönüşen satış ve işlerin toplamı teklif tutarını aşan teklif. */
export interface OverBilledQuote {
  quoteId: string;
  quoteNo: string;
  customerId: string | null;
  customerName: string;
  day: string;
  currency: string;
  quoteTotal: number;
  billedTotal: number;
  difference: number;
  /** Kuyrukta işi duruyor: tutarın bir kısmı cariye daha yazılmadı. */
  openJobs: number;
}

/** Bakiyenin rapor birimindeki değeri (güncel kur). */
export interface BalanceValue {
  balanceValue: number;
  balanceCurrency: string;
}

interface PurchaseDayTotal {
  cur: string;
  day: string;
  v: string;
}

@Injectable()
export class FinancialReportsService {
  constructor(
    @InjectRepository(Customer)
    private readonly customersRepo: Repository<Customer>,
    @InjectRepository(CustomerLedgerEntry)
    private readonly ledgerRepo: Repository<CustomerLedgerEntry>,
    @InjectRepository(PurchaseOrder)
    private readonly purchasesRepo: Repository<PurchaseOrder>,
    private readonly profitAnalysis: ProfitAnalysisService,
    private readonly currency: CurrencyService,
  ) {}

  /**
   * Cari yaşlandırma — FIFO: alacaklar (CREDIT) en eski borçlara (DEBIT) mahsup
   * edilir; kalan borçlar yaşlarına göre kovalanır.
   *
   * Tek sorgu: her müşterinin toplam alacağı, borç kalemlerinin tarih sırasıyla
   * birikimli toplamından düşülür; birikimli toplamı alacağı aşan kalemler
   * (aşan kadarıyla) açıktır. Bu, hareketleri tek tek dolaşan FIFO ile aynıdır
   * — tek fark: borçtan ÖNCE gelen alacak (avans) da sonraki borçlara mahsup
   * edilir (eskiden boşa düşüyor, yaşlandırma toplamı bakiyeyi aşabiliyordu).
   * Ham SQL dükkân süzgecinden geçmez; koşul elle yazılır.
   */
  async aging(customerId?: string, asOf?: Date, currency = LEDGER_CURRENCY): Promise<CustomerAging[]> {
    // Her birimin borcu kendi alacağıyla kapanır; kalan, güncel (ya da istenen günün) kuruyla rapor birimine çevrilir.
    const rates = await this.currency.rates(asOf);
    const params: unknown[] = [ShopContext.requireShopId()];
    // Geçmiş bir güne göre: o günden sonraki hareketler sayılmaz, bugünkü bakiyeye bakılmaz.
    let customerCond = asOf ? 'TRUE' : `(c.current_balance > 0 OR EXISTS (SELECT 1 FROM jsonb_each_text(c.other_balances) b WHERE b.value::numeric > 0))`;
    let dateCond = '';
    if (asOf) {
      params.push(asOf);
      dateCond = `AND e.occurred_at <= $${params.length}`;
    }
    if (customerId) {
      params.push(customerId);
      customerCond = `c.id = $${params.length}`;
    }
    const rows: {
      customer_id: string;
      customer_name: string;
      occurred_at: Date | string;
      currency?: string;
      remaining: string;
    }[] = await this.ledgerRepo.query(
      `WITH cust AS (
         SELECT c.id, c.name
           FROM customers c
          WHERE c.shop_id = $1 AND c.deleted_at IS NULL AND ${customerCond}
       ),
       l AS (
         SELECT e.id, e.customer_id, e.entry_type, e.amount, e.currency, e.occurred_at
           FROM customer_ledger_entries e
           JOIN cust ON cust.id = e.customer_id
          WHERE e.shop_id = $1 AND e.deleted_at IS NULL ${dateCond}
       ),
       credit AS (
         SELECT customer_id, currency, SUM(amount) AS total
           FROM l WHERE entry_type = '${LedgerEntryType.CREDIT}'
          GROUP BY customer_id, currency
       ),
       debit AS (
         SELECT customer_id, currency, amount, occurred_at,
                SUM(amount) OVER (
                  PARTITION BY customer_id, currency ORDER BY occurred_at, id
                  ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
                ) AS running
           FROM l WHERE entry_type = '${LedgerEntryType.DEBIT}'
       )
       SELECT d.customer_id, cust.name AS customer_name, d.occurred_at, d.currency,
              LEAST(d.amount, d.running - COALESCE(cr.total, 0)) AS remaining
         FROM debit d
         JOIN cust ON cust.id = d.customer_id
         LEFT JOIN credit cr ON cr.customer_id = d.customer_id AND cr.currency = d.currency
        WHERE d.running - COALESCE(cr.total, 0) > 0
        ORDER BY d.customer_id, d.occurred_at`,
      params,
    );

    // Müşteri başına açık borç kalemleri.
    const byCustomer = new Map<
      string,
      { name: string; open: { remaining: number; date: Date }[] }
    >();
    for (const r of rows) {
      let entry = byCustomer.get(r.customer_id);
      if (!entry) {
        entry = { name: r.customer_name, open: [] };
        byCustomer.set(r.customer_id, entry);
      }
      entry.open.push({ remaining: (Number(r.remaining) * (rates[r.currency ?? LEDGER_CURRENCY] ?? 1)) / (rates[currency] ?? 1), date: new Date(r.occurred_at) });
    }

    const result: CustomerAging[] = [];
    for (const [id, { name, open }] of byCustomer) {
      const buckets = this.bucketize(open, asOf ?? new Date());
      if (buckets.total > 0.009) {
        result.push({ customerId: id, customerName: name, currency, ...buckets });
      }
    }
    return result.sort((a, b) => b.total - a.total);
  }

  async profitLoss(from?: Date, to?: Date, currency = LEDGER_CURRENCY): Promise<ProfitLoss> {
    // Ekrandaki kâr analiziyle aynı kaynak: iki yerde iki ayrı "net" görünmesin.
    const { totals: t } = await this.profitAnalysis.analyze(from ?? new Date(0), to ?? todayPeriod().end, currency);

    const purchasesQb = this.purchasesRepo
      .createQueryBuilder('po')
      .select('po.currency', 'cur')
      .addSelect(`to_char(po.purchase_date AT TIME ZONE 'Europe/Istanbul', 'YYYY-MM-DD')`, 'day')
      .addSelect("SUM(CASE WHEN po.vat_mode IN ('included', 'excluded') THEN po.net_total ELSE po.total_amount END)", 'v')
      .where('1 = 1')
      .groupBy('cur')
      .addGroupBy('day');
    this.applyDateRange(purchasesQb, 'po.purchase_date', from, to);
    const purchases = await this.purchaseTotals(await purchasesQb.getRawMany<PurchaseDayTotal>(), currency);

    const salesMargin = roundMoney(t.salesRevenue - t.unknownCostRevenue - t.materialCost);
    return {
      currency,
      from: from?.toISOString(),
      to: to?.toISOString(),
      processingRevenue: t.processingRevenue,
      salesTurnover: t.salesRevenue,
      materialCost: t.materialCost,
      unknownCostRevenue: t.unknownCostRevenue,
      salesMargin,
      purchaseCost: purchases.total,
      purchaseCostOther: purchases.other,
      income: roundMoney(t.processingRevenue + salesMargin),
      expense: t.expenses,
      discounts: t.discounts,
      net: t.netProfit,
    };
  }

  /** Alımlar para birimine bakılmadan toplanmaz: döviz, alım gününün kuruyla çevrilir (o günden önce kur yoksa son kur). */
  private async purchaseTotals(rows: PurchaseDayTotal[], currency: string): Promise<{ total: number; other: ProfitLoss['purchaseCostOther'] }> {
    let total = 0;
    const other = new Map<string, number>();
    for (const r of rows) {
      const amount = Number(r.v);
      const base = await this.currency
        .convert(amount, r.cur, currency, new Date(r.day))
        .catch(() => this.currency.convert(amount, r.cur, currency))
        .then((c) => c.amount)
        .catch(() => null);
      if (base == null) other.set(r.cur, roundMoney((other.get(r.cur) ?? 0) + amount));
      else total += base;
    }
    return { total: roundMoney(total), other: [...other].map(([currency, amount]) => ({ currency, amount })) };
  }

  /** En borçlu müşteriler (pozitif bakiye). */
  topDebtors(limit = 10, currency = LEDGER_CURRENCY): Promise<(Customer & BalanceValue)[]> {
    return this.topBalances('DESC', limit, currency);
  }

  /** İşletmenin borçlu olduğu (negatif bakiye) müşteriler/sahipler. */
  topCreditors(limit = 10, currency = LEDGER_CURRENCY): Promise<(Customer & BalanceValue)[]> {
    return this.topBalances('ASC', limit, currency);
  }

  /** Bütün birimlerdeki bakiyenin güncel kurla değerine göre sıralı cariler. */
  private async topBalances(dir: 'ASC' | 'DESC', limit: number, currency: string): Promise<(Customer & BalanceValue)[]> {
    const rates = await this.currency.rates();
    const value = balanceValueSql('c', rates);
    const { entities, raw } = await this.customersRepo
      .createQueryBuilder('c')
      .addSelect(value, 'balance_value')
      .where(`${value} ${dir === 'DESC' ? '>' : '<'} 0`)
      .orderBy('balance_value', dir)
      .limit(limit)
      .getRawAndEntities<{ balance_value: string }>();
    return entities.map((c, i) =>
      Object.assign(c, { balanceValue: roundMoney(Number(raw[i].balance_value) / (rates[currency] ?? 1)), balanceCurrency: currency }),
    );
  }

  /**
   * Teklifte yazandan fazlası yazılmış teklifler (büyük fark önce). Yalnız gösterir, hiçbir kaydı değiştirmez. İptal edilen
   * iş de toplama girer: girmezse öteki kalemlerdeki fazlalığı örter.
   */
  async overBilledQuotes(): Promise<OverBilledQuote[]> {
    const rows: Record<string, string | null>[] = await this.customersRepo.query(
      `SELECT * FROM (
         SELECT q.id, q.quote_no, q.currency, q.total, q.buyer_customer_id AS customer_id,
                COALESCE(c.company_name, c.name, '—') AS customer,
                to_char(COALESCE(q.converted_at, q.created_at) AT TIME ZONE 'Europe/Istanbul', 'YYYY-MM-DD') AS day,
                COALESCE((SELECT s.sale_total FROM sales s WHERE s.id = q.converted_sale_id AND s.deleted_at IS NULL), 0) + j.total AS billed,
                j.open, j.live + (q.converted_sale_id IS NOT NULL)::int AS live
           FROM quotes q
           LEFT JOIN customers c ON c.id = q.buyer_customer_id
           CROSS JOIN LATERAL (
             SELECT COALESCE(SUM(p.total_cost), 0) AS total,
                    COUNT(*) FILTER (WHERE p.status IN ('pending', 'in_progress')) AS open,
                    COUNT(*) FILTER (WHERE p.status <> 'cancelled') AS live
               FROM processing_jobs p WHERE p.quote_id = q.id AND p.deleted_at IS NULL) j
          WHERE q.shop_id = $1 AND q.status = 'converted' AND q.deleted_at IS NULL
       ) x WHERE billed - total > 0.05 AND live > 0
       ORDER BY billed - total DESC, quote_no LIMIT 200`,
      [ShopContext.requireShopId()],
    );
    return rows.map((r) => ({
      quoteId: r.id!,
      quoteNo: r.quote_no!,
      customerId: r.customer_id,
      customerName: r.customer!,
      day: r.day!,
      currency: r.currency!,
      quoteTotal: Number(r.total),
      billedTotal: Number(r.billed),
      difference: roundMoney(Number(r.billed) - Number(r.total)),
      openJobs: Number(r.open),
    }));
  }

  private applyDateRange<T extends ObjectLiteral>(
    qb: SelectQueryBuilder<T>,
    col: string,
    from?: Date,
    to?: Date,
  ): void {
    if (from) qb.andWhere(`${col} >= :from`, { from });
    // `to` hariç üst sınırdır (bitiş gününün ertesi 00:00, bkz. reportPeriod).
    if (to) qb.andWhere(`${col} < :to`, { to });
  }

  private bucketize(
    open: { remaining: number; date: Date }[],
    asOf: Date,
  ): AgingBuckets {
    const b: AgingBuckets = {
      current: 0,
      days31to60: 0,
      days61to90: 0,
      over90: 0,
      total: 0,
    };
    for (const item of open) {
      if (item.remaining <= 0) continue;
      const ageDays = Math.floor(
        (asOf.getTime() - item.date.getTime()) / 86_400_000,
      );
      if (ageDays <= 30) b.current += item.remaining;
      else if (ageDays <= 60) b.days31to60 += item.remaining;
      else if (ageDays <= 90) b.days61to90 += item.remaining;
      else b.over90 += item.remaining;
    }
    b.current = roundMoney(b.current);
    b.days31to60 = roundMoney(b.days31to60);
    b.days61to90 = roundMoney(b.days61to90);
    b.over90 = roundMoney(b.over90);
    b.total = roundMoney(b.current + b.days31to60 + b.days61to90 + b.over90);
    return b;
  }
}
