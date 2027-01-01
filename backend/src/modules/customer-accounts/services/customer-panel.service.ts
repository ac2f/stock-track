import { exactUnitPrice } from '../../../common/utils/unit-price';
import { pricedMeasureOrNull } from '../../quotes/quote-measure';
import { loadPendingJobs, publicPending } from '../../customers/services/pending-jobs';
import { loadStatementDetails } from '../../customers/services/statement-details';
import { validityPassed } from '../../../common/utils/tr-day.util';
import { JOB_NAME_COLS, LineNameRow, loadLineNames, withJobNames } from '../../materials/line-name.loader';
import { buildStatementDays, openingOf, maskDetails, maskEntryText, StatementEntryDetail } from '../../customers/services/statement-view';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectDataSource } from '@nestjs/typeorm';
import { createHash } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import { buildPaginatedResult, PaginatedResult } from '../../../common/dto/paginated-result';
import { QuoteStatus } from '../../../common/enums/quote-status.enum';
import { balancesOf, currencyOf } from '../../../common/money/currency';
import { CurrencyService } from '../../currency/currency.service';
import { ShopContext } from '../../../common/shop/shop-context';
import { foldedWords, foldTr, sqlFold } from '../../../common/utils/search.util';
import { CustomerAccountService as LedgerService } from '../../customers/services/customer-account.service';
import { forOwnerEyes, OwnerMaterialsService } from '../../stock/owner-materials.service';
import { FieldCustomerService } from '../../field/services/field-customer.service';
import { JOB_QTY_COLS, jobQuantityUnit, quoteLineMeasure, saleQuantityUnit } from '../../quotes/quote-measure';
import { maskQuoteItem, withoutPrices } from '../../../common/utils/doc-detail';
import { SettingsService } from '../../settings/settings.service';
import { assertSeenRevision, quoteRevision } from '../../quotes/quote-revision';
import { quoteLink } from '../../quotes/services/quote-share.service';
import { QuotesService } from '../../quotes/services/quotes.service';
import { utf8Name, ATTACHMENTS_PER_REQUEST, checkAttachment } from '../../../common/files/upload-check.util';
import { CreateQuoteRequestDto, RequestLinkDto } from '../dto/customer-account.dto';
import { CustomerAccountLink } from '../entities/customer-account-link.entity';
import { CustomerAccount } from '../entities/customer-account.entity';
import { CustomerQuoteAction, CustomerQuoteActionKind } from '../entities/customer-quote-action.entity';
import { QuoteRequestAttachment } from '../entities/quote-request-attachment.entity';
import { OPEN_REQUEST_STATUSES, QuoteRequest } from '../entities/quote-request.entity';
import {
  linkedRecordSql,
  requestQuoteSql,
  shopOpenSql,
  visibleQuoteSql,
} from './customer-access.sql';
import { keepFile, openFile } from '../../../common/files/file-store';

/** Bir müşterinin bir işletmede aynı anda açık tutabileceği talep sayısı (kötüye kullanım sınırı). */
export const MAX_OPEN_REQUESTS_PER_SHOP = 5;
/** Toplam açık talep sınırı. */
export const MAX_OPEN_REQUESTS_TOTAL = 30;

/** Bildirim olayı: işletmenin Telegram grubuna (satış konusu) gider. */
export interface CustomerPortalActivityEvent {
  shopId: string;
  event?: string;
  link?: string;
  subject: string;
  body: string;
  relatedId?: string;
}

export interface PanelShop {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  province: string | null;
  district: string | null;
}

export const hashInviteCode = (code: string): string =>
  createHash('sha256').update(code.trim().toUpperCase()).digest('hex');

const num = (v: unknown): number | null => (v == null ? null : Number(v));

/** Ham teklif/satış kalemi satırı → ad üretimi girdisi. */
const lineRow = (i: Record<string, unknown>, shopId: string): LineNameRow => ({
  shopId,
  plateId: i.plate_id as string | null,
  templateId: i.template_id as string | null,
  nameAuto: i.name_auto as boolean | null,
  itemName: i.item_name as string | null,
  widthMm: i.width_mm as string | null,
  heightMm: i.height_mm as string | null,
  billingUnit: i.billing_unit as string | null,
});

/** Ham UPDATE/DELETE … RETURNING sonucu ([satırlar, sayı]) → etkilenen satır sayısı. */
export function affectedRows(res: unknown): number {
  if (Array.isArray(res) && res.length === 2 && Array.isArray(res[0]) && typeof res[1] === 'number') return res[1];
  return Array.isArray(res) ? res.length : 0;
}

/**
 * Müşteri panelinin bütün okuma/yazmaları. Her yöntem ETKİN bir müşteri hesabı alır (controller
 * `requireActive` ile çözer) ve yalnız o hesaba ait/açık veriyi döndürür. İşletme verisi yalnız
 * müşteriye açık alanlarla gider: maliyet, alış, tedarikçi, iç not, kâr, personel bilgisi hiçbir
 * yanıtta yoktur (alan listesi burada açıkça yazılır, varlık nesnesi olduğu gibi dönmez).
 */
@Injectable()
export class CustomerPanelService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly quotes: QuotesService,
    private readonly ledger: LedgerService,
    private readonly events: EventEmitter2,
    private readonly field: FieldCustomerService,
    private readonly ownerMaterials: OwnerMaterialsService,
    private readonly settings: SettingsService,
    private readonly currency: CurrencyService,
  ) {}

  /** İşletmenin belge ayrıntısı ayarı (hesap işletme bağlamı dışında çalışır). */
  private displayOf(shopId: string) {
    return ShopContext.forShop(shopId, () => this.settings.getDisplay());
  }

  // ── İşletme rehberi (müşteri görünümü) ─────────────────────────────

  /**
   * Talep gönderilebilecek işletmeler: rehberde görünen, müşteri talebi özelliği açık işletmeler.
   * Müşterinin ilçesi/ili önce gelir. Yalnız işletmenin rehber profilinde yayımladığı bilgiler.
   */
  async directory(
    acc: CustomerAccount,
    q: { search?: string; province?: string; district?: string; labelId?: string; page: number; limit: number },
  ): Promise<PaginatedResult<PanelShop & { description: string | null; website: string | null; labels: string[] }>> {
    const params: unknown[] = [];
    const add = (v: unknown) => (params.push(v), `$${params.length}`);
    const where = [
      shopOpenSql('s'),
      's.directory_visible',
      `COALESCE((s.features ->> 'directory')::boolean, true)`,
    ];
    if (q.province) where.push(`${sqlFold('s.province')} = ${add(foldTr(q.province))}`);
    if (q.district) where.push(`${sqlFold('s.district')} = ${add(foldTr(q.district))}`);
    if (q.labelId) where.push(`EXISTS (SELECT 1 FROM shop_labels sl WHERE sl.shop_id = s.id AND sl.label_id = ${add(q.labelId)}::uuid)`);
    for (const w of foldedWords(q.search)) {
      const p = add(`%${w}%`);
      where.push(
        `(${sqlFold('s.name')} LIKE ${p} ESCAPE '\\' OR ${sqlFold('s.description')} LIKE ${p} ESCAPE '\\'
          OR EXISTS (SELECT 1 FROM shop_labels sl JOIN business_labels bl ON bl.id = sl.label_id AND bl.deleted_at IS NULL
                      WHERE sl.shop_id = s.id AND ${sqlFold('bl.name')} LIKE ${p} ESCAPE '\\'))`,
      );
    }
    const cond = where.join(' AND ');
    const [{ n }] = await this.dataSource.query(`SELECT COUNT(*)::int AS n FROM shops s WHERE ${cond}`, params);
    const rank = [
      `(${sqlFold('s.district')} = ${add(foldTr(acc.district))} AND ${sqlFold('s.province')} = ${add(foldTr(acc.province))}) DESC`,
      `(${sqlFold('s.province')} = ${add(foldTr(acc.province))}) DESC`,
      sqlFold('s.name'),
      's.id',
    ];
    const rows: Record<string, unknown>[] = await this.dataSource.query(
      `SELECT s.id, s.name, s.description, s.province, s.district, s.phone, s.email, s.website,
              COALESCE((SELECT array_agg(bl.name ORDER BY bl.sort_order, bl.name) FROM shop_labels sl
                          JOIN business_labels bl ON bl.id = sl.label_id AND bl.deleted_at IS NULL AND bl.is_active
                         WHERE sl.shop_id = s.id), '{}') AS labels
         FROM shops s WHERE ${cond}
        ORDER BY ${rank.join(', ')}
        LIMIT ${add(q.limit)} OFFSET ${add((q.page - 1) * q.limit)}`,
      params,
    );
    return buildPaginatedResult(
      rows.map((r) => ({
        ...this.shopView(r),
        description: (r.description as string) ?? null,
        website: (r.website as string) ?? null,
        labels: (r.labels as string[]) ?? [],
      })),
      n,
      q.page,
      q.limit,
    );
  }

  // ── Teklif talepleri ───────────────────────────────────────────────

  async createRequest(acc: CustomerAccount, email: string, dto: CreateQuoteRequestDto) {
    await this.assertCanRequest(acc, dto.shopId);
    // Fatura bilgisi yalnız müşteri bu talepte paylaşmayı seçtiyse kopyalanır.
    const billing = dto.shareBilling
      ? await this.dataSource.query(`SELECT tax_id, tax_office FROM customer_accounts WHERE id = $1`, [acc.id])
      : [];
    // Sayım ve kayıt tek işlemde, hesap kilidiyle: aynı anda gönderilen talepler sınırı aşamaz.
    const saved = await ShopContext.forShop(dto.shopId, () => this.dataSource.transaction(async (m) => {
      await this.lockAccount(m, acc.id);
      const [{ shop, total }] = await m.query(
        `SELECT COUNT(*) FILTER (WHERE shop_id = $2)::int AS shop, COUNT(*)::int AS total
           FROM quote_requests WHERE account_id = $1 AND deleted_at IS NULL AND status = ANY($3)`,
        [acc.id, dto.shopId, OPEN_REQUEST_STATUSES],
      );
      if (shop >= MAX_OPEN_REQUESTS_PER_SHOP) {
        throw new ConflictException(
          `Bu işletmede yanıt bekleyen ${MAX_OPEN_REQUESTS_PER_SHOP} talebiniz var. Yanıtlanmasını bekleyin ya da birini iptal edin.`,
        );
      }
      if (total >= MAX_OPEN_REQUESTS_TOTAL) {
        throw new ConflictException('Yanıt bekleyen talep sayınız sınıra ulaştı. Eski taleplerinizi iptal edin.');
      }
      return m.save(
        m.create(QuoteRequest, {
          accountId: acc.id,
          title: dto.title,
          description: dto.description,
          widthMm: dto.widthMm ?? null,
          heightMm: dto.heightMm ?? null,
          quantity: dto.quantity ?? 1,
          materialPreference: dto.materialPreference ?? null,
          neededBy: dto.neededBy ? dto.neededBy.slice(0, 10) : null,
          contactName: acc.fullName,
          companyName: acc.companyName ?? null,
          contactPhone: acc.phone,
          contactEmail: email,
          province: acc.province,
          district: acc.district,
          shareBilling: !!dto.shareBilling,
          taxId: dto.shareBilling ? billing[0]?.tax_id ?? null : null,
          taxOffice: dto.shareBilling ? billing[0]?.tax_office ?? null : null,
          status: 'new',
        }),
      );
    }));
    this.notify({
      shopId: dto.shopId,
      subject: 'Yeni müşteri talebi',
      body: `${acc.companyName || acc.fullName} (${acc.district}/${acc.province}) teklif istedi: ${dto.title}`,
      relatedId: saved.id,
    });
    return this.getRequest(acc, saved.id);
  }

  async listRequests(acc: CustomerAccount) {
    const rows: Record<string, unknown>[] = await this.dataSource.query(
      `SELECT r.id, r.title, r.description, r.status, r.created_at, r.seen_at, r.decided_at, r.decline_reason,
              r.quantity, r.width_mm, r.height_mm, r.material_preference, r.needed_by, r.attachment_count,
              s.id AS shop_id, s.name AS shop_name, s.phone AS shop_phone, s.email AS shop_email,
              s.province AS shop_province, s.district AS shop_district,
              q.id AS quote_id, q.quote_no, q.status AS quote_status, q.total AS quote_total, q.currency AS quote_currency
         FROM quote_requests r
         JOIN shops s ON s.id = r.shop_id
         LEFT JOIN quotes q ON q.id = r.quote_id AND q.shop_id = r.shop_id AND q.deleted_at IS NULL
              AND r.customer_id IS NOT DISTINCT FROM q.buyer_customer_id
        WHERE r.account_id = $1 AND r.deleted_at IS NULL AND ${shopOpenSql('s')}
        ORDER BY r.created_at DESC LIMIT 200`,
      [acc.id],
    );
    return rows.map((r) => this.requestView(r));
  }

  async getRequest(acc: CustomerAccount, id: string) {
    const rows: Record<string, unknown>[] = await this.dataSource.query(
      `SELECT r.id, r.title, r.description, r.status, r.created_at, r.seen_at, r.decided_at, r.decline_reason,
              r.quantity, r.width_mm, r.height_mm, r.material_preference, r.needed_by, r.attachment_count,
              s.id AS shop_id, s.name AS shop_name, s.phone AS shop_phone, s.email AS shop_email,
              s.province AS shop_province, s.district AS shop_district,
              q.id AS quote_id, q.quote_no, q.status AS quote_status, q.total AS quote_total, q.currency AS quote_currency
         FROM quote_requests r
         JOIN shops s ON s.id = r.shop_id
         LEFT JOIN quotes q ON q.id = r.quote_id AND q.shop_id = r.shop_id AND q.deleted_at IS NULL
              AND r.customer_id IS NOT DISTINCT FROM q.buyer_customer_id
        WHERE r.id = $1 AND r.account_id = $2 AND r.deleted_at IS NULL AND ${shopOpenSql('s')}`,
      [id, acc.id],
    );
    // Başka hesabın talebi "bulunamadı" ile aynı yanıtı alır (var olduğu sızmasın).
    if (!rows.length) throw new NotFoundException('Talep bulunamadı.');
    const attachments: Record<string, unknown>[] = await this.dataSource.query(
      `SELECT id, file_name, mime_type, size_bytes, created_at FROM quote_request_attachments
        WHERE request_id = $1 AND account_id = $2 AND deleted_at IS NULL ORDER BY created_at`,
      [id, acc.id],
    );
    return { ...this.requestView(rows[0]), attachments: attachments.map((a) => this.attachmentView(a)) };
  }

  async cancelRequest(acc: CustomerAccount, id: string) {
    const current = await this.getRequest(acc, id);
    // İşletmenin bağlamında yazılır: yalnız o işletmenin önbelleği tazelenir.
    const res = await ShopContext.forShop(current.shop.id, () => this.dataSource.query(
      `UPDATE quote_requests SET status = 'cancelled', decided_at = now(), updated_at = now()
        WHERE id = $1 AND account_id = $2 AND deleted_at IS NULL AND status = ANY($3) RETURNING id`,
      [id, acc.id, OPEN_REQUEST_STATUSES],
    ));
    if (!affectedRows(res)) {
      throw new ConflictException('Bu talep yanıtlanmış; iptal edilemez.');
    }
    return this.getRequest(acc, id);
  }

  async addAttachment(
    acc: CustomerAccount,
    requestId: string,
    file: { buffer?: Buffer; originalname?: string; size?: number } | undefined,
  ) {
    const req = await this.getRequest(acc, requestId);
    if (!OPEN_REQUEST_STATUSES.includes(req.status as 'new' | 'seen')) {
      throw new ConflictException('Yanıtlanmış talebe dosya eklenemez.');
    }
    const check = checkAttachment(file);
    if (!check.ok) throw new BadRequestException(check.reason);
    // Sayı sınırı: talep satırı kilitlenerek sayılır (eşzamanlı yüklemede sınır aşılmasın).
    const data = await keepFile(file!.buffer!);
    return ShopContext.forShop(req.shop.id, () => this.dataSource.transaction(async (m) => {
      const [row] = await m.query(
        `SELECT attachment_count FROM quote_requests WHERE id = $1 AND account_id = $2 FOR UPDATE`,
        [requestId, acc.id],
      );
      if ((row?.attachment_count ?? 0) >= ATTACHMENTS_PER_REQUEST) {
        throw new ConflictException(`Bir talebe en çok ${ATTACHMENTS_PER_REQUEST} dosya eklenebilir.`);
      }
      const saved = await m.save(
        m.create(QuoteRequestAttachment, {
          requestId,
          shopId: req.shop.id,
          accountId: acc.id,
          fileName: check.fileName,
          mimeType: check.mime,
          sizeBytes: check.size,
          data,
        }),
      );
      await m.query(`UPDATE quote_requests SET attachment_count = attachment_count + 1, updated_at = now() WHERE id = $1`, [
        requestId,
      ]);
      return this.attachmentView({
        id: saved.id,
        file_name: saved.fileName,
        mime_type: saved.mimeType,
        size_bytes: saved.sizeBytes,
        created_at: saved.createdAt,
      });
    }));
  }

  /** Müşterinin kendi ekini indirmesi. */
  async attachmentFile(acc: CustomerAccount, requestId: string, attachmentId: string) {
    const rows: { file_name: string; mime_type: string; data: Buffer }[] = await this.dataSource.query(
      `SELECT a.file_name, a.mime_type, a.data FROM quote_request_attachments a
        WHERE a.id = $1 AND a.request_id = $2 AND a.account_id = $3 AND a.deleted_at IS NULL`,
      [attachmentId, requestId, acc.id],
    );
    if (!rows.length) throw new NotFoundException('Dosya bulunamadı.');
    return { fileName: utf8Name(rows[0].file_name), mimeType: rows[0].mime_type, data: await openFile(rows[0].data) };
  }

  // ── Teklifler ──────────────────────────────────────────────────────

  async listQuotes(acc: CustomerAccount) {
    const rows: Record<string, unknown>[] = await this.dataSource.query(
      `SELECT q.id, q.quote_no, q.status, q.total, q.currency, q.valid_until, COALESCE(q.quote_date, q.created_at) AS date,
              q.updated_at, q.customer_decision, q.lost_reason,
              s.id AS shop_id, s.name AS shop_name, s.phone AS shop_phone, s.email AS shop_email,
              s.province AS shop_province, s.district AS shop_district,
              (SELECT a.action FROM customer_quote_actions a WHERE a.quote_id = q.id AND a.account_id = $1
                 AND a.deleted_at IS NULL ORDER BY a.created_at DESC LIMIT 1) AS last_action,
              (SELECT a.created_at FROM customer_quote_actions a WHERE a.quote_id = q.id AND a.account_id = $1
                 AND a.deleted_at IS NULL ORDER BY a.created_at DESC LIMIT 1) AS last_action_at
         FROM quotes q JOIN shops s ON s.id = q.shop_id
        WHERE ${visibleQuoteSql('$1')}
        ORDER BY (q.status = 'sent') DESC, COALESCE(q.quote_date, q.created_at) DESC
        LIMIT 200`,
      [acc.id],
    );
    return rows.map((r) => this.quoteSummary(r));
  }

  async getQuote(acc: CustomerAccount, id: string) {
    const rows: Record<string, unknown>[] = await this.dataSource.query(
      `SELECT q.id, q.quote_no, q.status, q.total, q.subtotal, q.discount_amount, q.discount_label, q.currency,
              q.valid_until, COALESCE(q.quote_date, q.created_at) AS date, q.note, q.updated_at, q.customer_decision, q.total_only,
              q.lost_reason, q.revision_reply, q.revision_reply_note, q.revision_replied_at,
              (SELECT o.quote_no FROM quotes o WHERE o.id = q.replaces_id AND o.deleted_at IS NULL) AS replaces_no,
              s.id AS shop_id, s.name AS shop_name, s.phone AS shop_phone, s.email AS shop_email,
              s.province AS shop_province, s.district AS shop_district,
              (SELECT a.action FROM customer_quote_actions a WHERE a.quote_id = q.id AND a.account_id = $2
                 AND a.deleted_at IS NULL ORDER BY a.created_at DESC LIMIT 1) AS last_action,
              (SELECT a.created_at FROM customer_quote_actions a WHERE a.quote_id = q.id AND a.account_id = $2
                 AND a.deleted_at IS NULL ORDER BY a.created_at DESC LIMIT 1) AS last_action_at
         FROM quotes q JOIN shops s ON s.id = q.shop_id
        WHERE q.id = $1 AND ${visibleQuoteSql('$2')}`,
      [id, acc.id],
    );
    if (!rows.length) throw new NotFoundException('Teklif bulunamadı.');
    const r = rows[0];
    // Kalemler: yalnız müşteriye yazılan bilgiler (ad, açıklama, ölçü, adet, birim fiyat, tutar).
    // Malzeme sahibi, konsinye payı, komisyon, stok kaynağı, tarif ve iç kimlikler gönderilmez.
    const items: Record<string, unknown>[] = await this.dataSource.query(
      `SELECT i.item_name, i.plate_id, i.template_id, i.name_auto, i.description, i.line_kind, i.quantity, i.unit_price,
              i.line_total, i.billing_unit, i.width_mm, i.height_mm, i.length_meters, i.duration_minutes, i.billed_measure,
              i.strategy ->> 'code' AS strategy_code
         FROM quote_items i
        WHERE i.quote_id = $1 AND i.shop_id = $2 AND i.deleted_at IS NULL
        ORDER BY i.created_at, i.id`,
      [id, r.shop_id],
    );
    const itemNames = await loadLineNames(this.dataSource.manager, items.map((i) => lineRow(i, String(r.shop_id))), 'Kalem');
    const actions: Record<string, unknown>[] = await this.dataSource.query(
      `SELECT action, note, created_at FROM customer_quote_actions
        WHERE quote_id = $1 AND account_id = $2 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 20`,
      [id, acc.id],
    );
    const view = {
      ...this.quoteSummary(r),
      totalOnly: !!r.total_only,
      subtotal: Number(r.subtotal),
      discountAmount: Number(r.discount_amount ?? 0),
      discountLabel: (r.discount_label as string) ?? null,
      // Teklifin notu yazdırılan teklifte de müşteriye görünür (iç not değildir).
      note: (r.note as string) ?? null,
      reply: r.revision_reply ? { kind: r.revision_reply as string, note: (r.revision_reply_note as string) ?? null, at: r.revision_replied_at as Date } : null,
      replacesNo: (r.replaces_no as string) ?? null,
      items: items.map((i, n) => ({
        name: itemNames[n],
        description: (i.description as string) ?? null,
        kind: i.line_kind as string,
        quantity: Number(i.quantity),
        unit: (i.billing_unit as string) ?? null,
        measure: quoteLineMeasure({
          lineKind: i.line_kind as string,
          quantity: i.quantity as string,
          billingUnit: i.billing_unit as string | null,
          widthMm: i.width_mm as string | null,
          heightMm: i.height_mm as string | null,
          lengthMeters: i.length_meters as string | null,
          durationMinutes: i.duration_minutes as string | null,
          billedMeasure: i.billed_measure as string | null,
        }),
        widthMm: num(i.width_mm),
        heightMm: num(i.height_mm),
        lengthMeters: num(i.length_meters),
        durationMinutes: num(i.duration_minutes),
        unitPrice: exactUnitPrice(
          pricedMeasureOrNull({
            lineKind: i.line_kind, quantity: i.quantity, billingUnit: i.billing_unit, widthMm: i.width_mm, heightMm: i.height_mm,
            lengthMeters: i.length_meters, durationMinutes: i.duration_minutes, billedMeasure: i.billed_measure,
          } as Parameters<typeof pricedMeasureOrNull>[0]),
          i.unit_price,
          i.line_total,
        ),
        lineTotal: Number(i.line_total),
        strategyCode: (i.strategy_code as string) ?? null,
      })).map((i) => (r.total_only ? withoutPrices(i) : i)),
      history: actions.map((a) => ({ action: a.action as string, note: (a.note as string) ?? null, at: a.created_at as Date })),
    };
    const detail = (await this.displayOf(String(r.shop_id))).quoteDetail;
    return { ...view, items: view.items.map((i) => maskQuoteItem(i, detail)), revision: quoteRevision(view) };
  }

  async decideQuote(
    acc: CustomerAccount,
    id: string,
    action: CustomerQuoteActionKind,
    note: string | null | undefined,
    seen?: string,
  ) {
    const quote = await this.getQuote(acc, id);
    if (quote.status !== QuoteStatus.SENT) {
      throw new ConflictException('Bu teklif artık yanıt beklemiyor (onaylanmış, reddedilmiş ya da işletme geri almış).');
    }
    if (action !== 'revision' && validityPassed(quote.validUntil)) {
      throw new ConflictException('Teklifin geçerlilik süresi dolmuş. İşletmeden güncel teklif isteyin (revizyon).');
    }
    // Teklifin durumu işletmenin kendi akışıyla değişir (kilit, kabulde stoğa giriş ...): istek bu işletmenin
    // bağlamına girer. Müşteri yalnız SENT → ACCEPTED/REJECTED yapabilir; revizyon durumu değiştirmez.
    ShopContext.enter(quote.shop.id);
    const log = { at: ShopContext.now().toISOString(), decision: action, note: note?.trim() || null, name: acc.companyName || acc.fullName };
    const answer = { log, guard: async () => assertSeenRevision(seen, (await this.getQuote(acc, id)).revision) };
    if (action === 'accepted') await this.quotes.setStatus(id, QuoteStatus.ACCEPTED, undefined, answer);
    if (action === 'rejected') await this.quotes.setStatus(id, QuoteStatus.REJECTED, undefined, answer);
    if (action === 'revision') await this.quotes.addRevisionRequest(id, log, { customerDecision: 'revision', customerDecisionNote: log.note, customerDecidedAt: new Date(log.at) });
    await this.dataSource.getRepository(CustomerQuoteAction).save(
      this.dataSource.getRepository(CustomerQuoteAction).create({
        quoteId: id,
        shopId: quote.shop.id,
        accountId: acc.id,
        action,
        note: note?.trim() || null,
      }),
    );
    const who = acc.companyName || acc.fullName;
    const label = action === 'accepted' ? 'onayladı' : action === 'rejected' ? 'reddetti' : 'için revizyon istedi';
    this.notify({
      event: `quote_${action}`,
      link: quoteLink(quote.quoteNo),
      shopId: quote.shop.id,
      subject: action === 'accepted' ? 'Teklif onaylandı' : action === 'rejected' ? 'Teklif reddedildi' : 'Revizyon istendi',
      body: `${who}, ${quote.quoteNo} teklifini ${label}.${note ? ` Not: ${note}` : ''}`,
      relatedId: id,
    });
    return this.getQuote(acc, id);
  }

  // ── Hesap bağları, cari ve ekstre ──────────────────────────────────

  async listLinks(acc: CustomerAccount) {
    const rows: Record<string, unknown>[] = await this.dataSource.query(
      `SELECT l.id, l.status, l.initiated_by, l.created_at, l.decided_at, l.request_note, l.show_materials,
              s.id AS shop_id, s.name AS shop_name, s.phone AS shop_phone, s.email AS shop_email,
              s.province AS shop_province, s.district AS shop_district,
              CASE WHEN l.status = 'active' THEN c.current_balance END AS balance, c.other_balances
         FROM customer_account_links l
         JOIN shops s ON s.id = l.shop_id
         LEFT JOIN customers c ON c.id = l.customer_id AND c.shop_id = l.shop_id AND c.deleted_at IS NULL
        WHERE l.account_id = $1 AND l.deleted_at IS NULL AND l.status IN ('active', 'requested', 'declined')
          AND ${shopOpenSql('s')}
        ORDER BY (l.status = 'active') DESC, s.name`,
      [acc.id],
    );
    return rows.map((r) => ({
      id: String(r.id),
      status: r.status as string,
      initiatedBy: r.initiated_by as string,
      createdAt: r.created_at as Date,
      decidedAt: (r.decided_at as Date) ?? null,
      note: (r.request_note as string) ?? null,
      showMaterials: r.status === 'active' && r.show_materials === true,
      shop: this.shopView(r, 'shop_'),
      // Bakiye yalnız etkin bağda (pozitif: müşteri borçlu).
      balance: r.balance == null ? null : Number(r.balance),
      balances: r.balance == null ? null : balancesOf({ currentBalance: r.balance as string, otherBalances: r.other_balances as Record<string, number> }),
    }));
  }

  /** Müşteri işletmeye "beni müşteri kaydınıza bağlayın" der; işletme bir kayıt seçip onaylar. */
  async requestLink(acc: CustomerAccount, dto: RequestLinkDto) {
    await this.assertCanRequest(acc, dto.shopId);
    // Hesap kilidi: çift tıklamada iki istek açılmasın.
    const link = await this.dataSource.transaction(async (m) => {
      await this.lockAccount(m, acc.id);
      const repo = m.getRepository(CustomerAccountLink);
      const existing = await repo.findOne({
        where: [
          { accountId: acc.id, shopId: dto.shopId, status: 'active' },
          { accountId: acc.id, shopId: dto.shopId, status: 'requested' },
        ],
      });
      if (existing?.status === 'active') throw new ConflictException('Bu işletmeye zaten bağlısınız.');
      if (existing) throw new ConflictException('Bu işletmeye bağlanma isteğiniz zaten gönderildi; yanıt bekleniyor.');
      return repo.save(
        repo.create({
          accountId: acc.id,
          shopId: dto.shopId,
          status: 'requested',
          initiatedBy: 'customer',
          requestNote: dto.note ?? null,
        }),
      );
    });
    this.notify({
      shopId: dto.shopId,
      subject: 'Hesap bağlama isteği',
      body: `${acc.companyName || acc.fullName} müşteri hesabını cari kaydınıza bağlamak istiyor.`,
      relatedId: link.id,
    });
    return { id: link.id, status: link.status };
  }

  /** İşletmenin verdiği davet kodunu kullanır: bağ hemen etkin olur (iki tarafın rızası). */
  async redeemInvite(acc: CustomerAccount, code: string) {
    const repo = this.dataSource.getRepository(CustomerAccountLink);
    const link = await repo.findOne({ where: { inviteCodeHash: hashInviteCode(code), status: 'invited' } });
    // Geçersiz, süresi dolmuş, kullanılmış kod aynı yanıtı alır.
    const invalid = () => new NotFoundException('Davet kodu geçersiz ya da süresi dolmuş.');
    if (!link || !link.inviteExpiresAt || link.inviteExpiresAt.getTime() < Date.now()) throw invalid();
    const open = await this.dataSource.query(`SELECT 1 FROM shops s WHERE s.id = $1 AND ${shopOpenSql('s')}`, [link.shopId]);
    if (!open.length) throw invalid();
    const already = await repo.findOne({ where: { accountId: acc.id, shopId: link.shopId, status: 'active' } });
    if (already) throw new ConflictException('Bu işletmeye zaten bağlısınız.');
    // Kod tek kullanımlıktır: koşullu güncelleme (iki hesap aynı anda kullanamaz).
    const updated = await this.dataSource
      .query(
        `UPDATE customer_account_links SET status = 'active', account_id = $2, invite_code_hash = NULL,
                decided_at = now(), updated_at = now()
          WHERE id = $1 AND status = 'invited' AND deleted_at IS NULL RETURNING id`,
        [link.id, acc.id],
      )
      .catch((err: { code?: string }) => {
        // Cari bu arada başka bir hesaba bağlanmış: kod artık geçersizdir.
        if (err.code === '23505') throw invalid();
        throw err;
      });
    if (!affectedRows(updated)) throw invalid();
    // Bekleyen kendi isteği varsa gereksizdir.
    await this.dataSource.query(
      `UPDATE customer_account_links SET status = 'revoked', revoked_by = 'customer', updated_at = now()
        WHERE account_id = $1 AND shop_id = $2 AND status = 'requested'`,
      [acc.id, link.shopId],
    );
    this.notify({
      shopId: link.shopId,
      subject: 'Müşteri hesabı bağlandı',
      body: `${acc.companyName || acc.fullName} davet kodunu kullandı; cari kaydı müşteri hesabına bağlandı.`,
      relatedId: link.id,
    });
    return { id: link.id, status: 'active' as const };
  }

  /** Müşteri bağı kaldırır ya da bekleyen isteğini geri çeker. */
  async removeLink(acc: CustomerAccount, id: string) {
    const res = await this.dataSource.query(
      `UPDATE customer_account_links SET status = 'revoked', revoked_by = 'customer', updated_at = now()
        WHERE id = $1 AND account_id = $2 AND status IN ('active', 'requested') AND deleted_at IS NULL RETURNING id`,
      [id, acc.id],
    );
    if (!affectedRows(res)) throw new NotFoundException('Bağ bulunamadı.');
    return { id, status: 'revoked' as const };
  }

  /** Etkin bağdaki cari ekstre: son 100 hareket ve bakiye (portal ile aynı alanlar). */
  async statement(acc: CustomerAccount, linkId: string) {
    const rows: Record<string, unknown>[] = await this.dataSource.query(
      `SELECT l.customer_id, s.id AS shop_id, s.name AS shop_name, s.phone AS shop_phone, s.email AS shop_email,
              s.province AS shop_province, s.district AS shop_district, c.current_balance, c.other_balances
         FROM customer_account_links l
         JOIN shops s ON s.id = l.shop_id
         JOIN customers c ON c.id = l.customer_id AND c.shop_id = l.shop_id AND c.deleted_at IS NULL
        WHERE l.id = $1 AND l.account_id = $2 AND l.status = 'active' AND l.deleted_at IS NULL AND ${shopOpenSql('s')}`,
      [linkId, acc.id],
    );
    // Bağ etkin değilse (istek bekliyor, reddedildi, kaldırıldı) ekstre YOK.
    if (!rows.length) throw new NotFoundException('Bu işletmede bağlı bir cari hesabınız yok.');
    const r = rows[0];
    const shopId = String(r.shop_id);
    const entries = (await ShopContext.forShop(shopId, () => this.ledger.listLedger(String(r.customer_id)))).slice(-100);
    // Gün → teklif → malzeme türü görünümü (işletmenin ekstresiyle aynı; maliyet yok).
    let details: Record<string, StatementEntryDetail> = {};
    try {
      details = await ShopContext.forShop(shopId, () =>
        loadStatementDetails(this.dataSource.manager, entries, (e) => (e as { sourceId?: string }).sourceId),
      );
    } catch {
      details = {};
    }
    const detail = (await this.displayOf(shopId)).statementDetail;
    details = maskDetails(details, detail);
    const pending = await ShopContext.forShop(shopId, () =>
      loadPendingJobs(this.dataSource.manager, String(r.customer_id), detail),
    );
    const balances = balancesOf({ currentBalance: r.current_balance as string, otherBalances: r.other_balances as Record<string, number> });
    return {
      pending: publicPending(pending),
      shop: this.shopView(r, 'shop_'),
      balance: Number(r.current_balance),
      balances,
      total: await ShopContext.forShop(shopId, () => this.currency.balanceTotal(balances)),
      details,
      days: buildStatementDays(entries, details, openingOf(entries, balances)),
      entries: entries.map((e) => ({
        id: e.id,
        date: e.occurredAt,
        type: e.entryType,
        sourceType: e.sourceType,
        amount: Number(e.amount),
        balanceAfter: Number(e.balanceAfter),
        currency: currencyOf(e.currency),
        description: maskEntryText(e.sourceType, e.description, detail),
      })),
    };
  }

  /** Müşterinin o işletmedeki malzemesi: yalnız işletme bu bağda açtıysa. Tutar ve başka müşterinin adı gitmez. */
  async materials(acc: CustomerAccount, linkId: string) {
    const [r]: Record<string, unknown>[] = await this.dataSource.query(
      `SELECT l.customer_id, s.id AS shop_id, s.name AS shop_name, s.phone AS shop_phone, s.email AS shop_email,
              s.province AS shop_province, s.district AS shop_district
         FROM customer_account_links l
         JOIN shops s ON s.id = l.shop_id
         JOIN customers c ON c.id = l.customer_id AND c.shop_id = l.shop_id AND c.deleted_at IS NULL
        WHERE l.id = $1 AND l.account_id = $2 AND l.status = 'active' AND l.show_materials AND l.deleted_at IS NULL
          AND ${shopOpenSql('s')}`,
      [linkId, acc.id],
    );
    if (!r) throw new NotFoundException('Bu işletme malzemenizi panelinizde göstermiyor.');
    const view = await ShopContext.forShop(String(r.shop_id), () => this.ownerMaterials.forCustomer(String(r.customer_id)));
    return { shop: this.shopView(r, 'shop_'), ...forOwnerEyes(view) };
  }

  // ── Siparişler (iş/üretim ve satış durumu) ─────────────────────────

  /**
   * Müşterinin siparişleri: kendi talebinden doğan tekliflerin işleri/satışları ve etkin bağlı cari
   * kaydındaki işler/satışlar. Yalnız durum, ad, ölçü, adet, tarih ve müşteriye yazılan tutar —
   * maliyet, tüketilen malzeme, makine, personel, iç not GÖNDERİLMEZ.
   */
  async orders(acc: CustomerAccount) {
    const jobs: Record<string, unknown>[] = await this.dataSource.query(
      `SELECT j.id, ${JOB_NAME_COLS}, j.status, j.quantity, j.width_mm, j.height_mm, ${JOB_QTY_COLS},
              j.processed_at, j.completed_at, CASE WHEN j.in_total THEN NULL ELSE j.total_cost END AS total_cost, j.currency, q.quote_no, st.name AS stage_name,
              s.id AS shop_id, s.name AS shop_name, s.phone AS shop_phone, s.email AS shop_email,
              s.province AS shop_province, s.district AS shop_district
         FROM processing_jobs j
         JOIN shops s ON s.id = j.shop_id
         LEFT JOIN quotes q ON q.id = j.quote_id AND q.shop_id = j.shop_id
         LEFT JOIN job_stages st ON st.id = j.stage_id AND st.deleted_at IS NULL
        WHERE j.deleted_at IS NULL AND ${shopOpenSql('s')}
          AND ((j.quote_id IS NOT NULL AND ${requestQuoteSql('$1', 'j.quote_id', 'j.shop_id')})
               OR (j.customer_id IS NOT NULL AND ${linkedRecordSql('$1', 'j.customer_id', 'j.shop_id')}))
        ORDER BY j.processed_at DESC LIMIT 200`,
      [acc.id],
    );
    const sales: Record<string, unknown>[] = await this.dataSource.query(
      `SELECT sa.id, sa.sale_date, CASE WHEN sa.in_total THEN NULL ELSE sa.sale_total END AS sale_total, sa.currency,
              s.id AS shop_id, s.name AS shop_name, s.phone AS shop_phone, s.email AS shop_email,
              s.province AS shop_province, s.district AS shop_district
         FROM sales sa
         JOIN shops s ON s.id = sa.shop_id
        WHERE sa.deleted_at IS NULL AND ${shopOpenSql('s')}
          AND (${linkedRecordSql('$1', 'sa.buyer_customer_id', 'sa.shop_id')}
               OR EXISTS (SELECT 1 FROM quotes q WHERE q.converted_sale_id = sa.id AND q.shop_id = sa.shop_id
                            AND ${requestQuoteSql('$1', 'q.id', 'q.shop_id')}))
        ORDER BY sa.sale_date DESC LIMIT 200`,
      [acc.id],
    );
    const saleItems: Record<string, unknown>[] = sales.length
      ? await this.dataSource.query(
          `SELECT sale_id, shop_id, item_name, plate_id, quantity, width_mm, height_mm, billing_unit FROM sale_items
            WHERE sale_id = ANY($1) AND deleted_at IS NULL ORDER BY created_at, id`,
          [sales.map((x) => x.id)],
        )
      : [];
    const saleItemNames = await loadLineNames(this.dataSource.manager, saleItems.map((i) => lineRow(i, String(i.shop_id))), 'Kalem');
    const saleText = new Map<string, string[]>();
    saleItems.forEach((i, n) => {
      const list = saleText.get(String(i.sale_id)) ?? [];
      const unit = saleQuantityUnit(i.billing_unit);
      list.push(`${saleItemNames[n]} × ${Number(Number(i.quantity).toFixed(2))}${unit === 'adet' ? '' : ` ${unit}`}`);
      saleText.set(String(i.sale_id), list);
    });
    return {
      jobs: (await withJobNames(this.dataSource.manager, jobs)).map((j) => ({
        id: String(j.id),
        name: String(j.job_name),
        status: j.status as string,
        quantity: Number(j.quantity),
        quantityUnit: jobQuantityUnit(j),
        widthMm: num(j.width_mm),
        heightMm: num(j.height_mm),
        date: j.processed_at as Date,
        completedAt: (j.completed_at as Date) ?? null,
        // Toplam fiyatlı teklifin işi: tutar teklifte tek yazılır.
        total: num(j.total_cost),
        currency: j.currency as string,
        quoteNo: (j.quote_no as string) ?? null,
        // Müşteriye yalnız aşamanın ADI gider (iç not, geçmişi yazan, makine yok).
        stage: (j.stage_name as string) ?? null,
        shop: this.shopView(j, 'shop_'),
      })),
      sales: sales.map((s) => ({
        id: String(s.id),
        date: s.sale_date as Date,
        total: num(s.sale_total),
        currency: s.currency as string,
        items: (saleText.get(String(s.id)) ?? []).join(', '),
        shop: this.shopView(s, 'shop_'),
      })),
    };
  }

  /** Panel özeti: sayılar (menü rozetleri). */
  async summary(acc: CustomerAccount) {
    const [quotes] = await this.dataSource.query(
      `SELECT COUNT(*) FILTER (WHERE q.status = 'sent')::int AS waiting FROM quotes q JOIN shops s ON s.id = q.shop_id
        WHERE ${visibleQuoteSql('$1')}`,
      [acc.id],
    );
    const [reqs] = await this.dataSource.query(
      `SELECT COUNT(*)::int AS open FROM quote_requests r JOIN shops s ON s.id = r.shop_id
        WHERE r.account_id = $1 AND r.deleted_at IS NULL AND r.status = ANY($2) AND ${shopOpenSql('s')}`,
      [acc.id, OPEN_REQUEST_STATUSES],
    );
    const proofsAwaiting = await this.field.pendingCount({ kind: 'account', accountId: acc.id, name: '' });
    return { quotesAwaiting: quotes.waiting as number, openRequests: reqs.open as number, proofsAwaiting };
  }

  // ── yardımcılar ────────────────────────────────────────────────────

  /**
   * Bu işletmeye talep/bağ isteği gönderilebilir mi? İşletme açık (müşteri talepleri özelliği açık) ve
   * rehberde görünür olmalı; rehberde değilse yalnız zaten ilişkisi olan (bağlı ya da daha önce teklif
   * almış) müşteri yazabilir.
   */
  private async assertCanRequest(acc: CustomerAccount, shopId: string): Promise<void> {
    const rows: { visible: boolean; related: boolean }[] = await this.dataSource.query(
      `SELECT (s.directory_visible AND COALESCE((s.features ->> 'directory')::boolean, true)) AS visible,
              (EXISTS (SELECT 1 FROM customer_account_links l WHERE l.account_id = $2 AND l.shop_id = s.id
                         AND l.status = 'active' AND l.deleted_at IS NULL)
               OR EXISTS (SELECT 1 FROM quote_requests r WHERE r.account_id = $2 AND r.shop_id = s.id
                         AND r.quote_id IS NOT NULL AND r.deleted_at IS NULL)) AS related
         FROM shops s WHERE s.id = $1 AND ${shopOpenSql('s')}`,
      [shopId, acc.id],
    );
    if (!rows.length || !(rows[0].visible || rows[0].related)) {
      throw new ForbiddenException('Bu işletme şu an müşteri talebi almıyor.');
    }
  }

  /** Aynı hesabın talep/bağ istekleri sıraya girer (işlem sonuna kadar). */
  private async lockAccount(m: EntityManager, accountId: string): Promise<void> {
    await m.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`customer_account:${accountId}`]);
  }

  private notify(e: CustomerPortalActivityEvent): void {
    this.events.emit('customer-portal.activity', e);
  }

  private shopView(r: Record<string, unknown>, prefix = ''): PanelShop {
    const get = (k: string) => r[`${prefix}${k}`] ?? (prefix ? undefined : r[k]);
    return {
      id: String(prefix ? r[`${prefix}id`] : r.id),
      name: String(prefix ? r[`${prefix}name`] : r.name),
      phone: (get('phone') as string) ?? null,
      email: (get('email') as string) ?? null,
      province: (get('province') as string) ?? null,
      district: (get('district') as string) ?? null,
    };
  }

  private requestView(r: Record<string, unknown>) {
    const quoteVisible = !!r.quote_id && r.quote_status !== 'draft';
    return {
      id: String(r.id),
      title: String(r.title),
      description: String(r.description),
      status: r.status === 'converting' ? 'seen' : (r.status as string),
      createdAt: r.created_at as Date,
      seenAt: (r.seen_at as Date) ?? null,
      decidedAt: (r.decided_at as Date) ?? null,
      declineReason: (r.decline_reason as string) ?? null,
      quantity: Number(r.quantity),
      widthMm: num(r.width_mm),
      heightMm: num(r.height_mm),
      materialPreference: (r.material_preference as string) ?? null,
      neededBy: (r.needed_by as string) ?? null,
      attachmentCount: Number(r.attachment_count ?? 0),
      shop: this.shopView(r, 'shop_'),
      // İşletme teklifi hazırlarken (taslak) müşteri yalnız "hazırlanıyor" görür; tutar ve numara gönderilince.
      quote: r.quote_id
        ? quoteVisible
          ? {
              id: String(r.quote_id),
              quoteNo: String(r.quote_no),
              status: r.quote_status as string,
              total: Number(r.quote_total),
              currency: r.quote_currency as string,
            }
          : { id: null, quoteNo: null, status: 'preparing', total: null, currency: null }
        : null,
    };
  }

  private quoteSummary(r: Record<string, unknown>) {
    const lastAction = (r.last_action as string) ?? null;
    const lastActionAt = r.last_action_at ? new Date(r.last_action_at as string) : null;
    // Yanıt bekleyen istek teklifte durur; eski kayıtlarda (yalnız burada yazılan istek) sonraki değişikliğe bakılır.
    const revisionPending =
      (r.customer_decision === 'revision' && r.status === 'sent') ||
      (lastAction === 'revision' && r.status === 'sent' && !!lastActionAt && new Date(r.updated_at as string) <= lastActionAt);
    return {
      id: String(r.id),
      quoteNo: String(r.quote_no),
      status: r.status as string,
      total: Number(r.total),
      currency: r.currency as string,
      validUntil: (r.valid_until as Date) ?? null,
      date: r.date as Date,
      revisionPending,
      // Yerine yeni teklif verildi (müşteri reddetmedi).
      replaced: r.status === 'rejected' && r.lost_reason === 'replaced',
      shop: this.shopView(r, 'shop_'),
    };
  }

  private attachmentView(a: Record<string, unknown>) {
    return {
      id: String(a.id),
      fileName: utf8Name(String(a.file_name)),
      mimeType: String(a.mime_type),
      size: Number(a.size_bytes),
      createdAt: a.created_at as Date,
    };
  }
}
