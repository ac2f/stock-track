import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { buildPaginatedResult, PaginatedResult } from '../../common/dto/paginated-result';
import { isReplicaRole } from '../sync/sync-role';
import { ChangeRequestAppliers } from './change-request-appliers';
import { ChangeRequest, ChangeRequestStatus } from './change-request.entity';
import {
  businessInfoRows,
  CHANGE_REQUEST_TYPES,
  ChangeRequestType,
  ChangeRow,
  FieldMap,
  mergeSections,
  PendingStrategy,
  sameValue,
} from './change-request.types';

/** Talebi açan kişi. */
export interface ChangeRequestActor {
  /** Sistemin kendisi (zamanlanmış/otomatik iş) için null. */
  id: string | null;
  name: string;
}

export interface SubmitChangeRequest {
  shopId: string;
  type: ChangeRequestType;
  subjectKey?: string;
  title: string;
  proposed: Record<string, unknown>;
  snapshot: Record<string, unknown>;
  reason?: string | null;
  attachment?: Buffer | null;
  attachmentType?: string | null;
  actor: ChangeRequestActor;
  strategy: PendingStrategy;
}

/** Arayüze dönen talep. */
export interface ChangeRequestView {
  id: string;
  shopId: string;
  shopName: string | null;
  type: string;
  typeLabel: string;
  subjectKey: string;
  status: ChangeRequestStatus;
  title: string;
  proposed: Record<string, unknown>;
  snapshot: Record<string, unknown>;
  /** Fark görünümü: alan, eski, yeni. */
  rows: ChangeRow[];
  reason: string | null;
  hasAttachment: boolean;
  attachmentType: string | null;
  requestedBy: { id: string | null; name: string };
  decidedBy: { id: string | null; name: string | null } | null;
  decisionNote: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
  appliedResult: Record<string, unknown> | null;
  /** Yalnız sistem sahibinin ayrıntı görünümünde: talep açıldıktan sonra değişen mevcut veri. */
  conflicts?: string[];
}

export interface SubmitResult {
  /** Bekleyen talep (öneri mevcut veriyle aynıysa ve bekleyen talep yoksa null). */
  request: ChangeRequestView | null;
  /** Yeni talep açıldı mı (false: bekleyen talep güncellendi ya da olduğu gibi döndü). */
  created: boolean;
}

export interface ListQuery {
  status?: ChangeRequestStatus;
  type?: string;
  shopId?: string;
  page?: number;
  limit?: number;
}

/** Bildirim olayları (notifications/listeners/change-request.listeners.ts). */
export interface ChangeRequestSubmittedEvent {
  requestId: string;
  shopId: string;
  shopName: string;
  typeLabel: string;
  title: string;
  updated: boolean;
}
export interface ChangeRequestDecidedEvent {
  requestId: string;
  shopId: string;
  status: ChangeRequestStatus;
  typeLabel: string;
  title: string;
  note: string | null;
}

/** Onayda talep açıldıktan sonra değişen veri bulunursa (force olmadan) dönen kod. */
export const CONFLICT_CODE = 'CHANGE_REQUEST_CONFLICT';

/**
 * Değişiklik talepleri: aç (ya da bekleyeni güncelle), listele, onayla/reddet, geri çek.
 *
 * Onay merkezde yapılır: tablo yerel sunucuya eşitlenmez; yerel sunucuda talep açılmaz (409) —
 * katalog/işletme bilgisi değişikliği merkeze bağlıyken istenir.
 */
@Injectable()
export class ChangeRequestsService {
  private readonly logger = new Logger(ChangeRequestsService.name);

  constructor(
    @InjectRepository(ChangeRequest) private readonly repo: Repository<ChangeRequest>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly appliers: ChangeRequestAppliers,
    private readonly events: EventEmitter2,
  ) {}

  /**
   * Talep açar. Aynı işletmenin aynı tür + konuda bekleyen talebi varsa `strategy`ye göre:
   *  - merge: önerilen alanlar eskisinin üzerine yazılır; anlık görüntüde ilk değer korunur,
   *  - replace: yenisi eskisinin yerini alır (ek dahil),
   *  - keep: eskisi olduğu gibi döner.
   * `merge`de mevcut değerle aynı olan alanlar öneriden düşer; öneri boşalırsa bekleyen talep geri
   * çekilmiş sayılır (kullanıcı değişikliğinden vazgeçti).
   */
  async submit(input: SubmitChangeRequest): Promise<SubmitResult> {
    if (isReplicaRole()) {
      throw new ConflictException(
        'Onay gerektiren değişiklik yalnız merkez sunucuya bağlıyken istenebilir (şu an yerel sunucudasınız).',
      );
    }
    const subjectKey = (input.subjectKey ?? '').slice(0, 300);
    const title = input.title.slice(0, 300);
    const outcome = await this.dataSource.transaction(async (m) => {
      // Aynı konuda eşzamanlı iki talep tekil dizine çarpmasın: sıraya girer.
      await m.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
        `change_request:${input.shopId}:${input.type}:${subjectKey}`,
      ]);
      const existing = await m.findOne(ChangeRequest, {
        where: { shopId: input.shopId, type: input.type, subjectKey, status: ChangeRequestStatus.PENDING },
        // Aynı anda onaylanan talebin üstüne yazılmasın: onay bitince satır artık bekleyen değildir, yeni talep açılır.
        lock: { mode: 'pessimistic_write' },
      });
      if (existing && input.strategy === 'keep') {
        return { row: existing, created: false, changed: false };
      }

      let proposed = input.proposed;
      let snapshot = input.snapshot;
      if (input.strategy === 'merge') {
        if (existing) {
          proposed = mergeSections(existing.proposed, input.proposed);
          snapshot = mergeSections(existing.snapshot, input.snapshot, true);
        }
        proposed = dropUnchanged(proposed, snapshot);
        if (isEmptyProposal(proposed)) {
          if (!existing) return { row: null, created: false, changed: false };
          await this.close(m, existing, ChangeRequestStatus.CANCELLED, input.actor, 'Önerilen değerler mevcut bilgilerle aynı.');
          return { row: null, created: false, changed: false };
        }
      }

      const row =
        existing ??
        m.create(ChangeRequest, { shopId: input.shopId, type: input.type, subjectKey, status: ChangeRequestStatus.PENDING });
      row.title = title;
      row.proposed = proposed;
      row.snapshot = snapshot;
      if (input.reason !== undefined) row.reason = input.reason?.trim().slice(0, 2000) || null;
      if (input.attachment !== undefined || input.strategy === 'replace') {
        row.attachment = input.attachment ?? null;
        row.attachmentType = input.attachment ? input.attachmentType ?? 'application/octet-stream' : null;
      }
      row.requestedById = input.actor.id;
      row.requestedByName = input.actor.name.slice(0, 200);
      const saved = await m.save(row);
      return { row: saved, created: !existing, changed: true };
    });

    if (!outcome.row) return { request: null, created: false };
    const view = await this.view(outcome.row.id);
    if (outcome.changed) {
      const event: ChangeRequestSubmittedEvent = {
        requestId: view.id,
        shopId: view.shopId,
        shopName: view.shopName ?? '',
        typeLabel: view.typeLabel,
        title: view.title,
        updated: !outcome.created,
      };
      this.events.emit('change-request.submitted', event);
    }
    return { request: view, created: outcome.created };
  }

  /** İşletmenin talepleri. Yönetici (ve sistem sahibi) hepsini, diğer üyeler yalnız kendi açtıklarını görür. */
  async listForShop(
    shopId: string,
    viewer: { userId: string; seesAll: boolean },
    q: ListQuery,
  ): Promise<PaginatedResult<ChangeRequestView>> {
    return this.list({ ...q, shopId }, viewer.seesAll ? null : viewer.userId);
  }

  /** Sistem sahibi: bütün işletmelerin talepleri. */
  listAll(q: ListQuery): Promise<PaginatedResult<ChangeRequestView>> {
    return this.list(q, null);
  }

  private async list(q: ListQuery, requestedById: string | null): Promise<PaginatedResult<ChangeRequestView>> {
    const page = Math.max(1, q.page ?? 1);
    const limit = Math.min(100, Math.max(1, q.limit ?? 20));
    const qb = this.repo
      .createQueryBuilder('cr')
      .leftJoinAndSelect('cr.shop', 'shop')
      .orderBy('cr.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);
    if (q.shopId) qb.andWhere('cr.shopId = :shopId', { shopId: q.shopId });
    if (q.status) qb.andWhere('cr.status = :status', { status: q.status });
    if (q.type) qb.andWhere('cr.type = :type', { type: q.type });
    if (requestedById) qb.andWhere('cr.requestedById = :rid', { rid: requestedById });
    const [rows, total] = await qb.getManyAndCount();
    return buildPaginatedResult(
      rows.map((r) => this.toView(r)),
      total,
      page,
      limit,
    );
  }

  /** Bekleyen talep sayıları (Platform sekmesindeki rozet). */
  async pendingSummary(): Promise<{ total: number; byType: Record<string, number> }> {
    const rows: { type: string; n: string }[] = await this.dataSource.query(
      `SELECT type, count(*)::int AS n FROM change_requests
        WHERE status = 'pending' AND deleted_at IS NULL GROUP BY type`,
    );
    const byType: Record<string, number> = {};
    let total = 0;
    for (const r of rows) {
      byType[r.type] = Number(r.n);
      total += Number(r.n);
    }
    return { total, byType };
  }

  /** İşletmenin bekleyen talepleri (bant/uyarı için, sayfalamasız; çok azdır). */
  async pendingForShop(shopId: string): Promise<ChangeRequestView[]> {
    const rows = await this.repo.find({
      where: { shopId, status: ChangeRequestStatus.PENDING },
      relations: { shop: true },
      order: { createdAt: 'DESC' },
      take: 100,
    });
    return rows.map((r) => this.toView(r));
  }

  /** Sistem sahibi: ayrıntı + çakışmalar. */
  async getForOwner(id: string): Promise<ChangeRequestView> {
    const view = await this.view(id);
    if (view.status === ChangeRequestStatus.PENDING) {
      const row = await this.repo.findOne({ where: { id } });
      const applier = this.appliers.get(view.type);
      view.conflicts = row && applier?.conflicts ? await applier.conflicts(row) : [];
    }
    return view;
  }

  /** İşletme: kendi talebi (yönetici değilse yalnız kendi açtığı). */
  async getForShop(id: string, shopId: string, viewer: { userId: string; seesAll: boolean }): Promise<ChangeRequestView> {
    const row = await this.repo.findOne({ where: { id, shopId }, relations: { shop: true } });
    if (!row || (!viewer.seesAll && row.requestedById !== viewer.userId)) {
      throw new NotFoundException('Talep bulunamadı.');
    }
    return this.toView(row);
  }

  /** Talebin eki (bekleyen logo) — `shopId` verilirse yalnız o işletmenin talebi. */
  async attachment(
    id: string,
    scope?: { shopId: string; userId: string; seesAll: boolean },
  ): Promise<{ contentType: string; data: Buffer } | null> {
    const row = await this.repo
      .createQueryBuilder('cr')
      .addSelect('cr.attachment')
      .where('cr.id = :id', { id })
      .getOne();
    if (!row || (scope && (row.shopId !== scope.shopId || (!scope.seesAll && row.requestedById !== scope.userId)))) {
      throw new NotFoundException('Talep bulunamadı.');
    }
    if (!row.attachment) return null;
    return { contentType: row.attachmentType ?? 'application/octet-stream', data: row.attachment };
  }

  /**
   * Onaylar ve değişikliği UYGULAR. Talep satırı kilitlenir (aynı anda iki onay ya da onay + geri
   * çekme olmaz). Talep açıldıktan sonra mevcut veri değiştiyse `force` olmadan 409 döner.
   * Uygulama hata verirse talep beklemede kalır (hata iletisi döner; sistem sahibi reddedebilir).
   */
  async approve(id: string, actor: ChangeRequestActor, opts: { note?: string | null; force?: boolean; seenUpdatedAt?: string } = {}): Promise<ChangeRequestView> {
    const decided = await this.dataSource.transaction(async (m) => {
      const cr = await this.lockPending(m, id, true);
      // Bekleyen talep yeni önerilerle güncellenir: sistem sahibi görmediği değişikliği onaylamasın ("yine de uygula" dahil).
      if (opts.seenUpdatedAt && new Date(opts.seenUpdatedAt).getTime() !== new Date(cr.updatedAt).getTime()) {
        throw new ConflictException('İşletme bu talebi siz bakarken değiştirdi. Uygulanmadı; yeni hâlini inceleyip karar verin.');
      }
      const applier = this.appliers.get(cr.type);
      if (!applier) throw new BadRequestException('Bu talep türü uygulanamıyor.');
      if (!opts.force && applier.conflicts) {
        const conflicts = await applier.conflicts(cr);
        if (conflicts.length) {
          throw new ConflictException({
            message: `Talep açıldıktan sonra değişenler var: ${conflicts.join('; ')}. İnceleyip yine de uygulayabilir ya da reddedebilirsiniz.`,
            code: CONFLICT_CODE,
          });
        }
      }
      const result = await applier.apply(cr, cr.attachment ?? null);
      cr.appliedResult = result ?? null;
      return this.close(m, cr, ChangeRequestStatus.APPROVED, actor, opts.note ?? null);
    });
    this.logger.log(`Talep onaylandı: ${decided.type} (${decided.id}).`);
    this.emitDecided(decided);
    return this.view(decided.id);
  }

  /** Reddeder: hiçbir şey uygulanmaz. Not zorunludur (işletme nedenini görsün). */
  async reject(id: string, actor: ChangeRequestActor, note: string): Promise<ChangeRequestView> {
    const clean = note?.trim();
    if (!clean || clean.length < 3) throw new BadRequestException('Ret nedeni yazın (en az 3 karakter).');
    const decided = await this.dataSource.transaction(async (m) => {
      const cr = await this.lockPending(m, id);
      await this.appliers.get(cr.type)?.onReject?.(cr);
      return this.close(m, cr, ChangeRequestStatus.REJECTED, actor, clean);
    });
    this.emitDecided(decided);
    return this.view(decided.id);
  }

  /**
   * İşletme bekleyen talebini geri çeker. Talebi açan ya da işletme yöneticisi yapabilir.
   * Kendiliğinden açılmış ürün türünün incelemesi (catalog_template_review) geri çekilemez.
   */
  async cancel(
    id: string,
    shopId: string,
    viewer: { userId: string; userName: string; seesAll: boolean },
  ): Promise<ChangeRequestView> {
    const decided = await this.dataSource.transaction(async (m) => {
      const cr = await this.lockPending(m, id, false, shopId);
      if (!viewer.seesAll && cr.requestedById !== viewer.userId) {
        throw new ForbiddenException('Bu talebi yalnız açan kişi ya da işletme yöneticisi geri çekebilir.');
      }
      if (cr.type === 'catalog_template_review') {
        throw new BadRequestException('Kendiliğinden açılan ürün türünün incelemesi geri çekilemez.');
      }
      return this.close(m, cr, ChangeRequestStatus.CANCELLED, { id: viewer.userId, name: viewer.userName }, null);
    });
    return this.view(decided.id);
  }

  // ── iç yardımcılar ──────────────────────────────────────────────

  private async lockPending(m: EntityManager, id: string, withAttachment = false, shopId?: string): Promise<ChangeRequest> {
    const qb = m
      .createQueryBuilder(ChangeRequest, 'cr')
      .where('cr.id = :id', { id })
      .setLock('pessimistic_write');
    if (withAttachment) qb.addSelect('cr.attachment');
    if (shopId) qb.andWhere('cr.shopId = :shopId', { shopId });
    const cr = await qb.getOne();
    if (!cr) throw new NotFoundException('Talep bulunamadı.');
    if (cr.status !== ChangeRequestStatus.PENDING) {
      throw new BadRequestException('Bu talep artık beklemiyor (karara bağlanmış ya da geri çekilmiş).');
    }
    return cr;
  }

  private async close(
    m: EntityManager,
    cr: ChangeRequest,
    status: ChangeRequestStatus,
    actor: ChangeRequestActor,
    note: string | null,
  ): Promise<ChangeRequest> {
    cr.status = status;
    cr.decidedById = actor.id;
    cr.decidedByName = actor.name.slice(0, 200);
    cr.decisionNote = note?.trim().slice(0, 2000) || null;
    cr.decidedAt = new Date();
    // Ek (bekleyen logo) karardan sonra gerekmez: onaylandıysa yerine yazıldı, değilse atılır.
    cr.attachment = null;
    return m.save(cr);
  }

  private emitDecided(cr: ChangeRequest): void {
    const event: ChangeRequestDecidedEvent = {
      requestId: cr.id,
      shopId: cr.shopId,
      status: cr.status,
      typeLabel: typeLabel(cr.type),
      title: cr.title,
      note: cr.decisionNote,
    };
    this.events.emit('change-request.decided', event);
  }

  private async view(id: string): Promise<ChangeRequestView> {
    const row = await this.repo.findOne({ where: { id }, relations: { shop: true } });
    if (!row) throw new NotFoundException('Talep bulunamadı.');
    return this.toView(row);
  }

  toView(r: ChangeRequest): ChangeRequestView {
    const applier = this.appliers.get(r.type);
    return {
      id: r.id,
      shopId: r.shopId,
      shopName: r.shop?.name ?? null,
      type: r.type,
      typeLabel: typeLabel(r.type),
      subjectKey: r.subjectKey,
      status: r.status,
      title: r.title,
      proposed: r.proposed ?? {},
      snapshot: r.snapshot ?? {},
      rows: applier?.rows ? applier.rows(r) : defaultRows(r),
      reason: r.reason ?? null,
      hasAttachment: !!r.attachmentType,
      attachmentType: r.attachmentType ?? null,
      requestedBy: { id: r.requestedById ?? null, name: r.requestedByName ?? '' },
      decidedBy: r.decidedAt ? { id: r.decidedById ?? null, name: r.decidedByName ?? null } : null,
      decisionNote: r.decisionNote ?? null,
      decidedAt: r.decidedAt ? new Date(r.decidedAt).toISOString() : null,
      createdAt: new Date(r.createdAt).toISOString(),
      updatedAt: new Date(r.updatedAt).toISOString(),
      appliedResult: r.appliedResult ?? null,
    };
  }
}

export function typeLabel(type: string): string {
  return (CHANGE_REQUEST_TYPES as Record<string, string>)[type] ?? type;
}

/** İşletme bilgisi talebinde bölüm bazlı farklar; diğerlerinde önerilen alanlar. */
function defaultRows(r: ChangeRequest): ChangeRow[] {
  if (r.type === 'business_info') return businessInfoRows(r.proposed ?? {}, r.snapshot ?? {});
  return Object.entries(r.proposed ?? {}).map(([key, after]) => ({
    key,
    label: key,
    before: (r.snapshot ?? {})[key] ?? null,
    after,
  }));
}

/** Bölümlü öneriden mevcut değerle (anlık görüntü) aynı olan alanları atar. */
export function dropUnchanged(proposed: Record<string, unknown>, snapshot: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [section, fields] of Object.entries(proposed)) {
    if (!fields || typeof fields !== 'object' || Array.isArray(fields)) {
      out[section] = fields;
      continue;
    }
    const snap = (snapshot[section] ?? {}) as FieldMap;
    const kept: FieldMap = {};
    for (const [k, v] of Object.entries(fields as FieldMap)) {
      if (!sameValue(v, snap[k])) kept[k] = v;
    }
    if (Object.keys(kept).length) out[section] = kept;
  }
  return out;
}

function isEmptyProposal(p: Record<string, unknown>): boolean {
  return Object.keys(p).length === 0;
}
