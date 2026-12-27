import { JOB_QTY_COLS, jobQuantityUnit } from '../../quotes/quote-measure';
import { BadRequestException, ConflictException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, IsNull } from 'typeorm';
import { ShopContext } from '../../../common/shop/shop-context';
import { AuditService } from '../../audit/audit.service';
import { ProcessingStatus } from '../../../common/enums/processing-status.enum';
import { ProcessingJob } from '../../processing/entities/processing-job.entity';
import { JobStageHistory } from '../entities/job-stage-history.entity';
import { JobStage } from '../entities/job-stage.entity';
import { DEFAULT_STAGES, nextStageId, normalizeStages, StageInput } from '../field.util';
import { JOB_NAME_COLS, withJobNames } from '../../materials/line-name.loader';

export interface StageView {
  id: string;
  name: string;
  position: number;
}

const stageView = (s: JobStage): StageView => ({ id: s.id, name: s.name, position: s.position });

/**
 * İş emri aşamaları: işletmenin sıralı listesi, işin aşaması, geçmiş ve pano. Aşama, üretim durumundan
 * (bekliyor/işleniyor/tamamlandı — stok ve cariyi etkiler) bağımsızdır; yalnız atölyedeki ilerlemeyi gösterir.
 */
@Injectable()
export class JobStagesService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly audit: AuditService,
    // Müşteri bildirimi olayı (yoksa yayınlanmaz: birim testleri).
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  /** Sıralı aşamalar; hiç yoksa varsayılan beşi yazar (danışma kilidiyle bir kez). */
  async list(): Promise<StageView[]> {
    const repo = this.ds.getRepository(JobStage);
    let rows = await repo.find({ order: { position: 'ASC', createdAt: 'ASC' } });
    if (!rows.length) {
      const shopId = ShopContext.requireShopId();
      await this.ds.transaction(async (m) => {
        await m.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`stages:${shopId}`]);
        const r = m.getRepository(JobStage);
        if (await r.count()) return;
        await r.save(DEFAULT_STAGES.map((name, position) => r.create({ name, position })));
      });
      rows = await repo.find({ order: { position: 'ASC', createdAt: 'ASC' } });
    }
    return rows.map(stageView);
  }

  /**
   * Listeyi toptan değiştirir: kimlikli öğe yeniden adlanır/sıralanır, kimliksiz yeni olur, listede olmayan
   * silinir (üzerinde iş varsa reddedilir — önce işler başka aşamaya alınmalı).
   */
  async replace(items: StageInput[]): Promise<StageView[]> {
    const chk = normalizeStages(items);
    if (!chk.ok) throw new BadRequestException(chk.reason);
    const current = await this.list();
    const known = new Set(current.map((s) => s.id));
    for (const it of chk.items) {
      if (it.id && !known.has(it.id)) throw new BadRequestException('Bilinmeyen aşama kimliği.');
    }
    const keepIds = new Set(chk.items.filter((i) => i.id).map((i) => i.id!));
    if (keepIds.size !== chk.items.filter((i) => i.id).length) throw new BadRequestException('Aynı aşama iki kez yazılmış.');
    const removed = current.filter((s) => !keepIds.has(s.id));
    if (removed.length) {
      const inUse = await this.ds
        .getRepository(ProcessingJob)
        .createQueryBuilder('j')
        .where('j.stage_id IN (:...ids)', { ids: removed.map((s) => s.id) })
        .andWhere("j.status IN ('pending','in_progress')")
        .getCount();
      if (inUse) {
        throw new ConflictException(`Silinmek istenen aşamada ${inUse} aktif iş var; önce onları başka aşamaya alın.`);
      }
    }
    await this.ds.transaction(async (m) => {
      const r = m.getRepository(JobStage);
      if (removed.length) {
        // Tamamlanmış işlerdeki bağ da çözülür; geçmiş kayıtlarında aşama adı zaten saklıdır.
        await m.getRepository(ProcessingJob).createQueryBuilder().update().set({ stageId: null }).where('stage_id IN (:...ids)', { ids: removed.map((s) => s.id) }).execute();
        await r.softDelete(removed.map((s) => s.id));
      }
      for (const [position, it] of chk.items.entries()) {
        if (it.id) await r.update({ id: it.id }, { name: it.name, position });
        else await r.save(r.create({ name: it.name, position }));
      }
    });
    await this.audit.record({
      action: 'update',
      entity: 'job_stages',
      summary: `İş aşamaları düzenlendi: ${chk.items.map((i) => i.name).join(' → ')}`,
    });
    return this.list();
  }

  private async job(jobId: string): Promise<ProcessingJob> {
    const job = await this.ds.getRepository(ProcessingJob).createQueryBuilder('j').where('j.id = :id', { id: jobId }).getOne();
    if (!job) throw new NotFoundException('İş bulunamadı.');
    return job;
  }

  /** Bir işi belirtilen aşamaya alır; geçmişe yazar. Aynı aşamaya geçiş sessizce reddedilir. */
  async setStage(jobId: string, stageId: string, user: { id: string; name?: string }, note?: string) {
    const job = await this.job(jobId);
    if (job.status === ProcessingStatus.CANCELLED) throw new ConflictException('İptal edilen işin aşaması değiştirilemez.');
    const stages = await this.list();
    const to = stages.find((s) => s.id === stageId);
    if (!to) throw new BadRequestException('Aşama bulunamadı.');
    if (job.stageId === to.id) throw new ConflictException('İş zaten bu aşamada.');
    const from = stages.find((s) => s.id === job.stageId);
    let historyId = '';
    await this.ds.transaction(async (m) => {
      // Okunan aşama değişmişse (çift basış, başka çalışan) ikinci kez yazılmaz; müşteriye iki bildirim gitmez.
      const done = await m
        .getRepository(ProcessingJob)
        .update({ id: jobId, stageId: job.stageId ?? IsNull() }, { stageId: to.id, stageChangedAt: ShopContext.now() });
      if (!done.affected) throw new ConflictException('İşin aşaması az önce değişti; listeyi yenileyin.');
      const h = m.getRepository(JobStageHistory);
      const row = await h.save(
        h.create({
          jobId,
          fromStageName: from?.name ?? null,
          toStageId: to.id,
          toStageName: to.name,
          changedById: user.id,
          changedByName: user.name?.slice(0, 120) ?? null,
          note: note?.trim().slice(0, 300) || null,
        }),
      );
      historyId = row.id;
    });
    // Müşteri bildirimi (aşama değişti / teslim edildi): commit sonrası olay.
    this.events?.emit('job.stage-changed', { jobId, stageName: to.name, historyId });
    await this.audit.record({
      action: 'stage',
      entity: 'processing_jobs',
      entityId: jobId,
      summary: `İş aşaması: ${from?.name ?? '—'} → ${to.name}`,
      changes: { from: from?.name ?? null, to: to.name, note: note ?? null },
    });
    return { jobId, stage: to };
  }

  /** Düğmeyle ilerlet: sıradaki aşamaya (aşamasız işte ilkine) alır. */
  async advance(jobId: string, user: { id: string; name?: string }, note?: string) {
    const job = await this.job(jobId);
    const stages = await this.list();
    const next = nextStageId(stages.map((s) => s.id), job.stageId);
    if (!next) throw new ConflictException('İş zaten son aşamada.');
    return this.setStage(jobId, next, user, note);
  }

  async history(jobId: string) {
    await this.job(jobId);
    const rows = await this.ds.getRepository(JobStageHistory).find({ where: { jobId }, order: { createdAt: 'DESC' }, take: 100 });
    return rows.map((h) => ({
      id: h.id,
      from: h.fromStageName ?? null,
      to: h.toStageName,
      by: h.changedByName ?? null,
      note: h.note ?? null,
      at: h.createdAt,
    }));
  }

  /** Pano: aşama sütunları + "Aşamasız" için null; yalnız aktif (bekleyen/işlenen) işler. */
  async board() {
    const stages = await this.list();
    const shopId = ShopContext.requireShopId();
    const raw: Record<string, unknown>[] = await this.ds.query(
      `SELECT j.id, ${JOB_NAME_COLS}, j.status, j.quantity, j.width_mm, j.height_mm, ${JOB_QTY_COLS},
              j.stage_id, j.stage_changed_at, j.processed_at, c.name AS customer_name, m.name AS machine_name,
              (SELECT MIN(a.starts_at) FROM field_appointments a
                WHERE a.job_id = j.id AND a.shop_id = j.shop_id AND a.deleted_at IS NULL
                  AND a.status = 'planned' AND a.starts_at >= now()) AS next_appointment
         FROM processing_jobs j
         LEFT JOIN customers c ON c.id = j.customer_id
         LEFT JOIN machines m ON m.id = j.machine_id
        WHERE j.shop_id = $1 AND j.deleted_at IS NULL AND j.status IN ('pending','in_progress')
        ORDER BY j.processed_at ASC LIMIT 500`,
      [shopId],
    );
    const rows = await withJobNames(this.ds.manager, raw);
    const valid = new Set(stages.map((s) => s.id));
    const card = (r: Record<string, unknown>) => ({
      id: String(r.id),
      name: String(r.job_name),
      status: r.status as string,
      quantity: Number(r.quantity),
      quantityUnit: jobQuantityUnit(r),
      widthMm: r.width_mm == null ? null : Number(r.width_mm),
      heightMm: r.height_mm == null ? null : Number(r.height_mm),
      customerName: (r.customer_name as string) ?? null,
      machineName: (r.machine_name as string) ?? null,
      stageChangedAt: (r.stage_changed_at as Date) ?? null,
      nextAppointment: (r.next_appointment as Date) ?? null,
    });
    const columns: { stage: StageView | null; jobs: ReturnType<typeof card>[] }[] = [
      { stage: null, jobs: rows.filter((r) => !r.stage_id || !valid.has(String(r.stage_id))).map(card) },
      ...stages.map((s) => ({ stage: s, jobs: rows.filter((r) => r.stage_id === s.id).map(card) })),
    ];
    return { stages, columns };
  }
}
