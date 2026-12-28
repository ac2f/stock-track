import { utf8Name } from '../../../common/files/upload-check.util';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AuditService } from '../../audit/audit.service';
import { linkedRecordSql, requestQuoteSql, shopOpenSql, visibleQuoteSql } from '../../customer-accounts/services/customer-access.sql';
import { JOB_NAME_COLS, withJobNames } from '../../materials/line-name.loader';
import { openFile } from '../../../common/files/file-store';

/**
 * Kimin adına bakılıyor: müşteri paneli hesabı ya da portal bağlantısındaki müşteri kaydı.
 * İkisi de yalnız KENDİNE ait provayı/dosyayı görür; kimlik istekten değil jetondan gelir.
 */
export type CustomerScope =
  | { kind: 'account'; accountId: string; name: string }
  | { kind: 'portal'; customerId: string; shopId: string; name: string };

export type ProofDecision = 'approved' | 'revision';

/** Panelde/portalda görünen prova (iç not, kullanıcı kimliği, maliyet YOK). */
export interface CustomerProofView {
  id: string;
  version: number;
  label: string;
  title: string | null;
  note: string | null;
  status: string;
  fileName: string;
  mimeType: string;
  size: number;
  createdAt: Date;
  respondedAt: Date | null;
  responseNote: string | null;
  /** Yanıt verilebilir mi (bekleyen ve güncel sürüm). */
  canRespond: boolean;
  /** Bağlı kayıt: teklif no ya da iş adı + işletme. */
  subject: { kind: 'quote' | 'job'; quoteNo: string | null; jobName: string | null };
  shop: { id: string; name: string };
}

export interface CustomerFileView {
  id: string;
  jobId: string;
  jobName: string;
  fileName: string;
  mimeType: string;
  size: number;
  createdAt: Date;
}

/** Müşterinin görebileceği prova ve iş dosyası koşulları (aliaslar: p, q, j, s). */
export function customerVisibility(scope: CustomerScope): { proof: string; job: string; params: unknown[] } {
  if (scope.kind === 'account') {
    const jobBranch = `j.deleted_at IS NULL AND ${shopOpenSql('s')}
      AND ((j.quote_id IS NOT NULL AND ${requestQuoteSql('$1', 'j.quote_id', 'j.shop_id')})
           OR (j.customer_id IS NOT NULL AND ${linkedRecordSql('$1', 'j.customer_id', 'j.shop_id')}))`;
    return {
      proof: `((p.quote_id IS NOT NULL AND ${visibleQuoteSql('$1', 'q', 's')}) OR (p.job_id IS NOT NULL AND ${jobBranch}))`,
      job: jobBranch,
      params: [scope.accountId],
    };
  }
  // Portal: jeton müşterinin dükkânını ve kaydını belirler (portal.service.resolve işletmenin açık olduğunu doğrular).
  const jobBranch = `j.deleted_at IS NULL AND j.customer_id = $1 AND j.shop_id = $2`;
  return {
    proof: `p.shop_id = $2 AND ((p.quote_id IS NOT NULL AND q.deleted_at IS NULL AND q.status::text <> 'draft' AND q.buyer_customer_id = $1)
            OR (p.job_id IS NOT NULL AND ${jobBranch}))`,
    job: jobBranch,
    params: [scope.customerId, scope.shopId],
  };
}

const PROOF_FROM = `FROM field_proofs p
  JOIN shops s ON s.id = p.shop_id
  LEFT JOIN quotes q ON q.id = p.quote_id AND q.shop_id = p.shop_id
  LEFT JOIN processing_jobs j ON j.id = p.job_id AND j.shop_id = p.shop_id`;

/** Yanıt bekleyen provanın işi iptal edilmiş: müşteriden onay istenmez (iş yeniden sıraya alınırsa prova geri gelir). */
const JOB_CANCELLED = `COALESCE(j.status::text = 'cancelled', false)`;
const ASKABLE = `NOT (p.status = 'pending' AND ${JOB_CANCELLED})`;

/**
 * Müşteri tarafı prova onayı ve müşteriye açılmış iş dosyaları. Ham SQL: dükkân bağlamı yoktur, her sorgu
 * görünürlük koşuluyla (customer-access.sql.ts) bağlanır. Yanıt (onay/düzeltme) tek UPDATE ile ve yalnız
 * 'pending' satıra yazılır: çift tıklama ya da eşzamanlı yanıt ikinci kez işlemez.
 */
@Injectable()
export class FieldCustomerService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly audit: AuditService,
    private readonly events: EventEmitter2,
  ) {}

  private view(r: Record<string, unknown>, latestPending: boolean): CustomerProofView {
    return {
      id: String(r.id),
      version: Number(r.version),
      label: `Prova ${r.version}`,
      title: (r.title as string) ?? null,
      note: (r.note as string) ?? null,
      status: r.status as string,
      fileName: utf8Name(String(r.file_name)),
      mimeType: String(r.mime_type),
      size: Number(r.size_bytes),
      createdAt: r.created_at as Date,
      respondedAt: (r.responded_at as Date) ?? null,
      responseNote: (r.response_note as string) ?? null,
      canRespond: r.status === 'pending' && latestPending,
      subject: r.quote_id
        ? { kind: 'quote', quoteNo: (r.quote_no as string) ?? null, jobName: null }
        : { kind: 'job', quoteNo: null, jobName: (r.job_name as string) ?? null },
      shop: { id: String(r.shop_id), name: String(r.shop_name) },
    };
  }

  private static COLS = `p.id, p.version, p.title, p.note, p.status, p.file_name, p.mime_type, p.size_bytes, p.created_at,
      p.responded_at, p.response_note, p.quote_id, p.job_id, p.shop_id, s.name AS shop_name, q.quote_no, ${JOB_CANCELLED} AS job_cancelled,
      ${JOB_NAME_COLS}`;

  async listProofs(scope: CustomerScope): Promise<CustomerProofView[]> {
    const v = customerVisibility(scope);
    const raw: Record<string, unknown>[] = await this.ds.query(
      `SELECT ${FieldCustomerService.COLS} ${PROOF_FROM}
        WHERE p.deleted_at IS NULL AND p.status <> 'withdrawn' AND ${ASKABLE} AND ${v.proof}
        ORDER BY p.created_at DESC LIMIT 100`,
      v.params,
    );
    const rows = await withJobNames(this.ds.manager, raw);
    // Yanıt beklenen sürüm yalnız güncel olandır (yeni sürüm eskisini geri çeker, yine de savunmacı).
    const newest = new Map<string, number>();
    for (const r of rows) {
      const k = String(r.quote_id ?? r.job_id);
      newest.set(k, Math.max(newest.get(k) ?? 0, Number(r.version)));
    }
    return rows.map((r) => this.view(r, Number(r.version) === newest.get(String(r.quote_id ?? r.job_id))));
  }

  /** Yanıt bekleyen prova sayısı (panel rozeti). */
  async pendingCount(scope: CustomerScope): Promise<number> {
    const v = customerVisibility(scope);
    const rows: { n: number }[] = await this.ds.query(
      `SELECT COUNT(*)::int AS n ${PROOF_FROM}
        WHERE p.deleted_at IS NULL AND p.status = 'pending' AND ${ASKABLE} AND ${v.proof}`,
      v.params,
    );
    return rows[0]?.n ?? 0;
  }

  async proofFile(scope: CustomerScope, id: string) {
    const v = customerVisibility(scope);
    const rows: { file_name: string; mime_type: string; data: Buffer }[] = await this.ds.query(
      `SELECT p.file_name, p.mime_type, p.data ${PROOF_FROM}
        WHERE p.id = $${v.params.length + 1} AND p.deleted_at IS NULL AND p.status <> 'withdrawn' AND ${v.proof}`,
      [...v.params, id],
    );
    if (!rows.length) throw new NotFoundException('Prova bulunamadı.');
    return { fileName: utf8Name(rows[0].file_name), mimeType: rows[0].mime_type, data: await openFile(rows[0].data) };
  }

  async respond(
    scope: CustomerScope,
    id: string,
    decision: ProofDecision,
    note: string | null | undefined,
    ip: string | null,
  ): Promise<CustomerProofView> {
    const text = note?.trim().slice(0, 1000) || null;
    if (decision === 'revision' && !text) throw new BadRequestException('Düzeltme isteği için neyin değişmesi gerektiğini yazın.');
    const v = customerVisibility(scope);
    const n = v.params.length;
    const rows: Record<string, unknown>[] = await this.ds.query(
      `SELECT ${FieldCustomerService.COLS} ${PROOF_FROM}
        WHERE p.id = $${n + 1} AND p.deleted_at IS NULL AND p.status <> 'withdrawn' AND ${v.proof}`,
      [...v.params, id],
    );
    if (!rows.length) throw new NotFoundException('Prova bulunamadı.');
    const [cur] = await withJobNames(this.ds.manager, rows);
    if (cur.status !== 'pending') throw new ConflictException('Bu prova zaten yanıtlandı ya da yeni bir sürümle değiştirildi.');
    if (cur.job_cancelled) throw new ConflictException('Bu iş iptal edildiği için provası yanıtlanamaz.');
    const upd: unknown[] = await this.ds.query(
      `UPDATE field_proofs SET status = $1, responded_at = now(), response_note = $2, response_ip = $3,
              responded_via = $4, responded_by = $5, updated_at = now()
        WHERE id = $6 AND status = 'pending' AND deleted_at IS NULL RETURNING id`,
      [decision, text, ip?.slice(0, 64) ?? null, scope.kind === 'account' ? 'panel' : 'portal', scope.name.slice(0, 160), id],
    );
    // pg: UPDATE ... RETURNING → [satırlar, sayı]
    const affected = Array.isArray(upd[0]) ? (upd[0] as unknown[]).length : (upd as unknown[]).length;
    if (!affected) throw new ConflictException('Bu prova zaten yanıtlandı ya da yeni bir sürümle değiştirildi.');

    const shopId = String(cur.shop_id);
    const where = cur.quote_id ? `${cur.quote_no} teklifi` : `"${cur.job_name}" işi`;
    const label = `Prova ${cur.version}`;
    await this.audit.record({
      action: decision === 'approved' ? 'proof.approve' : 'proof.revision',
      entity: 'field_proofs',
      entityId: id,
      shopId,
      summary: `${label} ${decision === 'approved' ? 'onaylandı' : 'için düzeltme istendi'} (${where})`,
      changes: { via: scope.kind === 'account' ? 'panel' : 'portal', note: text },
      actor: { name: scope.name, role: scope.kind === 'account' ? 'customer' : 'portal' },
    });
    this.events.emit('customer-portal.activity', {
      shopId,
      subject: decision === 'approved' ? 'Prova onaylandı' : 'Prova için düzeltme istendi',
      body: `${scope.name}, ${where} ${label} provasını ${decision === 'approved' ? 'onayladı' : 'beğenmedi'}.${text ? ` Not: ${text}` : ''}`,
      relatedId: id,
    });
    return this.view(
      { ...cur, status: decision, responded_at: new Date(), response_note: text },
      false,
    );
  }

  // ── Müşteriye açılmış iş dosyaları ─────────────────────────────────

  private static FILE_FROM = `FROM field_attachments a
    JOIN processing_jobs j ON j.id = a.job_id AND j.shop_id = a.shop_id
    JOIN shops s ON s.id = a.shop_id`;

  async listFiles(scope: CustomerScope): Promise<CustomerFileView[]> {
    const v = customerVisibility(scope);
    const rows: Record<string, unknown>[] = await this.ds.query(
      `SELECT a.id, a.job_id, a.file_name, a.mime_type, a.size_bytes, a.created_at, ${JOB_NAME_COLS}
         ${FieldCustomerService.FILE_FROM}
        WHERE a.deleted_at IS NULL AND a.customer_visible AND ${v.job}
        ORDER BY a.created_at DESC LIMIT 200`,
      v.params,
    );
    return (await withJobNames(this.ds.manager, rows)).map((r) => ({
      id: String(r.id),
      jobId: String(r.job_id),
      jobName: String(r.job_name),
      fileName: utf8Name(String(r.file_name)),
      mimeType: String(r.mime_type),
      size: Number(r.size_bytes),
      createdAt: r.created_at as Date,
    }));
  }

  async file(scope: CustomerScope, id: string) {
    const v = customerVisibility(scope);
    const rows: { file_name: string; mime_type: string; data: Buffer }[] = await this.ds.query(
      `SELECT a.file_name, a.mime_type, a.data ${FieldCustomerService.FILE_FROM}
        WHERE a.id = $${v.params.length + 1} AND a.deleted_at IS NULL AND a.customer_visible AND ${v.job}`,
      [...v.params, id],
    );
    if (!rows.length) throw new NotFoundException('Dosya bulunamadı.');
    return { fileName: utf8Name(rows[0].file_name), mimeType: rows[0].mime_type, data: await openFile(rows[0].data) };
  }
}
