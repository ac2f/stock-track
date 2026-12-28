import { BadRequestException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ShopContext } from '../../../common/shop/shop-context';
import { AuditService } from '../../audit/audit.service';
import type { ShopAccessInfo } from '../../shops/shop-access.service';
import { FieldAppointment } from '../entities/field-appointment.entity';
import { isManager } from '../field-access';
import { dayBounds, findConflicts, Slot } from '../field.util';
import type { CreateAppointmentDto, QueryAppointmentsDto, UpdateAppointmentDto } from '../dto/field.dto';
import { JOB_NAME_COLS, withJobNames } from '../../materials/line-name.loader';

export interface MemberView {
  id: string;
  name: string;
}

/**
 * Keşif / montaj / teslim randevuları. Yönetici/sistem sahibi hepsini yönetir; çalışan yalnız kendisine
 * atanmış randevunun zamanını, notunu ve durumunu düzenler (atamayı değiştiremez, silemez). Çakışma
 * (aynı çalışan, kesişen saat) engel değil UYARIdır: yanıtta `conflicts` döner.
 */
@Injectable()
export class FieldAppointmentsService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly audit: AuditService,
    // Müşteri bildirimi olayları (yoksa yayınlanmaz: birim testleri).
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  /** Dükkânın çalışanları (atama listesi). */
  async members(): Promise<MemberView[]> {
    const rows: { id: string; full_name: string }[] = await this.ds.query(
      `SELECT u.id, u.full_name FROM shop_members m JOIN users u ON u.id = m.user_id
        WHERE m.shop_id = $1 AND u.deleted_at IS NULL AND u.is_active ORDER BY u.full_name`,
      [ShopContext.requireShopId()],
    );
    return rows.map((r) => ({ id: r.id, name: r.full_name }));
  }

  private async assertAssignees(ids: string[]): Promise<void> {
    if (!ids.length) return;
    const members = await this.members();
    const ok = new Set(members.map((m) => m.id));
    if (ids.some((i) => !ok.has(i))) throw new BadRequestException('Atanan kişi bu işletmenin çalışanı değil.');
  }

  private async assertLinks(jobId?: string | null, quoteId?: string | null): Promise<void> {
    const shopId = ShopContext.requireShopId();
    if (jobId) {
      const r = await this.ds.query(`SELECT 1 FROM processing_jobs WHERE id = $1 AND shop_id = $2 AND deleted_at IS NULL`, [jobId, shopId]);
      if (!r.length) throw new NotFoundException('İş bulunamadı.');
    }
    if (quoteId) {
      const r = await this.ds.query(`SELECT 1 FROM quotes WHERE id = $1 AND shop_id = $2 AND deleted_at IS NULL`, [quoteId, shopId]);
      if (!r.length) throw new NotFoundException('Teklif bulunamadı.');
    }
  }

  private async view(where: string, params: unknown[]) {
    const shopId = ShopContext.requireShopId();
    const rows: Record<string, unknown>[] = await this.ds.query(
      `SELECT a.id, a.kind, a.title, a.starts_at, a.duration_minutes, a.address, a.assignee_ids, a.note, a.status,
              a.job_id, a.quote_id, q.quote_no, ${JOB_NAME_COLS},
              COALESCE(c.name, qc.name) AS customer_name, COALESCE(c.phone, qc.phone) AS customer_phone
         FROM field_appointments a
         LEFT JOIN processing_jobs j ON j.id = a.job_id AND j.shop_id = a.shop_id
         LEFT JOIN customers c ON c.id = j.customer_id
         LEFT JOIN quotes q ON q.id = COALESCE(a.quote_id, j.quote_id) AND q.shop_id = a.shop_id
         LEFT JOIN customers qc ON qc.id = q.buyer_customer_id
        WHERE a.shop_id = $1 AND a.deleted_at IS NULL AND ${where}
        ORDER BY a.starts_at ASC LIMIT 500`,
      [shopId, ...params],
    );
    const names = new Map((await this.members()).map((m) => [m.id, m.name]));
    return (await withJobNames(this.ds.manager, rows)).map((r) => ({
      id: String(r.id),
      kind: r.kind as string,
      title: String(r.title),
      startsAt: r.starts_at as Date,
      endsAt: new Date(new Date(r.starts_at as string).getTime() + Number(r.duration_minutes) * 60_000),
      durationMinutes: Number(r.duration_minutes),
      address: (r.address as string) ?? null,
      assignees: ((r.assignee_ids as string[]) ?? []).map((id) => ({ id, name: names.get(id) ?? '—' })),
      note: (r.note as string) ?? null,
      status: r.status as string,
      jobId: (r.job_id as string) ?? null,
      quoteId: (r.quote_id as string) ?? null,
      quoteNo: (r.quote_no as string) ?? null,
      jobName: (r.job_name as string) ?? null,
      customerName: (r.customer_name as string) ?? null,
      customerPhone: (r.customer_phone as string) ?? null,
    }));
  }

  async list(q: QueryAppointmentsDto) {
    const where: string[] = [];
    const params: unknown[] = [];
    const add = (sql: string, v: unknown) => {
      params.push(v);
      where.push(sql.replace('?', `$${params.length + 1}`));
    };
    if (q.from) add('a.starts_at >= ?', new Date(q.from));
    if (q.to) add('a.starts_at < ?', new Date(q.to));
    if (q.assigneeId) add('? = ANY(a.assignee_ids)', q.assigneeId);
    if (q.jobId) add('a.job_id = ?', q.jobId);
    if (q.quoteId) add('a.quote_id = ?', q.quoteId);
    if (q.status) add('a.status = ?', q.status);
    return this.view(where.length ? where.join(' AND ') : 'TRUE', params);
  }

  /** "Bugünkü işlerim": oturumdaki çalışana atanmış, iptal edilmemiş randevular. */
  async mineToday(userId: string, from?: string, to?: string) {
    const b = from && to ? { from: new Date(from), to: new Date(to) } : dayBounds(new Date(), 180);
    return this.view(`$2 = ANY(a.assignee_ids) AND a.status <> 'cancelled' AND a.starts_at >= $3 AND a.starts_at < $4`, [userId, b.from, b.to]);
  }

  private async conflictsFor(slot: Slot) {
    if (!slot.assigneeIds.length) return [];
    // Adayın günü ± 1 gün içindeki aynı çalışanların randevuları yeterli (süre üst sınırı 12 saat).
    const lo = new Date(slot.startsAt.getTime() - 24 * 3600_000);
    const hi = new Date(slot.startsAt.getTime() + 24 * 3600_000);
    const rows = await this.ds
      .getRepository(FieldAppointment)
      .createQueryBuilder('a')
      .where('a.starts_at >= :lo AND a.starts_at < :hi', { lo, hi })
      .andWhere("a.status <> 'cancelled'")
      .andWhere('a.assignee_ids && :ids', { ids: slot.assigneeIds })
      .getMany();
    const hits = findConflicts(slot, rows.map((r) => ({ id: r.id, startsAt: r.startsAt, durationMinutes: r.durationMinutes, assigneeIds: r.assigneeIds, status: r.status })));
    if (!hits.length) return [];
    const names = new Map((await this.members()).map((m) => [m.id, m.name]));
    return hits.map((h) => {
      const r = rows.find((x) => x.id === h.id)!;
      return { id: h.id, title: r.title, startsAt: r.startsAt, users: h.userIds.map((u) => names.get(u) ?? '—') };
    });
  }

  async create(shop: ShopAccessInfo, userId: string, dto: CreateAppointmentDto) {
    await this.assertLinks(dto.jobId, dto.quoteId);
    const assigneeIds = [...new Set(dto.assigneeIds ?? [])];
    await this.assertAssignees(assigneeIds);
    const repo = this.ds.getRepository(FieldAppointment);
    const saved = await repo.save(
      repo.create({
        jobId: dto.jobId ?? null,
        quoteId: dto.quoteId ?? null,
        kind: dto.kind,
        title: dto.title.trim(),
        startsAt: new Date(dto.startsAt),
        durationMinutes: dto.durationMinutes ?? 60,
        address: dto.address?.trim() || null,
        assigneeIds,
        note: dto.note?.trim() || null,
        status: 'planned',
        createdById: userId,
      }),
    );
    const conflicts = await this.conflictsFor(saved);
    // Müşteri bildirimi: randevu oluşturuldu (müşteri, bağlı iş/teklifinden bulunur).
    this.events?.emit('appointment.created', { id: saved.id });
    await this.audit.record({
      action: 'create',
      entity: 'field_appointments',
      entityId: saved.id,
      summary: `Randevu eklendi: ${saved.title}`,
      changes: { kind: saved.kind, startsAt: saved.startsAt, assigneeIds, byManager: isManager(shop) },
    });
    return { appointment: (await this.view('a.id = $2', [saved.id]))[0], conflicts };
  }

  async update(shop: ShopAccessInfo, userId: string, id: string, dto: UpdateAppointmentDto) {
    const repo = this.ds.getRepository(FieldAppointment);
    const cur = await repo.findOne({ where: { id } });
    if (!cur) throw new NotFoundException('Randevu bulunamadı.');
    const manager = isManager(shop);
    if (!manager && !cur.assigneeIds.includes(userId)) {
      throw new ForbiddenException('Yalnız size atanmış randevuyu düzenleyebilirsiniz.');
    }
    if (!manager && dto.assigneeIds !== undefined) {
      throw new ForbiddenException('Randevunun atamasını yalnız işletme yöneticisi değiştirebilir.');
    }
    const patch: Partial<FieldAppointment> = {};
    if (dto.kind !== undefined) patch.kind = dto.kind;
    if (dto.title !== undefined) patch.title = dto.title.trim();
    if (dto.startsAt !== undefined) patch.startsAt = new Date(dto.startsAt);
    if (dto.durationMinutes !== undefined) patch.durationMinutes = dto.durationMinutes;
    if (dto.address !== undefined) patch.address = dto.address?.trim() || null;
    if (dto.note !== undefined) patch.note = dto.note?.trim() || null;
    if (dto.status !== undefined) patch.status = dto.status;
    if (dto.assigneeIds !== undefined) {
      patch.assigneeIds = [...new Set(dto.assigneeIds)];
      // Zaten atanmış, sonradan ayrılmış çalışan kaydı kilitlemesin: yalnız yeni eklenenler denetlenir.
      await this.assertAssignees(patch.assigneeIds.filter((u) => !cur.assigneeIds.includes(u)));
    }
    if (dto.jobId !== undefined || dto.quoteId !== undefined) {
      if (!manager) throw new ForbiddenException('Randevunun bağlı kaydını yalnız işletme yöneticisi değiştirebilir.');
      await this.assertLinks(dto.jobId, dto.quoteId);
      if (dto.jobId !== undefined) patch.jobId = dto.jobId;
      if (dto.quoteId !== undefined) patch.quoteId = dto.quoteId;
    }
    if (Object.keys(patch).length) await repo.update({ id }, patch);
    const merged = { ...cur, ...patch } as FieldAppointment;
    // Müşteri bildirimi: iptal / tamamlandı (teslim) / zaman-adres değişti.
    if (patch.status && patch.status !== cur.status) {
      if (patch.status === 'cancelled') this.events?.emit('appointment.cancelled', { id });
      else if (patch.status === 'done') this.events?.emit('appointment.done', { id });
    }
    const timeChanged = patch.startsAt !== undefined && new Date(patch.startsAt).getTime() !== new Date(cur.startsAt).getTime();
    const placeChanged = patch.address !== undefined && (patch.address ?? null) !== (cur.address ?? null);
    if ((timeChanged || placeChanged) && merged.status === 'planned') {
      this.events?.emit('appointment.changed', { id, rev: new Date().toISOString() });
    }
    const conflicts = await this.conflictsFor(merged);
    await this.audit.record({
      action: 'update',
      entity: 'field_appointments',
      entityId: id,
      summary: `Randevu güncellendi: ${merged.title}${dto.status ? ` (${{ planned: 'planlı', done: 'tamamlandı', cancelled: 'iptal' }[dto.status] ?? dto.status})` : ''}`,
      changes: patch,
    });
    return { appointment: (await this.view('a.id = $2', [id]))[0], conflicts };
  }

  async remove(shop: ShopAccessInfo, id: string): Promise<void> {
    if (!isManager(shop)) throw new ForbiddenException('Randevuyu yalnız işletme yöneticisi silebilir (çalışan iptal edebilir).');
    const repo = this.ds.getRepository(FieldAppointment);
    const cur = await repo.findOne({ where: { id } });
    if (!cur) throw new NotFoundException('Randevu bulunamadı.');
    await repo.softDelete({ id });
    await this.audit.record({ action: 'delete', entity: 'field_appointments', entityId: id, summary: `Randevu silindi: ${cur.title}` });
  }
}
