import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In } from 'typeorm';
import { checkAttachment } from '../../../common/files/upload-check.util';
import { ShopContext } from '../../../common/shop/shop-context';
import { AuditService } from '../../audit/audit.service';
import { ProcessingStatus } from '../../../common/enums/processing-status.enum';
import { ProcessingJob } from '../../processing/entities/processing-job.entity';
import { Quote } from '../../quotes/entities/quote.entity';
import type { ShopAccessInfo } from '../../shops/shop-access.service';
import { FieldAttachment } from '../entities/field-attachment.entity';
import { FieldProof } from '../entities/field-proof.entity';
import { PARENT_MODULE, ParentKind, requireAccess } from '../field-access';
import { MAX_ATTACHMENTS_PER_PARENT, MAX_PROOFS_PER_PARENT } from '../field.util';
import { keepFile, openFile } from '../../../common/files/file-store';

/** Bir teklif/işe eklenebilecek toplam dosya boyutu (ek + prova ayrı ayrı). */
export const MAX_PARENT_BYTES = 40 * 1024 * 1024;

type UploadedFile = { buffer?: Buffer; originalname?: string; size?: number };

const kindOf = (r: { quoteId?: string | null }): ParentKind => (r.quoteId ? 'quotes' : 'jobs');

export function attachmentView(a: FieldAttachment) {
  return {
    id: a.id,
    quoteId: a.quoteId ?? null,
    jobId: a.jobId ?? null,
    fileName: a.fileName,
    mimeType: a.mimeType,
    size: a.sizeBytes,
    customerVisible: a.customerVisible,
    createdAt: a.createdAt,
  };
}

/** Müşteriye de görünen alanlar (iç not yoktur; durum + sürüm + onay kaydı). */
export function proofView(p: FieldProof) {
  return {
    id: p.id,
    quoteId: p.quoteId ?? null,
    jobId: p.jobId ?? null,
    version: p.version,
    label: `Prova ${p.version}`,
    title: p.title ?? null,
    note: p.note ?? null,
    status: p.status,
    fileName: p.fileName,
    mimeType: p.mimeType,
    size: p.sizeBytes,
    createdAt: p.createdAt,
    respondedAt: p.respondedAt ?? null,
    responseNote: p.responseNote ?? null,
    respondedVia: p.respondedVia ?? null,
    respondedBy: p.respondedBy ?? null,
  };
}

/**
 * Teklif/işe ek dosya ve onaya sunulan prova (işletme tarafı). Alan izni bağlı kaydın türüne göre aranır:
 * teklif → "Teklifler", iş → "İş kuyruğu". Müşteri tarafı okuma/yanıt FieldProofsService'tedir.
 */
@Injectable()
export class FieldFilesService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly audit: AuditService,
  ) {}

  /** Bağlı kayıt bu dükkânda var mı (dükkân süzgeci kendiliğinden uygulanır)? */
  private async assertParent(kind: ParentKind, id: string): Promise<void> {
    const repo = kind === 'quotes' ? this.ds.getRepository(Quote) : this.ds.getRepository(ProcessingJob);
    const n = await repo.createQueryBuilder('p').where('p.id = :id', { id }).getCount();
    if (!n) throw new NotFoundException(kind === 'quotes' ? 'Teklif bulunamadı.' : 'İş bulunamadı.');
  }

  /** İptal edilen işin provası müşteriye gösterilmez; onaya sunulmuş gibi kaydedilmesin. */
  private async assertNotCancelled(jobId: string): Promise<void> {
    const n = await this.ds
      .getRepository(ProcessingJob)
      .createQueryBuilder('p')
      .where('p.id = :id AND p.status = :st', { id: jobId, st: ProcessingStatus.CANCELLED })
      .getCount();
    if (n) throw new ConflictException('İptal edilen işe prova eklenemez. Önce işi yeniden sıraya alın.');
  }

  private link(kind: ParentKind, id: string) {
    return kind === 'quotes' ? { quoteId: id, jobId: null } : { quoteId: null, jobId: id };
  }

  private whereParent(kind: ParentKind, id: string) {
    return kind === 'quotes' ? { quoteId: id } : { jobId: id };
  }

  // ── Ekler ──────────────────────────────────────────────────────────

  async listAttachments(shop: ShopAccessInfo, kind: ParentKind, parentId: string) {
    requireAccess(shop, PARENT_MODULE[kind], 'read');
    await this.assertParent(kind, parentId);
    const rows = await this.ds.getRepository(FieldAttachment).find({
      where: this.whereParent(kind, parentId),
      order: { createdAt: 'DESC' },
    });
    return rows.map(attachmentView);
  }

  async addAttachment(
    shop: ShopAccessInfo,
    userId: string,
    kind: ParentKind,
    parentId: string,
    file: UploadedFile,
    customerVisible: boolean,
  ) {
    requireAccess(shop, PARENT_MODULE[kind], 'write');
    await this.assertParent(kind, parentId);
    const chk = checkAttachment(file);
    if (!chk.ok) throw new BadRequestException(chk.reason);
    // Müşteriye görünürlük yalnız işlerde anlamlıdır; teklif eki her zaman iç kullanımdır.
    if (customerVisible && kind !== 'jobs') {
      throw new BadRequestException('Müşteriye görünürlük yalnız iş ekleri için işaretlenebilir.');
    }
    const repo = this.ds.getRepository(FieldAttachment);
    const where = this.whereParent(kind, parentId);
    const count = await repo.count({ where });
    if (count >= MAX_ATTACHMENTS_PER_PARENT) {
      throw new ConflictException(`Bir kayda en çok ${MAX_ATTACHMENTS_PER_PARENT} dosya eklenebilir.`);
    }
    const total = await this.sumBytes('field_attachments', kind, parentId);
    if (total + chk.size > MAX_PARENT_BYTES) {
      throw new ConflictException(`Bir kaydın eklerinin toplamı ${MAX_PARENT_BYTES / 1024 / 1024} MB'ı aşamaz.`);
    }
    const saved = await repo.save(
      repo.create({
        ...this.link(kind, parentId),
        fileName: chk.fileName,
        mimeType: chk.mime,
        sizeBytes: chk.size,
        customerVisible,
        createdById: userId,
        data: await keepFile(file.buffer!),
      }),
    );
    await this.audit.record({
      action: 'create',
      entity: 'field_attachments',
      entityId: saved.id,
      summary: `${kind === 'quotes' ? 'Teklife' : 'İşe'} dosya eklendi: ${chk.fileName}`,
      changes: { parent: kind, parentId, size: chk.size, customerVisible },
    });
    return attachmentView(saved);
  }

  private async sumBytes(table: 'field_attachments' | 'field_proofs', kind: ParentKind, parentId: string): Promise<number> {
    const col = kind === 'quotes' ? 'quote_id' : 'job_id';
    const rows: { s: string }[] = await this.ds.query(
      `SELECT COALESCE(SUM(size_bytes), 0)::text AS s FROM ${table}
        WHERE ${col} = $1 AND shop_id = $2 AND deleted_at IS NULL`,
      [parentId, ShopContext.requireShopId()],
    );
    return Number(rows[0]?.s ?? 0);
  }

  private async attachmentRow(id: string, withData = false): Promise<FieldAttachment> {
    const qb = this.ds.getRepository(FieldAttachment).createQueryBuilder('a').where('a.id = :id', { id });
    if (withData) qb.addSelect('a.data');
    const a = await qb.getOne();
    if (!a) throw new NotFoundException('Dosya bulunamadı.');
    return a;
  }

  async attachmentFile(shop: ShopAccessInfo, id: string) {
    const a = await this.attachmentRow(id, true);
    requireAccess(shop, PARENT_MODULE[kindOf(a)], 'read');
    return { fileName: a.fileName, mimeType: a.mimeType, data: await openFile(a.data) };
  }

  async setVisibility(shop: ShopAccessInfo, id: string, customerVisible: boolean) {
    const a = await this.attachmentRow(id);
    requireAccess(shop, PARENT_MODULE[kindOf(a)], 'write');
    if (kindOf(a) !== 'jobs') {
      throw new BadRequestException('Müşteriye görünürlük yalnız iş ekleri için işaretlenebilir.');
    }
    a.customerVisible = customerVisible;
    await this.ds.getRepository(FieldAttachment).update({ id }, { customerVisible });
    await this.audit.record({
      action: 'update',
      entity: 'field_attachments',
      entityId: id,
      summary: `Ek müşteriye ${customerVisible ? 'açıldı' : 'kapatıldı'}: ${a.fileName}`,
      changes: { customerVisible },
    });
    return attachmentView(a);
  }

  async removeAttachment(shop: ShopAccessInfo, id: string): Promise<void> {
    const a = await this.attachmentRow(id);
    requireAccess(shop, PARENT_MODULE[kindOf(a)], 'write');
    await this.ds.getRepository(FieldAttachment).softDelete({ id });
    await this.audit.record({
      action: 'delete',
      entity: 'field_attachments',
      entityId: id,
      summary: `Dosya silindi: ${a.fileName}`,
    });
  }

  // ── Prova (müşteri onayına sunulan tasarım) ────────────────────────

  async listProofs(shop: ShopAccessInfo, kind: ParentKind, parentId: string) {
    requireAccess(shop, PARENT_MODULE[kind], 'read');
    await this.assertParent(kind, parentId);
    const rows = await this.ds.getRepository(FieldProof).find({
      where: this.whereParent(kind, parentId),
      order: { version: 'DESC' },
    });
    return rows.map(proofView);
  }

  /**
   * Yeni prova sürümü. Önceki bekleyen sürüm "geri çekildi" olur (müşteri yalnız güncel olanı yanıtlar).
   * Sürüm numarası bağlı kayıt başına, danışma kilidiyle (eşzamanlı yüklemede çakışmasın) artar.
   */
  async addProof(
    shop: ShopAccessInfo,
    userId: string,
    kind: ParentKind,
    parentId: string,
    file: UploadedFile,
    meta: { title?: string; note?: string },
  ) {
    requireAccess(shop, PARENT_MODULE[kind], 'write');
    await this.assertParent(kind, parentId);
    const chk = checkAttachment(file);
    if (!chk.ok) throw new BadRequestException(chk.reason);
    if (kind === 'jobs') await this.assertNotCancelled(parentId);
    const title = meta.title?.trim().slice(0, 120) || null;
    const note = meta.note?.trim().slice(0, 500) || null;
    const total = await this.sumBytes('field_proofs', kind, parentId);
    if (total + chk.size > MAX_PARENT_BYTES) {
      throw new ConflictException(`Bir kaydın provalarının toplamı ${MAX_PARENT_BYTES / 1024 / 1024} MB'ı aşamaz.`);
    }
    const data = await keepFile(file.buffer!);
    const saved = await this.ds.transaction(async (m) => {
      await m.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`proof:${parentId}`]);
      const repo = m.getRepository(FieldProof);
      const existing = await repo.find({ where: this.whereParent(kind, parentId), select: { id: true, version: true, status: true } });
      if (existing.length >= MAX_PROOFS_PER_PARENT) {
        throw new ConflictException(`Bir kayda en çok ${MAX_PROOFS_PER_PARENT} prova sürümü eklenebilir.`);
      }
      const version = existing.reduce((mx, p) => Math.max(mx, p.version), 0) + 1;
      const pendingIds = existing.filter((p) => p.status === 'pending').map((p) => p.id);
      if (pendingIds.length) await repo.update({ id: In(pendingIds), status: 'pending' }, { status: 'withdrawn' });
      return repo.save(
        repo.create({
          ...this.link(kind, parentId),
          version,
          title,
          note,
          status: 'pending',
          fileName: chk.fileName,
          mimeType: chk.mime,
          sizeBytes: chk.size,
          createdById: userId,
          data,
        }),
      );
    });
    await this.audit.record({
      action: 'create',
      entity: 'field_proofs',
      entityId: saved.id,
      summary: `Prova ${saved.version} onaya sunuldu (${kind === 'quotes' ? 'teklif' : 'iş'})`,
      changes: { parent: kind, parentId, version: saved.version, size: chk.size },
    });
    return proofView(saved);
  }

  private async proofRow(id: string, withData = false): Promise<FieldProof> {
    const qb = this.ds.getRepository(FieldProof).createQueryBuilder('p').where('p.id = :id', { id });
    if (withData) qb.addSelect('p.data');
    const p = await qb.getOne();
    if (!p) throw new NotFoundException('Prova bulunamadı.');
    return p;
  }

  async proofFile(shop: ShopAccessInfo, id: string) {
    const p = await this.proofRow(id, true);
    requireAccess(shop, PARENT_MODULE[kindOf(p)], 'read');
    return { fileName: p.fileName, mimeType: p.mimeType, data: await openFile(p.data) };
  }

  /** Bekleyen provayı geri çek (yanlış dosya yüklendi). Yanıtlanmış prova değiştirilmez. */
  async withdrawProof(shop: ShopAccessInfo, id: string) {
    const p = await this.proofRow(id);
    requireAccess(shop, PARENT_MODULE[kindOf(p)], 'write');
    if (p.status !== 'pending') throw new ConflictException('Yalnız yanıt bekleyen prova geri çekilebilir.');
    // Koşul güncellemede de aranır: müşteri tam bu anda onayladıysa yanıtı ezilmez.
    const done = await this.ds.getRepository(FieldProof).update({ id, status: 'pending' }, { status: 'withdrawn' });
    if (!done.affected) throw new ConflictException('Yalnız yanıt bekleyen prova geri çekilebilir.');
    p.status = 'withdrawn';
    await this.audit.record({
      action: 'update',
      entity: 'field_proofs',
      entityId: id,
      summary: `Prova ${p.version} geri çekildi`,
    });
    return proofView(p);
  }
}
