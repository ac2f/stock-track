import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ShopContext } from '../../../common/shop/shop-context';
import { finishDays, jobMinutes, LoadJob, MinutesSource, splitCamMinutes, withMargin } from '../machine-load.util';

export interface MachineLoad {
  machineId: string;
  machineName: string;
  /** Kuyruktaki işlerin bilinen toplam süresi. */
  minutes: number;
  /** Süresi bilinmeyen iş sayısı. */
  unknownJobs: number;
  /** Son işin bittiği gün; süresi bilinen iş yoksa null. */
  finishDay: string | null;
  jobs: { id: string; minutes: number | null; source: MinutesSource | null; finishDay: string }[];
}

export interface SuggestedDay {
  day: string | null;
  /** Günü belirleyen (en geç bitiren) makine. */
  machineName: string | null;
  /** Bu makinede kuyrukta bekleyen, süresi bilinmeyen iş sayısı. */
  unknownJobs: number;
}

type Row = Record<string, string | null>;
const num = (v: string | null): number | null => (v == null ? null : Number(v));
const JOB = `j.id, j.quote_id, j.plate_id, j.service_type_id, j.billing_unit, j.quantity, j.width_mm, j.height_mm, j.quantity_value,
  j.estimated_minutes, j.machine_id`;
const toJob = (r: Row): LoadJob => ({
  id: r.id!,
  quoteId: r.quote_id,
  plateId: r.plate_id,
  serviceTypeId: r.service_type_id,
  billingUnit: r.billing_unit!,
  quantity: Number(r.quantity),
  widthMm: num(r.width_mm),
  heightMm: num(r.height_mm),
  quantityValue: Number(r.quantity_value),
  estimatedMinutes: num(r.estimated_minutes),
});

/** Makinenin önündeki iş ve bittiği gün. Yalnız günlük saati yazılmış makineler; hiçbir kaydı değiştirmez. */
@Injectable()
export class MachineLoadService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  async loads(): Promise<MachineLoad[]> {
    return (await this.plan()).map(({ perDay, jobs, ...m }) => {
      const days = finishDays(jobs.map((j) => j.minutes ?? 0), perDay, ShopContext.now());
      const known = jobs.filter((j) => j.minutes != null);
      return {
        ...m,
        minutes: Math.round(known.reduce((s, j) => s + j.minutes!, 0)),
        unknownJobs: jobs.length - known.length,
        finishDay: known.length ? days[days.length - 1] : null,
        jobs: jobs.map((j, i) => ({ ...j, minutes: j.minutes == null ? null : Math.round(j.minutes * 10) / 10, finishDay: days[i] })),
      };
    });
  }

  /** `work`: teklifin makine başına eklenecek süresi (bilinmiyorsa 0). İş, makinenin bugünkü kuyruğunun sonuna konur. */
  async suggest(work: { machineId: string; minutes: number }[]): Promise<SuggestedDay> {
    let best: SuggestedDay = { day: null, machineName: null, unknownJobs: 0 };
    for (const m of await this.plan([...new Set(work.map((w) => w.machineId))])) {
      const own = work.filter((w) => w.machineId === m.machineId).reduce((s, w) => s + w.minutes, 0);
      const days = finishDays([...m.jobs.map((j) => j.minutes ?? 0), own], m.perDay, ShopContext.now());
      const day = withMargin(days[days.length - 1]);
      if (!best.day || day > best.day) {
        best = { day, machineName: m.machineName, unknownJobs: m.jobs.filter((j) => j.minutes == null).length };
      }
    }
    return best;
  }

  private async plan(ids?: string[]) {
    const shopId = ShopContext.requireShopId();
    const machines: Row[] = await this.ds.query(
      `SELECT id, name, daily_hours, minutes_per_m2, quantity FROM machines
        WHERE shop_id = $1 AND deleted_at IS NULL AND daily_hours > 0 AND ($2::uuid[] IS NULL OR id = ANY($2)) ORDER BY name`,
      [shopId, ids ?? null],
    );
    if (!machines.length) return [];
    // Kuyruk ekranındaki sıra (ProcessingService.queue).
    const rows: Row[] = await this.ds.query(
      `SELECT ${JOB} FROM processing_jobs j
        WHERE j.shop_id = $1 AND j.deleted_at IS NULL AND j.status IN ('pending', 'in_progress') AND j.machine_id = ANY($2)
        ORDER BY j.queue_order ASC NULLS LAST, j.processed_at, j.created_at, j.id`,
      [shopId, machines.map((m) => m.id)],
    );
    const cam = await this.camMinutes(shopId, [...new Set(rows.map((r) => r.quote_id).filter((v): v is string => !!v))]);
    return machines.map((m) => ({
      machineId: m.id!,
      machineName: m.name!,
      perDay: Number(m.daily_hours) * 60 * Math.max(1, Number(m.quantity)),
      jobs: rows
        .filter((r) => r.machine_id === m.id)
        .map((r) => {
          const t = jobMinutes(toJob(r), cam.get(r.id!), num(m.minutes_per_m2));
          return { id: r.id!, minutes: t?.minutes ?? null, source: t?.source ?? null };
        }),
    }));
  }

  /** Tekliflerin son kesim raporundaki sürenin işlere düşen payı. */
  private async camMinutes(shopId: string, quoteIds: string[]): Promise<Map<string, number>> {
    const out = new Map<string, number>();
    if (!quoteIds.length) return out;
    const reports: { quote_id: string; minutes: string; sheets: { plateId: string | null }[] | null }[] = await this.ds.query(
      `SELECT DISTINCT ON (quote_id) quote_id, minutes, sheets FROM corel_cut_reports
        WHERE shop_id = $1 AND quote_id = ANY($2) AND deleted_at IS NULL AND minutes > 0 ORDER BY quote_id, created_at DESC`,
      [shopId, quoteIds],
    );
    if (!reports.length) return out;
    const jobs: Row[] = await this.ds.query(
      `SELECT ${JOB} FROM processing_jobs j WHERE j.shop_id = $1 AND j.quote_id = ANY($2) AND j.deleted_at IS NULL AND j.status <> 'cancelled'`,
      [shopId, reports.map((r) => r.quote_id)],
    );
    for (const r of reports) {
      const own = jobs.filter((j) => j.quote_id === r.quote_id).map(toJob);
      for (const [id, min] of splitCamMinutes(Number(r.minutes), (r.sheets ?? []).map((s) => s.plateId), own)) out.set(id, min);
    }
    return out;
  }
}
