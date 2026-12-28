import { utf8Name } from '../../../common/files/upload-check.util';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomInt } from 'crypto';
import { DataSource } from 'typeorm';
import { buildPaginatedResult, PaginatedResult } from '../../../common/dto/paginated-result';
import { MeasurementType } from '../../../common/enums/measurement-type.enum';
import { QuoteLineKind } from '../../../common/enums/quote-status.enum';
import { ShopContext } from '../../../common/shop/shop-context';
import { normalizePhone } from '../../../common/utils/phone.util';
import { Customer } from '../../customers/entities/customer.entity';
import { CustomersService } from '../../customers/services/customers.service';
import type { QuoteItemDto } from '../../quotes/dto/create-quote.dto';
import { QuotesService } from '../../quotes/services/quotes.service';
import { CurrencyService } from '../../currency/currency.service';
import { ServiceCatalogService } from '../../service-catalog/service-catalog.service';
import { QueryShopRequestsDto } from '../dto/customer-account.dto';
import { CustomerAccountLink } from '../entities/customer-account-link.entity';
import { OPEN_REQUEST_STATUSES, QuoteRequest } from '../entities/quote-request.entity';
import { affectedRows, hashInviteCode } from './customer-panel.service';
import { openFile } from '../../../common/files/file-store';

/** Davet kodu: karışmayan 31 harf/rakam, 8 hane (~40 bit); kod denemesi ayrıca hız sınırlıdır. */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const INVITE_DAYS = 7;

export function newInviteCode(): string {
  let out = '';
  for (let i = 0; i < 8; i++) out += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return out;
}

/** Bu süreden uzun "çevriliyor" kalan talebin çevirmesi yarıda kesilmiştir (sunucu kapanması): yeniden yanıtlanabilir. */
const STUCK_MINUTES = 5;

/** Yanıtlanabilir talep: açık olan, çevirmesi yarıda kalan ya da açılan teklifi silinmiş olan. */
const answerableSql = (open: string) => `(status = ANY(${open})
          OR (status = 'converting' AND updated_at < now() - interval '${STUCK_MINUTES} minutes')
          OR (status = 'quoted' AND NOT EXISTS (
                SELECT 1 FROM quotes q WHERE q.id = quote_requests.quote_id AND q.shop_id = quote_requests.shop_id AND q.deleted_at IS NULL)))`;

const num = (v: unknown): number | null => (v == null ? null : Number(v));

/**
 * İşletme tarafı: müşteri hesaplarından gelen teklif talepleri, talebi teklif taslağına çevirme,
 * müşterilerin teklif yanıtları ve müşteri hesabı ↔ cari kaydı bağları.
 *
 * İstek, ShopAccessGuard'ın çözdüğü dükkânın bağlamında çalışır: `quote_requests` dükkâna bağlı varlıktır
 * (TypeORM sorguları kendiliğinden süzülür); bağ tablosu ve ham SQL'de `shop_id` koşulu açıkça yazılır.
 * İşletme müşteri hesabının kendisini görmez: yalnız kendisine gönderilen talebin kopyasını ve (bağlanmak
 * isteyen ya da bağlı hesapta) ad/firma/telefonu görür.
 */
@Injectable()
export class ShopCustomerRequestsService {
  private readonly logger = new Logger(ShopCustomerRequestsService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly customers: CustomersService,
    private readonly quotes: QuotesService,
    private readonly services: ServiceCatalogService,
    private readonly currency: CurrencyService,
  ) {}

  private get requests() {
    return this.dataSource.getRepository(QuoteRequest);
  }

  // ── Talepler ───────────────────────────────────────────────────────

  async list(q: QueryShopRequestsDto): Promise<PaginatedResult<ReturnType<ShopCustomerRequestsService['view']>>> {
    const qb = this.requests.createQueryBuilder('r');
    const status = q.status ?? 'open';
    if (status === 'open') qb.where('r.status IN (:...st)', { st: [...OPEN_REQUEST_STATUSES, 'converting'] });
    else if (status !== 'all') qb.where('r.status = :st', { st: status });
    qb.orderBy(`CASE WHEN r.status = 'new' THEN 0 WHEN r.status = 'seen' THEN 1 ELSE 2 END`, 'ASC')
      .addOrderBy('r.createdAt', 'DESC')
      .skip(q.skip)
      .take(q.limit);
    const [rows, total] = await qb.getManyAndCount();
    return buildPaginatedResult(await this.withQuotes(rows), total, q.page, q.limit);
  }

  /** Menü rozeti: yeni (görülmemiş) talepler, bekleyen bağ istekleri ve okunmamış teklif yanıtları. */
  async summary(): Promise<{
    newRequests: number;
    linkRequests: number;
    total: number;
    /** Vitrinden gelen, henüz açılmamış istekler (uygulama içi bildirim). */
    showcase: { count: number; latest: { id: string; title: string; at: Date } | null };
  }> {
    const shopId = ShopContext.requireShopId();
    const newRequests = await this.requests.count({ where: { status: 'new' } });
    const [{ n }] = await this.dataSource.query(
      `SELECT COUNT(*)::int AS n FROM customer_account_links WHERE shop_id = $1 AND status = 'requested' AND deleted_at IS NULL`,
      [shopId],
    );
    const [rows, count] = await this.requests.findAndCount({
      select: { id: true, title: true, createdAt: true },
      where: { status: 'new', source: 'showcase' },
      order: { createdAt: 'DESC' },
      take: 1,
    });
    const latest = rows[0] ? { id: rows[0].id, title: rows[0].title, at: rows[0].createdAt } : null;
    return { newRequests, linkRequests: n, total: newRequests + n, showcase: { count, latest } };
  }

  /** Talep ayrıntısı; ilk açılışta "görüldü" işaretlenir (müşteri panelinde görünür). */
  async get(id: string) {
    const req = await this.find(id);
    if (req.status === 'new') {
      req.status = 'seen';
      req.seenAt = new Date();
      // Koşullu: müşteri bu arada iptal ettiyse talep yeniden açılmaz.
      const res = await this.requests.update({ id: req.id, status: 'new' }, { status: 'seen', seenAt: req.seenAt });
      if (!res.affected) Object.assign(req, await this.find(id));
    }
    const attachments: Record<string, unknown>[] = await this.dataSource.query(
      `SELECT id, file_name, mime_type, size_bytes, created_at FROM quote_request_attachments
        WHERE request_id = $1 AND shop_id = $2 AND deleted_at IS NULL ORDER BY created_at`,
      [req.id, req.shopId],
    );
    const [view] = await this.withQuotes([req]);
    return {
      ...view,
      attachments: attachments.map((a) => ({
        id: String(a.id),
        fileName: utf8Name(String(a.file_name)),
        mimeType: String(a.mime_type),
        size: Number(a.size_bytes),
        createdAt: a.created_at as Date,
      })),
      // Aynı telefonla bu işletmede kayıtlı müşteriler (teklife çevirirken eşleşir).
      matches: await this.phoneMatches(req.contactPhone),
    };
  }

  async attachmentFile(requestId: string, attachmentId: string) {
    const shopId = ShopContext.requireShopId();
    const rows: { file_name: string; mime_type: string; data: Buffer }[] = await this.dataSource.query(
      `SELECT file_name, mime_type, data FROM quote_request_attachments
        WHERE id = $1 AND request_id = $2 AND shop_id = $3 AND deleted_at IS NULL`,
      [attachmentId, requestId, shopId],
    );
    if (!rows.length) throw new NotFoundException('Dosya bulunamadı.');
    return { fileName: utf8Name(rows[0].file_name), mimeType: rows[0].mime_type, data: await openFile(rows[0].data) };
  }

  async decline(id: string, reason: string | null | undefined) {
    const req = await this.find(id);
    const res = await this.dataSource.query(
      `UPDATE quote_requests SET status = 'declined', decline_reason = $3, decided_at = now(), updated_at = now()
        WHERE id = $1 AND shop_id = $2 AND ${answerableSql('$4')} RETURNING id`,
      [req.id, req.shopId, reason ?? null, OPEN_REQUEST_STATUSES],
    );
    if (!affectedRows(res)) throw new ConflictException('Bu talep zaten yanıtlanmış.');
    return this.get(id);
  }

  /**
   * Talebi teklif taslağına çevirir (tek tık): müşteri kaydı telefonla eşleşir (seçilmediyse ilk eşleşen),
   * yoksa talepteki bilgilerle açılır; taslakta talebi anlatan tek bir serbest kalem olur (fiyat 0), vitrinden
   * gelen istekte seçilen hizmetin satırı.
   * İşletme fiyatı yazıp teklifi "gönderildi" yapınca müşteri panelinde görünür.
   */
  async convert(id: string, userId: string, customerId?: string) {
    const req = await this.find(id);
    // Talep "çevriliyor" olarak kilitlenir: çift tıklamada iki teklif açılmasın.
    const claimed = await this.dataSource.query(
      `UPDATE quote_requests SET status = 'converting', updated_at = now()
        WHERE id = $1 AND shop_id = $2 AND ${answerableSql('$3')} RETURNING id`,
      [req.id, req.shopId, OPEN_REQUEST_STATUSES],
    );
    if (!affectedRows(claimed)) throw new ConflictException('Bu talep zaten yanıtlanmış ya da çevriliyor.');
    try {
      let customer: Customer | null = null;
      let created = false;
      if (customerId) {
        customer = await this.customers.findOne(customerId); // başka dükkânınki 404
      } else {
        const [match] = await this.phoneMatches(req.contactPhone);
        if (match) customer = await this.customers.findOne(match.id);
      }
      if (!customer) {
        customer = await this.customers.create({
          name: req.companyName || req.contactName,
          companyName: req.companyName ?? undefined,
          phone: req.contactPhone,
          email: req.contactEmail || undefined,
          address: [req.district, req.province].filter(Boolean).join(' / ') || undefined,
          taxNumber: req.shareBilling ? req.taxId ?? undefined : undefined,
        });
        created = true;
      }
      const lines = [
        req.description,
        req.materialPreference ? `Malzeme tercihi: ${req.materialPreference}` : null,
        req.neededBy ? `İstenen teslim: ${req.neededBy}` : null,
      ].filter(Boolean);
      const quote = await this.quotes.create(
        {
          buyerCustomerId: customer.id,
          note: `${req.source === 'showcase' ? 'Vitrinden gelen istekten' : 'Müşteri talebinden'} (${req.title}).`,
          items: [
            (await this.showcaseLine(req)) ?? {
              lineKind: QuoteLineKind.PROCESSING,
              itemName: req.title,
              description: lines.join('\n').slice(0, 1000),
              quantity: req.quantity || 1,
              unitPrice: 0,
              billingUnit: MeasurementType.PIECE,
              widthMm: num(req.widthMm) ?? undefined,
              heightMm: num(req.heightMm) ?? undefined,
            },
          ],
        },
        userId,
      );
      await this.requests.update(req.id, {
        status: 'quoted',
        decidedAt: new Date(),
        quoteId: quote.id,
        customerId: customer.id,
      });
      return { requestId: req.id, quoteId: quote.id, quoteNo: quote.quoteNo, customerId: customer.id, customerCreated: created };
    } catch (err) {
      // Yarım kalmasın: talep yeniden çevrilebilir.
      await this.dataSource.query(`UPDATE quote_requests SET status = 'seen', updated_at = now() WHERE id = $1 AND status = 'converting'`, [
        req.id,
      ]);
      throw err;
    }
  }

  /**
   * Vitrinden gelen isteğin hizmet satırı: seçilen hizmet, ölçü ve miktar; fiyat BUGÜNKÜ kademeden (kişinin gördüğü
   * tahmin talepte durur). Ölçü yazılmadıysa ya da kademe yoksa fiyat boş kalır. Hizmet silindiyse null (serbest satır).
   */
  private async showcaseLine(req: QuoteRequest): Promise<QuoteItemDto | null> {
    const p = req.showcasePick;
    if (!p) return null;
    const found = await this.services.resolveLine(p.typeId, null, p.measure).catch((err) => {
      if (err instanceof NotFoundException) return null;
      throw err;
    });
    if (!found) return null;
    const unmeasured = !!p.measureLabel && p.measure == null;
    const tier = unmeasured ? null : found.tier;
    // Teklif formu ana para biriminde çalışır: dövizli kademe çevrilir, kur yoksa fiyatı işletme yazar.
    const price = tier
      ? await this.currency.convert(Number(tier.price), tier.currency, this.currency.baseCurrency).then((c) => c.amount, () => 0)
      : 0;
    const noteAt = `\n${req.description}`.indexOf('\nNot: ');
    return {
      lineKind: QuoteLineKind.SERVICE,
      serviceTypeId: p.typeId,
      ...(tier ? { serviceTierId: tier.id } : {}),
      ...(unmeasured ? { itemName: found.type.name } : {}),
      ...(p.measure != null ? { measureValue: p.measure } : {}),
      quantity: p.quantity,
      unitPrice: price,
      ...(noteAt >= 0 ? { description: req.description.slice(noteAt + 5).slice(0, 1000) } : {}),
    };
  }

  /** Müşterilerin bu işletmenin tekliflerine verdiği son yanıtlar (onay, ret, revizyon). */
  async activity(limit = 30) {
    const shopId = ShopContext.requireShopId();
    const rows: Record<string, unknown>[] = await this.dataSource.query(
      `SELECT a.id, a.action, a.note, a.created_at, q.id AS quote_id, q.quote_no, q.status AS quote_status,
              c.name AS customer_name
         FROM customer_quote_actions a
         JOIN quotes q ON q.id = a.quote_id AND q.shop_id = a.shop_id AND q.deleted_at IS NULL
         LEFT JOIN customers c ON c.id = q.buyer_customer_id AND c.shop_id = q.shop_id
        WHERE a.shop_id = $1 AND a.deleted_at IS NULL
        ORDER BY a.created_at DESC LIMIT $2`,
      [shopId, Math.min(Math.max(limit, 1), 100)],
    );
    return rows.map((r) => ({
      id: String(r.id),
      action: r.action as string,
      note: (r.note as string) ?? null,
      at: r.created_at as Date,
      quote: { id: String(r.quote_id), quoteNo: String(r.quote_no), status: r.quote_status as string },
      customerName: (r.customer_name as string) ?? null,
    }));
  }

  // ── Hesap bağları ──────────────────────────────────────────────────

  /** Bu işletmenin bağları: bekleyen istekler (eşleşme önerileriyle), etkin bağlar, açık davetler. */
  async links() {
    const shopId = ShopContext.requireShopId();
    const rows: Record<string, unknown>[] = await this.dataSource.query(
      `SELECT l.id, l.status, l.initiated_by, l.created_at, l.decided_at, l.request_note, l.invite_expires_at, l.show_materials,
              l.customer_id, c.name AS customer_name, c.phone AS customer_phone,
              a.full_name, a.company_name, a.phone AS account_phone, a.phone_verified_at, a.province, a.district
         FROM customer_account_links l
         LEFT JOIN customers c ON c.id = l.customer_id AND c.shop_id = l.shop_id
         LEFT JOIN customer_accounts a ON a.id = l.account_id AND l.status IN ('requested', 'active')
        WHERE l.shop_id = $1 AND l.deleted_at IS NULL
          AND (l.status IN ('requested', 'active') OR (l.status = 'invited' AND l.invite_expires_at > now()))
        ORDER BY (l.status = 'requested') DESC, l.created_at DESC`,
      [shopId],
    );
    const out = [];
    for (const r of rows) {
      out.push({
        id: String(r.id),
        status: r.status as string,
        initiatedBy: r.initiated_by as string,
        createdAt: r.created_at as Date,
        decidedAt: (r.decided_at as Date) ?? null,
        note: (r.request_note as string) ?? null,
        inviteExpiresAt: (r.invite_expires_at as Date) ?? null,
        showMaterials: r.show_materials === true,
        customer: r.customer_id ? { id: String(r.customer_id), name: String(r.customer_name ?? ''), phone: (r.customer_phone as string) ?? null } : null,
        // Hesap bilgisi yalnız bağlanmak isteyen ya da bağlı hesapta (müşteri kendisi başlattı/kabul etti).
        account:
          r.status === 'requested' || r.status === 'active'
            ? {
                fullName: (r.full_name as string) ?? '',
                companyName: (r.company_name as string) ?? null,
                phone: (r.account_phone as string) ?? null,
                phoneVerified: !!r.phone_verified_at,
                province: (r.province as string) ?? null,
                district: (r.district as string) ?? null,
              }
            : null,
        suggestions: r.status === 'requested' ? await this.phoneMatches(r.account_phone as string) : [],
      });
    }
    return out;
  }

  /**
   * Müşteri kaydı için davet kodu üretir (7 gün geçerli, tek kullanımlık). İşletme kodu müşteriye kendisi
   * iletir (telefon, WhatsApp); müşteri panelinde girince bağ kurulur. Hesap var mı yok mu işletmeye
   * söylenmez (hesap taraması olmasın). Aynı kayıt için eski açık davet iptal edilir.
   */
  async invite(customerId: string, userId: string) {
    const shopId = ShopContext.requireShopId();
    const customer = await this.customers.findOne(customerId);
    if (customer.linkedShopId) throw new BadRequestException('İşletme carisi müşteri hesabına bağlanamaz.');
    const active = await this.dataSource.query(
      `SELECT 1 FROM customer_account_links WHERE shop_id = $1 AND customer_id = $2 AND status = 'active' AND deleted_at IS NULL`,
      [shopId, customerId],
    );
    if (active.length) throw new ConflictException('Bu müşteri kaydı zaten bir müşteri hesabına bağlı.');
    await this.dataSource.query(
      `UPDATE customer_account_links SET status = 'revoked', revoked_by = 'shop', invite_code_hash = NULL, updated_at = now()
        WHERE shop_id = $1 AND customer_id = $2 AND status = 'invited'`,
      [shopId, customerId],
    );
    const repo = this.dataSource.getRepository(CustomerAccountLink);
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = newInviteCode();
      const expires = new Date(Date.now() + INVITE_DAYS * 86_400_000);
      try {
        const link = await repo.save(
          repo.create({
            shopId,
            customerId,
            status: 'invited',
            initiatedBy: 'shop',
            inviteCodeHash: hashInviteCode(code),
            inviteExpiresAt: expires,
            decidedById: userId,
          }),
        );
        return { id: link.id, code, expiresAt: expires, customer: { id: customer.id, name: customer.name, phone: customer.phone ?? null } };
      } catch (err) {
        if ((err as { code?: string }).code !== '23505') throw err;
      }
    }
    throw new ConflictException('Davet kodu üretilemedi; tekrar deneyin.');
  }

  /** Müşterinin bağlanma isteğini, seçilen cari kaydıyla onaylar. */
  async approve(linkId: string, customerId: string, userId: string) {
    const shopId = ShopContext.requireShopId();
    await this.customers.findOne(customerId); // bu dükkânın kaydı mı?
    const taken = await this.dataSource.query(
      `SELECT 1 FROM customer_account_links WHERE shop_id = $1 AND customer_id = $2 AND status = 'active' AND deleted_at IS NULL`,
      [shopId, customerId],
    );
    if (taken.length) throw new ConflictException('Bu müşteri kaydı zaten başka bir müşteri hesabına bağlı.');
    try {
      const res = await this.dataSource.query(
        `UPDATE customer_account_links SET status = 'active', customer_id = $3, decided_at = now(), decided_by_id = $4,
                updated_at = now()
          WHERE id = $1 AND shop_id = $2 AND status = 'requested' AND deleted_at IS NULL RETURNING id`,
        [linkId, shopId, customerId, userId],
      );
      if (!affectedRows(res)) throw new NotFoundException('Bekleyen bağlanma isteği bulunamadı.');
      // Bu carinin açık daveti artık kullanılamaz.
      await this.dataSource.query(
        `UPDATE customer_account_links SET status = 'revoked', revoked_by = 'shop', invite_code_hash = NULL, updated_at = now()
          WHERE shop_id = $1 AND customer_id = $2 AND status = 'invited' AND deleted_at IS NULL`,
        [shopId, customerId],
      );
    } catch (err) {
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictException('Bu müşteri hesabı ya da kaydı zaten bağlı.');
      }
      throw err;
    }
    return { id: linkId, status: 'active' as const };
  }

  async declineLink(linkId: string, userId: string) {
    const shopId = ShopContext.requireShopId();
    const res = await this.dataSource.query(
      `UPDATE customer_account_links SET status = 'declined', decided_at = now(), decided_by_id = $3, updated_at = now()
        WHERE id = $1 AND shop_id = $2 AND status = 'requested' AND deleted_at IS NULL RETURNING id`,
      [linkId, shopId, userId],
    );
    if (!affectedRows(res)) throw new NotFoundException('Bekleyen bağlanma isteği bulunamadı.');
    return { id: linkId, status: 'declined' as const };
  }

  /** Bağlı müşterinin panelinde malzemesinin görünmesini açar ya da kapatır (yeni bağda kapalı başlar). */
  async showMaterials(linkId: string, show: boolean) {
    const res = await this.dataSource.query(
      `UPDATE customer_account_links SET show_materials = $3, updated_at = now()
        WHERE id = $1 AND shop_id = $2 AND status = 'active' AND deleted_at IS NULL RETURNING id`,
      [linkId, ShopContext.requireShopId(), show],
    );
    if (!affectedRows(res)) throw new NotFoundException('Bağ bulunamadı.');
    return { id: linkId, showMaterials: show };
  }

  /** Etkin bağı ya da açık daveti kaldırır: müşteri o andan sonra cariyi/siparişleri göremez. */
  async revoke(linkId: string) {
    const shopId = ShopContext.requireShopId();
    const res = await this.dataSource.query(
      `UPDATE customer_account_links SET status = 'revoked', revoked_by = 'shop', invite_code_hash = NULL, updated_at = now()
        WHERE id = $1 AND shop_id = $2 AND status IN ('active', 'invited') AND deleted_at IS NULL RETURNING id`,
      [linkId, shopId],
    );
    if (!affectedRows(res)) throw new NotFoundException('Bağ bulunamadı.');
    return { id: linkId, status: 'revoked' as const };
  }

  // ── yardımcılar ────────────────────────────────────────────────────

  private async find(id: string): Promise<QuoteRequest> {
    const req = await this.requests.findOne({ where: { id } });
    if (!req) throw new NotFoundException('Talep bulunamadı.');
    return req;
  }

  /** Bu dükkânda aynı telefonla kayıtlı (işletme carisi olmayan) müşteriler. */
  private async phoneMatches(phone: string | null | undefined): Promise<{ id: string; name: string; companyName: string | null }[]> {
    const norm = normalizePhone(phone);
    if (!norm) return [];
    const shopId = ShopContext.requireShopId();
    const rows: Record<string, unknown>[] = await this.dataSource.query(
      `SELECT id, name, company_name FROM customers
        WHERE shop_id = $1 AND phone_normalized = $2 AND deleted_at IS NULL AND linked_shop_id IS NULL
        ORDER BY is_active DESC, created_at LIMIT 5`,
      [shopId, norm],
    );
    return rows.map((r) => ({ id: String(r.id), name: String(r.name), companyName: (r.company_name as string) ?? null }));
  }

  private async withQuotes(rows: QuoteRequest[]) {
    const ids = rows.map((r) => r.quoteId).filter((x): x is string => !!x);
    const quotes: Record<string, unknown>[] = ids.length
      ? await this.dataSource.query(
          `SELECT id, quote_no, status, total, currency FROM quotes WHERE id = ANY($1::uuid[]) AND shop_id = $2 AND deleted_at IS NULL`,
          [ids, ShopContext.requireShopId()],
        )
      : [];
    const byId = new Map(quotes.map((q) => [String(q.id), q]));
    return rows.map((r) => this.view(r, r.quoteId ? byId.get(r.quoteId) : undefined));
  }

  private view(r: QuoteRequest, q?: Record<string, unknown>) {
    return {
      id: r.id,
      title: r.title,
      description: r.description,
      status: r.status,
      canAnswer:
        (OPEN_REQUEST_STATUSES as readonly string[]).includes(r.status) ||
        (r.status === 'quoted' && !q) ||
        (r.status === 'converting' && Date.now() - new Date(r.updatedAt).getTime() > STUCK_MINUTES * 60_000),
      source: r.source,
      pick: r.showcasePick ?? null,
      createdAt: r.createdAt,
      seenAt: r.seenAt ?? null,
      decidedAt: r.decidedAt ?? null,
      declineReason: r.declineReason ?? null,
      quantity: r.quantity,
      widthMm: num(r.widthMm),
      heightMm: num(r.heightMm),
      materialPreference: r.materialPreference ?? null,
      neededBy: r.neededBy ?? null,
      contact: {
        name: r.contactName,
        companyName: r.companyName ?? null,
        phone: r.contactPhone,
        email: r.contactEmail || null,
        province: r.province ?? null,
        district: r.district ?? null,
      },
      billing: r.shareBilling ? { taxId: r.taxId ?? null, taxOffice: r.taxOffice ?? null } : null,
      attachmentCount: r.attachmentCount,
      customerId: r.customerId ?? null,
      quote: q ? { id: String(q.id), quoteNo: String(q.quote_no), status: q.status as string, total: Number(q.total), currency: q.currency as string } : null,
    };
  }
}
