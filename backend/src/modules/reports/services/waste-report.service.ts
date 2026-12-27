import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In } from 'typeorm';
import { trDay } from '../../../common/utils/tr-day.util';
import { ShopContext } from '../../../common/shop/shop-context';
import { MaterialPlate } from '../../materials/entities/material-plate.entity';
import { loadLineNames } from '../../materials/line-name.loader';
import { PlateCostService } from '../../materials/services/plate-cost.service';
import { PricedCut, rankWaste, replayCuts, splitCut, sumWaste, WasteRanking, WasteTotals } from './waste.util';

/** Listelerde gösterilen satır sayısı. */
const TOP = 10;

export interface WasteMaterialRow extends WasteTotals {
  /** Malzemenin ebatsız adı; aynı malzemenin bütün tabakaları tek satırdır. */
  name: string;
}

export interface WasteCutRow extends WasteTotals {
  kind: 'sale' | 'job';
  /** İşin ya da satışın kimliği. */
  refId: string;
  name: string;
  customerName: string | null;
  day: string;
}

export interface WasteReport {
  from: string;
  to: string;
  totals: WasteTotals;
  materials: WasteRanking<WasteMaterialRow>;
  jobs: WasteRanking<WasteCutRow>;
}

interface CutRow {
  kind: 'sale' | 'job';
  id: string;
  /** İşin ya da satışın kimliği (satışta `id` kalemin kimliğidir). */
  ref_id: string;
  customer: string | null;
  title: string | null;
  width_mm: string | null;
  height_mm: string | null;
  billing_unit: string | null;
  plate_id: string;
  /** Raporun dönem tarihi (satış günü / işin bittiği gün). */
  day: Date;
  /** Stoktan düştüğü an (kesimlerin sırası). */
  at: Date;
  cw: string | null;
  ch: string | null;
  used_m2: string | null;
  own: boolean;
}

/** Dönemde kesim yapılan tabakaların BÜTÜN geçerli kesimleri (o anki ebadı bulmak için öncekiler ve sonrakiler de gerekir). */
const CUTS_SQL = `
  SELECT 'sale' AS kind, si.id, s.id AS ref_id, cu.name AS customer, NULL AS title,
         si.width_mm, si.height_mm, si.billing_unit::text AS billing_unit, si.plate_id, s.sale_date AS day, s.created_at AS at,
         si.consumed_width_mm AS cw, si.consumed_height_mm AS ch,
         CASE WHEN si.width_mm > 0 AND si.height_mm > 0
              THEN si.width_mm * si.height_mm * GREATEST(si.quantity, 1) / 1e6 END AS used_m2,
         COALESCE(si.stock_source::text, 'business') = 'business' AS own
    FROM sale_items si
    JOIN sales s ON s.id = si.sale_id AND s.deleted_at IS NULL
    LEFT JOIN customers cu ON cu.id = s.buyer_customer_id
   WHERE s.shop_id = $1 AND si.deleted_at IS NULL AND si.plate_id = ANY($2)
     AND (si.consumed_width_mm > 0 OR si.consumed_height_mm > 0)
  UNION ALL
  SELECT 'job', j.id, j.id, cu.name, j.title,
         j.width_mm, j.height_mm, j.billing_unit::text, j.plate_id, COALESCE(j.completed_at, j.processed_at), COALESCE(mv.at, j.completed_at, j.processed_at),
         j.consumed_width_mm, j.consumed_height_mm,
         CASE WHEN j.width_mm > 0 AND j.height_mm > 0
              THEN j.width_mm * j.height_mm * GREATEST(j.quantity, 1) / 1e6
              WHEN j.billing_unit::text = 'area' THEN NULLIF(j.quantity_value, 0) END,
         NOT COALESCE(mv.customer, EXISTS (SELECT 1 FROM stock_levels sl WHERE sl.plate_id = j.plate_id AND sl.owner_customer_id IS NOT NULL))
    FROM processing_jobs j
    LEFT JOIN customers cu ON cu.id = j.customer_id
    LEFT JOIN LATERAL (
      SELECT MAX(m.created_at) AS at, BOOL_OR(m.owner_customer_id IS NOT NULL) AS customer
        FROM stock_movements m
       WHERE m.ref_type = 'processing_job' AND m.ref_id = j.id AND m.plate_id = j.plate_id AND m.type = 'processing'
    ) mv ON true
   WHERE j.shop_id = $1 AND j.deleted_at IS NULL AND j.stock_consumed AND j.plate_id = ANY($2)
     AND (j.consumed_width_mm > 0 OR j.consumed_height_mm > 0)`;

/**
 * Fire raporu: dönemde kendi tabakalarınızdan düşen, satılan ya da işlenen ve boşa giden alan. Yalnız okur;
 * kâr hesabına karışmaz. Metre ve adetle düşen malzemede fire bilinmez.
 */
@Injectable()
export class WasteReportService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly costs: PlateCostService,
  ) {}

  async analyze(from: Date, to: Date): Promise<WasteReport> {
    const shopId = ShopContext.requireShopId();
    const inPeriod: { plate_id: string }[] = await this.ds.query(
      `SELECT si.plate_id FROM sale_items si JOIN sales s ON s.id = si.sale_id AND s.deleted_at IS NULL
        WHERE s.shop_id = $1 AND si.deleted_at IS NULL AND s.sale_date >= $2 AND s.sale_date < $3
          AND (si.consumed_width_mm > 0 OR si.consumed_height_mm > 0)
       UNION
       SELECT j.plate_id FROM processing_jobs j
        WHERE j.shop_id = $1 AND j.deleted_at IS NULL AND j.stock_consumed
          AND COALESCE(j.completed_at, j.processed_at) >= $2 AND COALESCE(j.completed_at, j.processed_at) < $3
          AND (j.consumed_width_mm > 0 OR j.consumed_height_mm > 0)`,
      [shopId, from, to],
    );
    const plateIds = inPeriod.map((r) => r.plate_id);
    const cuts: CutRow[] = plateIds.length ? await this.ds.query(CUTS_SQL, [shopId, plateIds]) : [];
    const removed = (await this.replay(shopId, plateIds, cuts)).removed;
    const lines = cuts.filter((c) => c.own && c.day >= from && c.day < to);
    const offcuts = await this.offcuts(shopId, lines.filter((c) => c.kind === 'job').map((c) => c.id));
    const unitCosts = await this.costs.forPlates(lines.map((c) => c.plate_id));

    const priced = lines.map((c) => ({
      cut: c,
      ...splitCut(removed.get(c.id) ?? 0, c.used_m2 == null ? null : Number(c.used_m2), offcuts.get(c.id) ?? 0),
      unitCost: unitCosts[c.plate_id]?.unitCost ?? null,
    }));
    return {
      from: from.toISOString(),
      to: to.toISOString(),
      totals: sumWaste(priced),
      materials: await this.byMaterial(shopId, priced),
      jobs: await this.byCut(shopId, priced),
    };
  }

  private async byMaterial(shopId: string, priced: (PricedCut & { cut: CutRow })[]): Promise<WasteReport['materials']> {
    const ids = [...new Set(priced.map((p) => p.cut.plate_id))];
    // Tükenen tabaka silinmiş görünür; adı yine gerekir.
    const plates = ids.length ? await this.ds.manager.find(MaterialPlate, { where: { id: In(ids), shopId }, withDeleted: true }) : [];
    const nameOf = new Map(plates.map((p) => [p.id, p.kindName()]));
    const groups = new Map<string, PricedCut[]>();
    for (const p of priced) {
      const name = nameOf.get(p.cut.plate_id) ?? 'Malzeme';
      groups.set(name, [...(groups.get(name) ?? []), p]);
    }
    return rankWaste([...groups].map(([name, cuts]) => ({ name, ...sumWaste(cuts) })), TOP);
  }

  private async byCut(shopId: string, priced: (PricedCut & { cut: CutRow })[]): Promise<WasteReport['jobs']> {
    const ranked = rankWaste(priced.map((p) => ({ cut: p.cut, ...sumWaste([p]) })), TOP);
    const names = await loadLineNames(
      this.ds.manager,
      ranked.rows.map(({ cut }) => ({
        shopId,
        plateId: cut.title ? null : cut.plate_id,
        itemName: cut.title,
        widthMm: cut.width_mm,
        heightMm: cut.height_mm,
        billingUnit: cut.billing_unit,
      })),
      'Malzeme',
    );
    return {
      ...ranked,
      rows: ranked.rows.map(({ cut, ...figures }, i) => ({
        kind: cut.kind,
        refId: cut.ref_id,
        name: names[i],
        customerName: cut.customer,
        day: trDay(cut.day),
        ...figures,
      })),
    };
  }

  private async replay(shopId: string, plateIds: string[], cuts: CutRow[]) {
    const plates: { id: string; w: string | null; h: string | null }[] = plateIds.length
      ? await this.ds.query(`SELECT id, width_mm AS w, height_mm AS h FROM material_plates WHERE shop_id = $1 AND id = ANY($2)`, [shopId, plateIds])
      : [];
    return replayCuts(
      plates.map((p) => ({ id: p.id, widthMm: Number(p.w) || 0, heightMm: Number(p.h) || 0 })),
      cuts.map((c) => ({ id: c.id, plateId: c.plate_id, at: new Date(c.at), widthMm: Number(c.cw) || 0, heightMm: Number(c.ch) || 0 })),
    );
  }

  /** İş bitirilirken stoğa eklenen kalan parçanın alanı (iş kimliği → m²); parça sonradan kesildiyse ilk alanı. */
  private async offcuts(shopId: string, jobIds: string[]): Promise<Map<string, number>> {
    const out = new Map<string, number>();
    if (!jobIds.length) return out;
    const rows: { job_id: string; plate_id: string }[] = await this.ds.query(
      `SELECT ref_id AS job_id, plate_id FROM stock_movements
        WHERE shop_id = $1 AND ref_type = 'processing_job' AND type = 'initial' AND ref_id = ANY($2)`,
      [shopId, jobIds],
    );
    if (!rows.length) return out;
    const ids = rows.map((r) => r.plate_id);
    const { startM2 } = await this.replay(shopId, ids, await this.ds.query(CUTS_SQL, [shopId, ids]));
    for (const r of rows) out.set(r.job_id, (out.get(r.job_id) ?? 0) + (startM2.get(r.plate_id) ?? 0));
    return out;
  }
}
