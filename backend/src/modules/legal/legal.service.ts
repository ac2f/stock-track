import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { unpackRows } from '../audit/audit-archive';
import { AuditRequest, clientIp } from '../audit/audit-request';
import { AuditService } from '../audit/audit.service';
import { isReplicaRole } from '../sync/sync-role';
import { LegalAcceptance } from './entities/legal-acceptance.entity';
import {
  LEGAL_KIND_LABELS,
  LEGAL_KINDS,
  LegalDocument,
  LegalKind,
  legalAppliesTo,
} from './entities/legal-document.entity';
import { LEGAL_TEMPLATES } from './legal-templates';

/** Kullanıcının kendi verisinde en çok bu kadar son işlem. */
const ACTIVITY_LIMIT = 2000;

export interface LegalDocView {
  id: string;
  kind: LegalKind;
  kindLabel: string;
  version: number;
  title: string;
  body: string;
  required: boolean;
  publishedAt: Date | null;
}

export interface CreateLegalInput {
  kind: LegalKind;
  title: string;
  body: string;
  required?: boolean;
}

/** Şablon notu ya da [BÜYÜK HARFLİ] boş alan kalmış mı (örnek metin olduğu gibi yayımlanmasın). */
export function hasUnfilledTemplate(body: string): boolean {
  return body.includes('hukuki danışmanlık değildir') || /\[[A-ZÇĞİÖŞÜ0-9 ,/.-]{3,}\]/.test(body);
}

const view = (d: LegalDocument): LegalDocView => ({
  id: d.id,
  kind: d.kind,
  kindLabel: LEGAL_KIND_LABELS[d.kind],
  version: d.version,
  title: d.title,
  body: d.body,
  required: d.required,
  publishedAt: d.publishedAt,
});

/** Yasal metinler: sürümleme, yayın, kabul kaydı, isteğe bağlı rızalar. */
@Injectable()
export class LegalService implements OnModuleInit {
  private readonly logger = new Logger(LegalService.name);

  constructor(
    @InjectRepository(LegalDocument) private readonly docs: Repository<LegalDocument>,
    @InjectRepository(LegalAcceptance) private readonly accepts: Repository<LegalAcceptance>,
    @InjectDataSource() private readonly ds: DataSource,
    private readonly audit: AuditService,
  ) {}

  /**
   * Hiç metni olmayan her tür için örnek şablon TASLAK olarak eklenir (yayımlanana dek kimseden onay istenmez).
   * Var olan türlere dokunulmaz; güncel şablon, Platform › Yasal metinler'den taslağa yüklenir.
   *
   * Yerel sunucu metinleri merkezden alır: burada eklenen şablon, merkezdeki aynı tür ve sürümle çakışır ve ilk
   * yüklemeyi durdururdu. Önceki sürümün burada eklediği şablonlar da silinir (yerel günlükte yalnız yerelde eklenenler
   * vardır, merkezden gelenlere dokunulmaz).
   */
  async onModuleInit(): Promise<void> {
    try {
      if (isReplicaRole()) {
        await this.ds.query(
          `DELETE FROM legal_documents d USING sync_changes c
            WHERE c.table_name = 'legal_documents' AND c.op = 'I' AND c.row_id = d.id`,
        );
        return;
      }
      let added = 0;
      for (const t of LEGAL_TEMPLATES) {
        if ((await this.docs.count({ where: { kind: t.kind } })) > 0) continue;
        await this.docs.save(this.docs.create({ ...t, version: 1, status: 'draft' }));
        added++;
      }
      if (added) this.logger.log(`${added} örnek yasal metin şablonu taslak olarak eklendi (Platform › Yasal metinler).`);
    } catch (err) {
      this.logger.warn(`Yasal metin şablonları eklenemedi: ${(err as Error).message}`);
    }
  }

  // ── Okuma ──

  /** Her türün yayımlanmış en son sürümü; hesap türü verilirse yalnız o hesaba gösterilenler. */
  async currentDocs(account?: 'business' | 'customer'): Promise<LegalDocument[]> {
    const published = await this.docs.find({ where: { status: 'published' }, order: { version: 'DESC' } });
    const seen = new Set<string>();
    const latest = published.filter((d) => (seen.has(d.kind) ? false : (seen.add(d.kind), true)));
    return account ? latest.filter((d) => legalAppliesTo(d.kind, account)) : latest;
  }

  async publicCurrent(account?: 'business' | 'customer'): Promise<LegalDocView[]> {
    return (await this.currentDocs(account)).map(view);
  }

  /** Kullanıcının (hesap türüne göre) bekleyen zorunlu onayları ve isteğe bağlı rıza durumu. */
  async statusFor(userId: string, account: 'business' | 'customer' = 'business') {
    const current = await this.currentDocs(account);
    const mine = await this.accepts.find({ where: { userId } });
    const active = mine.filter((a) => !a.revokedAt);
    const accepted = new Set(active.map((a) => a.documentId));
    return {
      pending: current.filter((d) => d.required && !accepted.has(d.id)).map(view),
      optional: current
        .filter((d) => !d.required)
        .map((d) => ({ ...view(d), granted: accepted.has(d.id) })),
    };
  }

  // ── Kabul ──

  /** Verilen güncel metinleri kabul kaydına yazar (zaten kabul edilmiş olanı tekrarlamaz). */
  async accept(userId: string, documentIds: string[], source: 'register' | 'gate' | 'settings', ip?: string | null) {
    const ids = [...new Set(documentIds)];
    if (!ids.length) return { accepted: 0 };
    const current = new Map((await this.currentDocs()).map((d) => [d.id, d]));
    for (const id of ids) {
      if (!current.has(id)) throw new BadRequestException('Bu metnin yeni sürümü yayımlandı; lütfen güncel sürümü okuyup kabul edin.');
    }
    const req = AuditRequest.current()?.req;
    const ua = (req?.headers?.['user-agent'] as string | undefined)?.slice(0, 300) ?? null;
    const added = await this.ds.transaction(async (m) => {
      // Aynı kişinin kabulleri sıraya girer: çift basışta ikinci istek birincinin kaydını görür.
      await m.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`legal_accept:${userId}`]);
      const repo = m.getRepository(LegalAcceptance);
      const active = await repo.find({ where: { userId, documentId: In(ids) } });
      const done = new Set(active.filter((a) => !a.revokedAt).map((a) => a.documentId));
      const fresh = ids.filter((id) => !done.has(id));
      for (const id of fresh) {
        const d = current.get(id)!;
        await repo.save(
          repo.create({ userId, documentId: id, kind: d.kind, version: d.version, source, ip: ip ?? clientIp(), userAgent: ua }),
        );
      }
      return fresh;
    });
    for (const id of added) {
      const d = current.get(id)!;
      await this.audit.record({
        action: 'accept',
        entity: 'legal_documents',
        entityId: id,
        shopId: null,
        summary: `${LEGAL_KIND_LABELS[d.kind]} v${d.version} kabul edildi`,
        actor: { userId },
        explicit: false,
      });
    }
    return { accepted: added.length };
  }

  /** İsteğe bağlı rıza ver / geri al. Zorunlu metinler bu yoldan geri alınamaz. */
  async setConsent(userId: string, kind: LegalKind, granted: boolean, account: 'business' | 'customer' = 'business') {
    const doc = (await this.currentDocs(account)).find((d) => d.kind === kind);
    if (!doc) throw new NotFoundException('Bu tür için yayımlanmış metin yok.');
    if (doc.required) throw new BadRequestException('Zorunlu metinler geri alınamaz.');
    if (granted) {
      await this.accept(userId, [doc.id], 'settings');
    } else {
      await this.accepts
        .createQueryBuilder()
        .update()
        .set({ revokedAt: () => 'now()' })
        .where('user_id = :userId AND kind = :kind AND revoked_at IS NULL', { userId, kind })
        .execute();
      await this.audit.record({
        action: 'consent.revoke',
        entity: 'legal_documents',
        entityId: doc.id,
        shopId: null,
        summary: `${LEGAL_KIND_LABELS[kind]} geri alındı`,
        actor: { userId },
      });
    }
    return this.statusFor(userId, account);
  }

  // ── Kayıt akışı ──

  /** Kayıtta, o hesap türüne gösterilen zorunlu her güncel metin işaretlenmiş olmalı. */
  async assertRegistrationAccepted(documentIds: string[] | undefined, account: 'business' | 'customer' = 'business'): Promise<void> {
    const ids = new Set(documentIds ?? []);
    const missing = (await this.currentDocs(account)).filter((d) => d.required && !ids.has(d.id));
    if (missing.length) {
      throw new BadRequestException(`Devam etmek için şunları kabul etmelisiniz: ${missing.map((d) => d.title).join(', ')}.`);
    }
  }

  // ── Sistem sahibi yönetimi ──

  async adminList() {
    const docs = await this.docs.find({ order: { kind: 'ASC', version: 'DESC' } });
    const counts: { document_id: string; n: string; revoked: string }[] = await this.ds.query(
      `SELECT document_id, count(*) AS n, count(revoked_at) AS revoked FROM legal_acceptances GROUP BY document_id`,
    );
    const byDoc = new Map(counts.map((c) => [c.document_id, c]));
    return docs.map((d) => ({
      ...d,
      kindLabel: LEGAL_KIND_LABELS[d.kind],
      acceptances: Number(byDoc.get(d.id)?.n ?? 0),
      revoked: Number(byDoc.get(d.id)?.revoked ?? 0),
    }));
  }

  /** Yeni taslak: o türün bir sonraki sürüm numarasıyla. */
  async createDraft(input: CreateLegalInput, actorId: string) {
    if (!LEGAL_KINDS.includes(input.kind)) throw new BadRequestException('Geçersiz metin türü.');
    const last = await this.docs.createQueryBuilder('d').select('max(d.version)', 'v').where('d.kind = :k', { k: input.kind }).getRawOne<{ v: number | null }>();
    const draftExists = await this.docs.count({ where: { kind: input.kind, status: 'draft' } });
    if (draftExists) throw new ConflictException('Bu türün zaten bir taslağı var; onu düzenleyin ya da yayımlayın.');
    return this.docs.save(
      this.docs.create({
        kind: input.kind,
        version: (last?.v ?? 0) + 1,
        title: input.title,
        body: input.body,
        required: input.required ?? !['cookie', 'marketing', 'consent'].includes(input.kind),
        status: 'draft',
        createdById: actorId,
      }),
    );
  }

  /** Örnek şablonlar (sistem sahibi bunları taslağa yükleyebilir). */
  templates() {
    return LEGAL_TEMPLATES.map((t) => ({ kind: t.kind, kindLabel: LEGAL_KIND_LABELS[t.kind], title: t.title }));
  }

  /** Güncel örnek şablonu taslağa yükler: taslak varsa üzerine yazar, yoksa yeni sürüm taslağı açar. */
  async draftFromTemplate(kind: LegalKind, actorId: string) {
    const t = LEGAL_TEMPLATES.find((x) => x.kind === kind);
    if (!t) throw new NotFoundException('Bu tür için örnek şablon yok.');
    const draft = await this.docs.findOne({ where: { kind, status: 'draft' } });
    if (draft) return this.updateDraft(draft.id, { title: t.title, body: t.body, required: t.required });
    return this.createDraft({ kind, title: t.title, body: t.body, required: t.required }, actorId);
  }

  async updateDraft(id: string, patch: { title?: string; body?: string; required?: boolean }) {
    const d = await this.getDoc(id);
    const published = () => new ConflictException('Yayımlanmış metin değiştirilemez; yeni sürüm (taslak) açın.');
    if (d.status !== 'draft') throw published();
    const next: { title?: string; body?: string; required?: boolean } = {};
    if (patch.title !== undefined) next.title = patch.title;
    if (patch.body !== undefined) next.body = patch.body;
    if (patch.required !== undefined) next.required = patch.required;
    if (!Object.keys(next).length) return d;
    // Koşul yazarken de aranır: metin o sırada yayımlandıysa insanların kabul ettiği yazı değişmesin.
    const res = await this.docs.update({ id, status: 'draft' }, next);
    if (!res.affected) throw published();
    return this.getDoc(id);
  }

  async deleteDraft(id: string) {
    const d = await this.getDoc(id);
    if (d.status !== 'draft') throw new ConflictException('Yalnız taslak silinebilir.');
    const res = await this.docs.delete({ id, status: 'draft' });
    if (!res.affected) throw new ConflictException('Yalnız taslak silinebilir.');
  }

  /** Taslağı yayımlar; aynı türün önceki sürümü emekli olur (kabul kayıtları kalır). */
  async publish(id: string) {
    const d = await this.ds.transaction(async (m) => {
      // Satır kilitliyken denetlenir: o sırada kaydedilen ya da silinen taslak denetimi atlatmasın.
      const d = await m.findOne(LegalDocument, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!d) throw new NotFoundException('Metin bulunamadı.');
      if (d.status !== 'draft') throw new ConflictException('Yalnız taslak yayımlanabilir.');
      if (hasUnfilledTemplate(d.body)) {
        throw new BadRequestException(
          'Metinde örnek şablon notu ya da doldurulmamış [KÖŞELİ PARANTEZLİ] alanlar var; yayımlamadan önce düzenleyin.',
        );
      }
      await m.update(LegalDocument, { kind: d.kind, status: 'published' }, { status: 'retired' });
      await m.update(LegalDocument, { id }, { status: 'published', publishedAt: new Date() });
      return d;
    });
    await this.audit.record({
      action: 'publish',
      entity: 'legal_documents',
      entityId: id,
      shopId: null,
      summary: `${LEGAL_KIND_LABELS[d.kind]} v${d.version} yayımlandı`,
    });
    return this.getDoc(id);
  }

  private async getDoc(id: string): Promise<LegalDocument> {
    const d = await this.docs.findOne({ where: { id } });
    if (!d) throw new NotFoundException('Metin bulunamadı.');
    return d;
  }

  // ── KVKK: kullanıcının kendi verisi ──

  /** Kullanıcının kendi hesabına ait verinin dışa aktarımı (parola özeti ve jetonlar yok). */
  async exportUserData(userId: string) {
    const [user]: Record<string, unknown>[] = await this.ds.query(
      `SELECT id, full_name, email, phone, role, is_active, created_at FROM users WHERE id = $1`,
      [userId],
    );
    const memberships = await this.ds.query(
      `SELECT m.shop_id, s.name AS shop_name, m.is_admin, m.permissions, m.created_at
         FROM shop_members m JOIN shops s ON s.id = m.shop_id WHERE m.user_id = $1`,
      [userId],
    );
    const acceptances = await this.accepts.find({ where: { userId }, order: { acceptedAt: 'ASC' } });
    const activity: Record<string, unknown>[] = await this.ds.query(
      `SELECT created_at, shop_id, action, entity, entity_id, summary, ip
         FROM audit_logs WHERE user_id = $1 ORDER BY created_at DESC LIMIT ${ACTIVITY_LIMIT}`,
      [userId],
    );
    // Bir yıldan eski işlemler arşivdedir; sınır (2.000) ikisi için birdir.
    const chunks: { id: string }[] = activity.length < ACTIVITY_LIMIT
      ? await this.ds.query(`SELECT id FROM audit_archives WHERE user_ids @> ARRAY[$1::uuid] ORDER BY day DESC, id`, [userId])
      : [];
    for (const { id } of chunks) {
      if (activity.length >= ACTIVITY_LIMIT) break;
      const [c]: { data: Buffer }[] = await this.ds.query(`SELECT data FROM audit_archives WHERE id = $1`, [id]);
      if (!c) continue;
      const mine = (await unpackRows(c.data)).filter((r) => r.user_id === userId).reverse();
      for (const { created_at, shop_id, action, entity, entity_id, summary, ip } of mine.slice(0, ACTIVITY_LIMIT - activity.length)) {
        activity.push({ created_at, shop_id, action, entity, entity_id, summary, ip });
      }
    }
    await this.audit.record({ action: 'export', entity: 'users', entityId: userId, shopId: null, summary: 'Kullanıcı kendi verisini dışa aktardı' });
    return { exportedAt: new Date().toISOString(), kind: 'user-data-export', user, memberships, acceptances, activity };
  }
}
