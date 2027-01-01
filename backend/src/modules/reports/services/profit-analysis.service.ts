import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { MeasurementType } from '../../../common/enums/measurement-type.enum';
import { LEDGER_CURRENCY } from '../../../common/money/currency';
import { reportAmountSql, reportDivisorSql, reportLedgerSql } from '../../../common/money/rate-sql';
import { roundMoney } from '../../../common/utils/area.util';
import { ShopContext } from '../../../common/shop/shop-context';
import { todayIn } from '../../processing/services/recurring-date.util';
import { PlateCostService } from '../../materials/services/plate-cost.service';

export interface ProfitRow {
  key: string;
  name: string;
  revenue: number;
  cost: number;
  profit: number;
  /** Maliyeti bilinmeyen (alış kaydı olmayan) satış tutarı. */
  unknownCostRevenue: number;
  /** Cariye yapılan indirim; kârdan düşülür (yalnız müşteri dökümünde). */
  discount: number;
}

export interface ProfitAnalysis {
  /** Tutarların birimi. */
  currency: string;
  from: string;
  to: string;
  totals: {
    salesRevenue: number;
    processingRevenue: number;
    revenue: number;
    materialCost: number;
    grossProfit: number;
    grossMarginPct: number | null;
    expenses: number;
    /** Cariye yapılan indirimler (borç kapatma indirimi dahil). */
    discounts: number;
    netProfit: number;
    unknownCostRevenue: number;
  };
  byCustomer: ProfitRow[];
  byCategory: ProfitRow[];
}

export interface MachineEarningRow {
  /** null → makineye bağlanmamış satış ve işler. */
  machineId: string | null;
  name: string;
  /** Dönemde cariye yansıyan tutarı olan teklif sayısı. */
  quotes: number;
  /** İşleme + hizmet geliri. */
  processing: number;
  /** Malzeme satışı geliri. */
  sales: number;
  materialCost: number;
  /** Alış maliyeti bilinmeyen satış (kazanca sayılmaz). */
  unknownCostRevenue: number;
  /** İşleme + satış − maliyet (maliyeti bilinmeyen satış hariç). */
  earning: number;
}

export interface MachineEarnings {
  currency: string;
  from: string;
  to: string;
  machines: MachineEarningRow[];
  /** Makineye bağlanmamış kayıtlar; yoksa null. */
  unassigned: MachineEarningRow | null;
  totals: Omit<MachineEarningRow, 'machineId' | 'name'>;
}

/** Satış kaleminin maliyet ölçüsü: m² / metre / adet. */
export function saleMeasure(unit: string | null, qty: number, w: number | null, h: number | null): number {
  if (unit === MeasurementType.AREA) {
    const area = Number(w) > 0 && Number(h) > 0 ? (Number(w) / 1000) * (Number(h) / 1000) : 0;
    return area * Math.max(1, qty || 1);
  }
  return Math.max(0, qty || 0);
}

/** Kalemin KDV'siz tutarı ve sahip payı: KDV müşteriden alınıp devlete verilir, ciro ve kâr değildir. */
const NET_LINE = `COALESCE(si.net_amount, si.line_total)`;
const NET_OWNER = `CASE WHEN s.vat_mode = 'included' AND si.net_amount + si.vat_amount > 0
                   THEN si.owner_amount * si.net_amount / (si.net_amount + si.vat_amount) ELSE si.owner_amount END`;

/** Anın Türkiye takvim günü (YYYY-MM-DD). */
const TR_DAY = (at: string) => `to_char((${at}) AT TIME ZONE 'Europe/Istanbul', 'YYYY-MM-DD')`;

interface RevenueFact {
  day: string;
  /** Aynı işin kayıtlarını birleştiren kimlik: teklif, yoksa satışın ya da işin kendisi. */
  job: string;
  /** Malzeme ya da işleme adı. */
  name: string;
  cid: string | null;
  cname: string | null;
  cat: string | null;
  /** KDV'siz, rapor biriminde (işlem günü kuruyla). */
  revenue: number;
}

export interface ProfitFacts {
  /** `cost` null → alış maliyeti bilinmiyor. */
  sales: (RevenueFact & { cost: number | null })[];
  jobs: (RevenueFact & { svc: string | null })[];
  expenses: { day: string; v: number }[];
  discounts: { day: string; cid: string; cname: string | null; v: number }[];
}

interface SaleCostRow {
  plate_id: string | null;
  stock_source: string | null;
  owner_amount: string;
  quantity: string;
  width_mm: string | null;
  height_mm: string | null;
  unit: string | null;
  rate: string;
  currency?: string;
  /** Satış günü 1 rapor birimi = kaç hesap birimi. */
  fx?: string;
}

/** Satış kaleminin malzeme maliyeti: konsinyede sahibin payı, kendi malında son alış; bilinmiyorsa null. */
export function saleCost(r: SaleCostRow, unitCosts: Record<string, { unitCost: number | null } | undefined>): number | null {
  if ((r.stock_source ?? 'business') !== 'business') return Number(r.owner_amount) * (Number(r.rate) || 1);
  const uc = r.plate_id ? unitCosts[r.plate_id]?.unitCost : null;
  return uc != null ? uc * saleMeasure(r.unit, Number(r.quantity), Number(r.width_mm), Number(r.height_mm)) : null;
}

/** Satırın rapor birimindeki cirosu ve maliyeti: satış zaten o birimdeyse kendi tutarı, değilse satış günü kuruyla. */
function saleFigures(r: SaleCostRow & { line_total: string }, to: string, unitCosts: Parameters<typeof saleCost>[1]): { revenue: number; cost: number | null } {
  const fx = Number(r.fx) || 1;
  const factor = to !== LEDGER_CURRENCY && r.currency === to ? 1 : (Number(r.rate) || 1) / fx;
  const base = saleCost(r, unitCosts);
  const consigned = (r.stock_source ?? 'business') !== 'business';
  return { revenue: Number(r.line_total) * factor, cost: base == null ? null : consigned ? Number(r.owner_amount) * factor : base / fx };
}

class Acc {
  private map = new Map<string, ProfitRow>();
  add(key: string, name: string, revenue: number, cost: number | null, discount = 0) {
    const r = this.map.get(key) ?? { key, name, revenue: 0, cost: 0, profit: 0, unknownCostRevenue: 0, discount: 0 };
    r.discount += discount;
    r.revenue += revenue;
    if (cost == null) r.unknownCostRevenue += revenue;
    else r.cost += cost;
    this.map.set(key, r);
  }
  rows(limit: number): ProfitRow[] {
    return [...this.map.values()]
      .map((r) => ({
        ...r,
        revenue: roundMoney(r.revenue),
        cost: roundMoney(r.cost),
        unknownCostRevenue: roundMoney(r.unknownCostRevenue),
        discount: roundMoney(r.discount),
        // maliyeti bilinmeyen satış kâra sayılmaz (yanıltmasın)
        profit: roundMoney(r.revenue - r.unknownCostRevenue - r.cost - r.discount),
      }))
      .sort((a, b) => b.profit - a.profit)
      .slice(0, limit);
  }
}

/**
 * Kâr analizi: dönemdeki satışların malzeme maliyeti (satın almalardan) düşülmüş
 * brüt kârı + cariye borç yazılan işlerin geliri (borç yazıldığı tarihe göre), eksi giderler. Müşteriye ve ürün türüne göre.
 * Konsinye satışta maliyet sahibine ödenen paydır.
 */
@Injectable()
export class ProfitAnalysisService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly costs: PlateCostService,
  ) {}

  /** Dönemin satış, iş, gider ve indirimleri günleriyle; kâr analizi ve karşılaştırmalı rapor aynı kayıtlardan hesaplanır. */
  async facts(from: Date, to: Date, currency = LEDGER_CURRENCY): Promise<ProfitFacts> {
    const shopId = ShopContext.requireShopId();
    const jobAt = `CASE WHEN j.bill_on_completion THEN COALESCE(j.completed_at, j.processed_at) ELSE j.processed_at END`;
    const [sales, jobs, expenses, discounts]: [
      (SaleCostRow & {
        day: string;
        job: string;
        name: string | null;
        line_total: string;
        cid: string | null;
        cname: string | null;
        cat: string | null;
      })[],
      { day: string; job: string; name: string; v: string; cid: string | null; cname: string | null; cat: string | null; svc: string | null }[],
      { day: string; v: string }[],
      { day: string; cid: string; cname: string | null; v: string }[],
    ] = await Promise.all([
      this.ds.query(
        `SELECT ${TR_DAY('s.sale_date')} AS day,
                COALESCE((SELECT q.id FROM quotes q WHERE q.converted_sale_id = s.id AND q.shop_id = s.shop_id AND q.deleted_at IS NULL LIMIT 1), s.id) AS job,
                COALESCE(t.name, si.item_name) AS name,
                si.plate_id, si.stock_source, ${NET_LINE} AS line_total, ${NET_OWNER} AS owner_amount, si.quantity,
                si.width_mm, si.height_mm, COALESCE(p.measurement_type::text, si.billing_unit::text) AS unit,
                s.exchange_rate AS rate, s.currency, ${reportDivisorSql(currency, 's.sale_date', shopId)} AS fx, s.buyer_customer_id AS cid, c.name AS cname, cat.name AS cat
           FROM sale_items si
           JOIN sales s ON s.id = si.sale_id AND s.deleted_at IS NULL
           LEFT JOIN customers c ON c.id = s.buyer_customer_id
           LEFT JOIN material_plates p ON p.id = si.plate_id
           LEFT JOIN material_templates t ON t.id = p.template_id
           LEFT JOIN material_categories cat ON cat.id = t.category_id
          WHERE s.shop_id = $1 AND si.deleted_at IS NULL AND s.sale_date >= $2 AND s.sale_date < $3`,
        [shopId, from, to],
      ),
      this.ds.query(
        `SELECT ${TR_DAY(jobAt)} AS day, COALESCE(j.quote_id, j.id) AS job, COALESCE(st.name, j.title, r.name, t.name || ' işleme', 'İşleme') AS name,
                ${reportAmountSql(currency, { currency: 'j.currency', amount: 'j.total_cost', base: 'j.base_total_cost', at: `(${jobAt})` }, shopId)} AS v, j.customer_id AS cid, c.name AS cname, cat.name AS cat, g.name AS svc
           FROM processing_jobs j
           LEFT JOIN customers c ON c.id = j.customer_id
           LEFT JOIN material_plates p ON p.id = j.plate_id
           LEFT JOIN material_templates t ON t.id = p.template_id
           LEFT JOIN material_categories cat ON cat.id = t.category_id
           LEFT JOIN service_types st ON st.id = j.service_type_id
           LEFT JOIN processing_rates r ON r.id = j.rate_preset_id
           LEFT JOIN service_groups g ON g.id = st.group_id
          WHERE j.shop_id = $1 AND j.deleted_at IS NULL AND j.is_billed = true AND ${jobAt} >= $2 AND ${jobAt} < $3`,
        [shopId, from, to],
      ),
      this.ds.query(
        `SELECT expense_date::date::text AS day, COALESCE(SUM(${reportLedgerSql(currency, { currency: 'currency', amount: 'amount', at: '(expense_date + 1)' }, shopId)}), 0) AS v FROM expenses
          WHERE shop_id = $1 AND deleted_at IS NULL AND expense_date >= $2::date AND expense_date < $3::date
          GROUP BY 1`,
        // Gider günü saatsizdir: sınırlar Türkiye günü olarak verilir. `Date` verilince UTC sunucuda gün
        // bir geri kayıyor, son günün gideri düşüp bir önceki dönemin son günü sayılıyordu.
        [shopId, todayIn('Europe/Istanbul', from), todayIn('Europe/Istanbul', to)],
      ),
      // Alacaktan vazgeçilen tutar: ekstredeki "İndirim" satırları (doğrudan indirim ve borç kapatma farkı).
      this.ds.query(
        `SELECT ${TR_DAY('e.occurred_at')} AS day, e.customer_id AS cid, c.name AS cname,
                SUM(CASE WHEN e.entry_type = 'credit' THEN 1 ELSE -1 END * ${reportLedgerSql(currency, { currency: 'e.currency', amount: 'e.amount', at: 'e.occurred_at' }, shopId)}) AS v
           FROM customer_ledger_entries e LEFT JOIN customers c ON c.id = e.customer_id
          WHERE e.shop_id = $1 AND e.deleted_at IS NULL AND e.source_type = 'discount' AND e.occurred_at >= $2 AND e.occurred_at < $3
          GROUP BY 1, e.customer_id, c.name`,
        [shopId, from, to],
      ),
    ]);
    const ownPlateIds = sales.filter((r) => r.plate_id && (r.stock_source ?? 'business') === 'business').map((r) => r.plate_id as string);
    const unitCosts = await this.costs.forPlates(ownPlateIds);
    return {
      sales: sales.map((r) => ({
        day: r.day,
        job: r.job,
        name: r.name ?? r.cat ?? 'Diğer',
        cid: r.cid,
        cname: r.cname,
        cat: r.cat,
        ...saleFigures(r, currency, unitCosts),
      })),
      jobs: jobs.map((j) => ({ ...j, revenue: Number(j.v) || 0 })),
      expenses: expenses.map((e) => ({ day: e.day, v: Number(e.v) || 0 })),
      discounts: discounts.map((d) => ({ ...d, v: Number(d.v) || 0 })),
    };
  }

  async analyze(from: Date, to: Date, currency = LEDGER_CURRENCY): Promise<ProfitAnalysis> {
    const f = await this.facts(from, to, currency);
    const byCustomer = new Acc();
    const byCategory = new Acc();
    let salesRevenue = 0;
    let materialCost = 0;
    let unknown = 0;
    for (const { revenue, cost, cid, cname, cat } of f.sales) {
      salesRevenue += revenue;
      if (cost == null) unknown += revenue;
      else materialCost += cost;
      byCustomer.add(cid ?? '-', cname ?? 'Müşterisiz', revenue, cost);
      byCategory.add(`c:${cat ?? 'Diğer'}`, cat ?? 'Diğer', revenue, cost);
    }
    let processingRevenue = 0;
    for (const j of f.jobs) {
      processingRevenue += j.revenue;
      byCustomer.add(j.cid ?? '-', j.cname ?? 'Müşterisiz', j.revenue, 0);
      const cat = j.cat ? `İşleme · ${j.cat}` : `Hizmet · ${j.svc ?? 'Diğer'}`;
      byCategory.add(`p:${cat}`, cat, j.revenue, 0);
    }
    const expenses = f.expenses.reduce((s, e) => s + e.v, 0);
    let discounts = 0;
    for (const d of f.discounts) {
      discounts += d.v;
      byCustomer.add(d.cid, d.cname ?? 'Müşterisiz', 0, 0, d.v);
    }
    const revenue = salesRevenue + processingRevenue;
    const gross = revenue - unknown - materialCost;
    const known = revenue - unknown;
    return {
      currency,
      from: from.toISOString(),
      to: to.toISOString(),
      totals: {
        salesRevenue: roundMoney(salesRevenue),
        processingRevenue: roundMoney(processingRevenue),
        revenue: roundMoney(revenue),
        materialCost: roundMoney(materialCost),
        grossProfit: roundMoney(gross),
        grossMarginPct: known > 0 ? Math.round((gross / known) * 1000) / 10 : null,
        expenses: roundMoney(expenses),
        discounts: roundMoney(discounts),
        netProfit: roundMoney(gross - expenses - discounts),
        unknownCostRevenue: roundMoney(unknown),
      },
      byCustomer: byCustomer.rows(15),
      byCategory: byCategory.rows(20),
    };
  }

  /**
   * Makine kazancı: dönemde cariye yansıyan işler (işleme/hizmet) ve malzeme satışları, bağlı oldukları makineye göre.
   * Tarih ve maliyet kuralı kâr analiziyle aynıdır; bağ yalnız bu rapor içindir (fiyat ve cari değişmez).
   */
  async machineEarnings(from: Date, to: Date, currency = LEDGER_CURRENCY): Promise<MachineEarnings> {
    const shopId = ShopContext.requireShopId();
    const [sales, jobs, machines]: [
      (SaleCostRow & { line_total: string; machine_id: string | null; quote_id: string | null })[],
      { v: string; machine_id: string | null; quote_id: string | null }[],
      { id: string; name: string; deleted: boolean }[],
    ] = await Promise.all([
      this.ds.query(
        `SELECT si.plate_id, si.stock_source, ${NET_LINE} AS line_total, ${NET_OWNER} AS owner_amount, si.quantity, si.width_mm, si.height_mm,
                COALESCE(p.measurement_type::text, si.billing_unit::text) AS unit, s.exchange_rate AS rate, s.currency,
                ${reportDivisorSql(currency, 's.sale_date', shopId)} AS fx, si.machine_id, q.id AS quote_id
           FROM sale_items si
           JOIN sales s ON s.id = si.sale_id AND s.deleted_at IS NULL
           LEFT JOIN material_plates p ON p.id = si.plate_id
           LEFT JOIN quotes q ON q.converted_sale_id = s.id AND q.shop_id = s.shop_id AND q.deleted_at IS NULL
          WHERE s.shop_id = $1 AND si.deleted_at IS NULL AND s.sale_date >= $2 AND s.sale_date < $3`,
        [shopId, from, to],
      ),
      this.ds.query(
        `SELECT ${reportAmountSql(currency, { currency: 'j.currency', amount: 'j.total_cost', base: 'j.base_total_cost', at: 'COALESCE(CASE WHEN j.bill_on_completion THEN j.completed_at END, j.processed_at)' }, shopId)} AS v, j.machine_id, j.quote_id
           FROM processing_jobs j
          WHERE j.shop_id = $1 AND j.deleted_at IS NULL AND j.is_billed = true
            AND CASE WHEN j.bill_on_completion THEN COALESCE(j.completed_at, j.processed_at) ELSE j.processed_at END >= $2
            AND CASE WHEN j.bill_on_completion THEN COALESCE(j.completed_at, j.processed_at) ELSE j.processed_at END < $3`,
        [shopId, from, to],
      ),
      this.ds.query(`SELECT id, name, deleted_at IS NOT NULL AS deleted FROM machines WHERE shop_id = $1`, [shopId]),
    ]);
    const unitCosts = await this.costs.forPlates(
      sales.filter((r) => r.plate_id && (r.stock_source ?? 'business') === 'business').map((r) => r.plate_id as string),
    );
    const known = new Map(machines.map((m) => [m.id, m]));

    type Sum = { quotes: Set<string>; processing: number; sales: number; cost: number; unknown: number };
    const empty = (): Sum => ({ quotes: new Set(), processing: 0, sales: 0, cost: 0, unknown: 0 });
    const acc = new Map<string | null, Sum>();
    const all = empty();
    /** Kaydı hem makinesinin hem genel toplamın hanesine yazar. */
    const add = (machineId: string | null, quoteId: string | null, apply: (t: Sum) => void) => {
      const key = machineId && known.has(machineId) ? machineId : null;
      if (!acc.has(key)) acc.set(key, empty());
      for (const t of [acc.get(key)!, all]) {
        if (quoteId) t.quotes.add(quoteId);
        apply(t);
      }
    };
    for (const r of sales) {
      const { revenue, cost } = saleFigures(r, currency, unitCosts);
      add(r.machine_id, r.quote_id, (t) => {
        t.sales += revenue;
        if (cost == null) t.unknown += revenue;
        else t.cost += cost;
      });
    }
    for (const j of jobs) add(j.machine_id, j.quote_id, (t) => (t.processing += Number(j.v) || 0));

    const figures = (t: Sum) => ({
      quotes: t.quotes.size,
      processing: roundMoney(t.processing),
      sales: roundMoney(t.sales),
      materialCost: roundMoney(t.cost),
      unknownCostRevenue: roundMoney(t.unknown),
      earning: roundMoney(t.processing + t.sales - t.unknown - t.cost),
    });
    const rows = [...acc.entries()].map(([machineId, t]) => {
      const m = machineId ? known.get(machineId)! : null;
      return { machineId, name: m ? `${m.name}${m.deleted ? ' (silinmiş)' : ''}` : 'Makinesiz', ...figures(t) };
    });
    return {
      currency,
      from: from.toISOString(),
      to: to.toISOString(),
      machines: rows.filter((r) => r.machineId).sort((a, b) => b.earning - a.earning || a.name.localeCompare(b.name, 'tr')),
      unassigned: rows.find((r) => !r.machineId) ?? null,
      totals: figures(all),
    };
  }
}
