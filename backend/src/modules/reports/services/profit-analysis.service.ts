import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { MeasurementType } from '../../../common/enums/measurement-type.enum';
import { roundMoney } from '../../../common/utils/area.util';
import { ShopContext } from '../../../common/shop/shop-context';
import { PlateCostService } from '../../materials/services/plate-cost.service';

export interface ProfitRow {
  key: string;
  name: string;
  revenue: number;
  cost: number;
  profit: number;
  /** Maliyeti bilinmeyen (alış kaydı olmayan) satış tutarı. */
  unknownCostRevenue: number;
}

export interface ProfitAnalysis {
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
    netProfit: number;
    unknownCostRevenue: number;
  };
  byCustomer: ProfitRow[];
  byCategory: ProfitRow[];
}

/** Satış kaleminin maliyet ölçüsü: m² / metre / adet. */
export function saleMeasure(unit: string | null, qty: number, w: number | null, h: number | null): number {
  if (unit === MeasurementType.AREA) {
    const area = Number(w) > 0 && Number(h) > 0 ? (Number(w) / 1000) * (Number(h) / 1000) : 0;
    return area * Math.max(1, qty || 1);
  }
  return Math.max(0, qty || 0);
}

class Acc {
  private map = new Map<string, ProfitRow>();
  add(key: string, name: string, revenue: number, cost: number | null) {
    const r = this.map.get(key) ?? { key, name, revenue: 0, cost: 0, profit: 0, unknownCostRevenue: 0 };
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
        // maliyeti bilinmeyen satış kâra sayılmaz (yanıltmasın)
        profit: roundMoney(r.revenue - r.unknownCostRevenue - r.cost),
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

  async analyze(from: Date, to: Date): Promise<ProfitAnalysis> {
    const shopId = ShopContext.requireShopId();
    const sales: {
      plate_id: string | null;
      stock_source: string | null;
      line_total: string;
      owner_amount: string;
      quantity: string;
      width_mm: string | null;
      height_mm: string | null;
      unit: string | null;
      rate: string;
      cid: string | null;
      cname: string | null;
      cat: string | null;
    }[] = await this.ds.query(
      `SELECT si.plate_id, si.stock_source, si.line_total, si.owner_amount, si.quantity,
              si.width_mm, si.height_mm, COALESCE(p.measurement_type::text, si.billing_unit::text) AS unit,
              s.exchange_rate AS rate, s.buyer_customer_id AS cid, c.name AS cname, cat.name AS cat
         FROM sale_items si
         JOIN sales s ON s.id = si.sale_id AND s.deleted_at IS NULL
         LEFT JOIN customers c ON c.id = s.buyer_customer_id
         LEFT JOIN material_plates p ON p.id = si.plate_id
         LEFT JOIN material_templates t ON t.id = p.template_id
         LEFT JOIN material_categories cat ON cat.id = t.category_id
        WHERE s.shop_id = $1 AND si.deleted_at IS NULL AND s.sale_date >= $2 AND s.sale_date < $3`,
      [shopId, from, to],
    );
    const ownPlateIds = sales.filter((r) => r.plate_id && (r.stock_source ?? 'business') === 'business').map((r) => r.plate_id as string);
    const unitCosts = await this.costs.forPlates(ownPlateIds);

    const byCustomer = new Acc();
    const byCategory = new Acc();
    let salesRevenue = 0;
    let materialCost = 0;
    let unknown = 0;
    for (const r of sales) {
      const rate = Number(r.rate) || 1;
      const revenue = Number(r.line_total) * rate;
      let cost: number | null;
      if ((r.stock_source ?? 'business') !== 'business') {
        cost = Number(r.owner_amount) * rate; // konsinye: sahibin payı
      } else {
        const uc = r.plate_id ? unitCosts[r.plate_id]?.unitCost : null;
        cost = uc != null ? uc * saleMeasure(r.unit, Number(r.quantity), Number(r.width_mm), Number(r.height_mm)) : null;
      }
      salesRevenue += revenue;
      if (cost == null) unknown += revenue;
      else materialCost += cost;
      byCustomer.add(r.cid ?? '-', r.cname ?? 'Müşterisiz', revenue, cost);
      byCategory.add(`c:${r.cat ?? 'Diğer'}`, r.cat ?? 'Diğer', revenue, cost);
    }

    const jobs: { v: string; cid: string | null; cname: string | null; cat: string | null; svc: string | null }[] = await this.ds.query(
      `SELECT j.base_total_cost AS v, j.customer_id AS cid, c.name AS cname, cat.name AS cat, g.name AS svc
         FROM processing_jobs j
         LEFT JOIN customers c ON c.id = j.customer_id
         LEFT JOIN material_plates p ON p.id = j.plate_id
         LEFT JOIN material_templates t ON t.id = p.template_id
         LEFT JOIN material_categories cat ON cat.id = t.category_id
         LEFT JOIN service_types st ON st.id = j.service_type_id
         LEFT JOIN service_groups g ON g.id = st.group_id
        WHERE j.shop_id = $1 AND j.deleted_at IS NULL AND j.is_billed = true
          AND CASE WHEN j.bill_on_completion THEN COALESCE(j.completed_at, j.processed_at) ELSE j.processed_at END >= $2
          AND CASE WHEN j.bill_on_completion THEN COALESCE(j.completed_at, j.processed_at) ELSE j.processed_at END < $3`,
      [shopId, from, to],
    );
    let processingRevenue = 0;
    for (const j of jobs) {
      const v = Number(j.v) || 0;
      processingRevenue += v;
      byCustomer.add(j.cid ?? '-', j.cname ?? 'Müşterisiz', v, 0);
      const cat = j.cat ? `İşleme · ${j.cat}` : `Hizmet · ${j.svc ?? 'Diğer'}`;
      byCategory.add(`p:${cat}`, cat, v, 0);
    }

    const [exp]: { v: string }[] = await this.ds.query(
      `SELECT COALESCE(SUM(amount), 0) AS v FROM expenses
        WHERE shop_id = $1 AND deleted_at IS NULL AND expense_date >= $2::date AND expense_date < $3::date`,
      [shopId, from, to],
    );
    const expenses = Number(exp?.v ?? 0);
    const revenue = salesRevenue + processingRevenue;
    const gross = revenue - unknown - materialCost;
    const known = revenue - unknown;
    return {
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
        netProfit: roundMoney(gross - expenses),
        unknownCostRevenue: roundMoney(unknown),
      },
      byCustomer: byCustomer.rows(15),
      byCategory: byCategory.rows(20),
    };
  }
}
