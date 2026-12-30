import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { validityPassed } from '../../../common/utils/tr-day.util';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { randomBytes } from 'crypto';
import { DataSource, Repository } from 'typeorm';
import { trDayEndOf, trDayStartOf } from '../../../common/utils/tr-day.util';
import { QuoteStatus } from '../../../common/enums/quote-status.enum';
import { ShopContext } from '../../../common/shop/shop-context';
import { ShopAccessService } from '../../shops/shop-access.service';
import { SettingsService } from '../../settings/settings.service';
import { isReplicaRole } from '../../sync/sync-role';
import { Quote } from '../entities/quote.entity';
import { QuoteTemplate } from '../entities/quote-template.entity';
import { SaveQuoteTemplateDto } from '../dto/quote-share.dto';
import { quoteLineMeasure } from '../quote-measure';
import { maskQuoteItem } from '../../../common/utils/doc-detail';
import { assertSeenRevision, quoteRevision } from '../quote-revision';
import { QuotesService } from './quotes.service';
import { lineMaterialName } from '../../materials/line-name';

export type PublicDecision = 'accepted' | 'rejected' | 'revision';

export const LOST_REASON_LABELS: Record<string, string> = {
  price: 'Fiyat yüksek',
  time: 'Teslim süresi',
  competitor: 'Rakibe gitti',
  no_need: 'İhtiyaç kalmadı',
  no_answer: 'Yanıt yok',
  other: 'Diğer',
};

const num = (v: unknown) => Number(v ?? 0) || 0;

/** Yanıtsız gönderilmiş teklifin hatırlatma eşikleri (gün). */
export const REMIND_AFTER_DAYS = [3, 7];

/**
 * Hangi hatırlatma eşiği şimdi dolmuş ve henüz hatırlatılmamış? (gönderim ve son hatırlatma anına göre)
 * Dönüş: dolan en büyük eşik (gün) ya da null.
 */
export function dueReminder(sentAt: Date, remindedAt: Date | null, now = Date.now()): number | null {
  const age = (now - sentAt.getTime()) / 86_400_000;
  const done = remindedAt ? (remindedAt.getTime() - sentAt.getTime()) / 86_400_000 : -1;
  const due = REMIND_AFTER_DAYS.filter((d) => age >= d && done < d);
  return due.length ? Math.max(...due) : null;
}

/**
 * Teklifin bağlantıyla paylaşımı ve müşterinin hesap açmadan online yanıtı; yanıtsız teklif
 * hatırlatmaları, kaybedilen teklif istatistikleri ve hazır teklif şablonları.
 */
@Injectable()
export class QuoteShareService {
  private readonly logger = new Logger(QuoteShareService.name);

  constructor(
    @InjectRepository(Quote) private readonly quotesRepo: Repository<Quote>,
    @InjectRepository(QuoteTemplate) private readonly templatesRepo: Repository<QuoteTemplate>,
    private readonly quotes: QuotesService,
    private readonly settings: SettingsService,
    private readonly shops: ShopAccessService,
    private readonly events: EventEmitter2,
    private readonly ds: DataSource,
  ) {}

  // ── Paylaşım ──────────────────────────────────────────────────────

  /**
   * Teklif için herkese açık bağlantı jetonu üretir (varsa aynısı döner). Taslak teklif "gönderildi" olur.
   * Kabul edilmiş/dönüştürülmüş teklif de paylaşılabilir (müşteri yalnız görür).
   */
  async share(id: string, userId: string): Promise<{ token: string; quoteNo: string; status: QuoteStatus }> {
    const quote = await this.quotes.findOne(id);
    if (quote.status === QuoteStatus.REJECTED) {
      throw new BadRequestException('Reddedilmiş teklif paylaşılamaz; önce durumunu değiştirin.');
    }
    const row = await this.quotesRepo
      .createQueryBuilder('q')
      .select(['q.id', 'q.shareToken'])
      .addSelect('q.shareToken')
      .where('q.id = :id', { id })
      .getOne();
    const token = row?.shareToken || (await this.newToken());
    await this.quotesRepo.update(id, {
      shareToken: token,
      sharedById: userId,
      sharedAt: quote.sharedAt ?? ShopContext.now(),
      sentAt: quote.sentAt ?? ShopContext.now(),
    });
    // Yalnız taslak "gönderildi" olur; bu sırada kabul edilen/dönüştürülen teklifin durumu geri yazılmaz.
    if (quote.status !== QuoteStatus.DRAFT) return { token, quoteNo: quote.quoteNo, status: quote.status };
    await this.quotesRepo.update({ id, status: QuoteStatus.DRAFT }, { status: QuoteStatus.SENT });
    return { token, quoteNo: quote.quoteNo, status: QuoteStatus.SENT };
  }

  /** Bağlantıyı iptal eder (eski bağlantı artık açılmaz). */
  async unshare(id: string): Promise<void> {
    await this.quotes.findOne(id);
    await this.quotesRepo.update(id, { shareToken: null });
  }

  /** Müşteriyi telefonla/WhatsApp'la hatırlattığını kaydeder (rozet ve otomatik hatırlatma için). */
  async markReminded(id: string): Promise<Quote> {
    await this.quotes.findOne(id);
    await this.writeReminded(id, ShopContext.now());
    return this.quotes.findOne(id);
  }

  /**
   * Hatırlatma anını yazar, `updated_at`'e dokunmaz: bağlantısız gönderilen teklifte gönderim anı odur. Dokunulursa
   * sayaç her hatırlatmada baştan başlıyor, 3. gün uyarısı her 3 günde bir yineleniyor, 7. gün uyarısı hiç gelmiyordu.
   */
  private async writeReminded(id: string, at: Date): Promise<void> {
    await this.quotesRepo.update(id, { remindedAt: at, updatedAt: () => 'updated_at' });
  }

  /** Yerel sunucuda üretilip müşteriye gönderilen bağlantı, işlem merkeze aktarılınca da aynı kalır. */
  private async newToken(): Promise<string> {
    const [kept] = ShopContext.takeKept('quotes.share_token', 1);
    const usable =
      !!kept &&
      /^[a-f0-9]{48}$/.test(kept) &&
      !(await ShopContext.unscoped(() => this.quotesRepo.exist({ where: { shareToken: kept }, withDeleted: true })));
    const token = usable ? kept : randomBytes(24).toString('hex');
    ShopContext.noteKept('quotes.share_token', [token]);
    return token;
  }

  private async resolve(token: string): Promise<Quote> {
    if (!/^[a-f0-9]{48}$/.test(token)) throw new NotFoundException('Teklif bağlantısı geçersiz.');
    const quote = await ShopContext.unscoped(() =>
      this.quotesRepo.findOne({ where: { shareToken: token }, withDeleted: false }),
    );
    if (!quote) throw new NotFoundException('Teklif bağlantısı geçersiz veya iptal edilmiş.');
    const shop: { ok: boolean }[] = await this.ds.query(
      `SELECT (is_active AND status = 'active' AND deleted_at IS NULL) AS ok FROM shops WHERE id = $1`,
      [quote.shopId],
    );
    if (!shop[0]?.ok) throw new NotFoundException('Teklif bağlantısı geçersiz veya iptal edilmiş.');
    ShopContext.enter(quote.shopId);
    return quote;
  }

  /** Müşterinin gördüğü teklif: yalnız müşteriye yazılan bilgiler (iç kimlik, sahiplik, maliyet yok). */
  async publicView(token: string) {
    const q = await this.resolve(token);
    if (!q.customerViewedAt) {
      await this.quotesRepo.update(q.id, { customerViewedAt: ShopContext.now() });
    }
    const full = await this.quotes.findOne(q.id);
    const business = await this.settings.getBusiness();
    const expired = validityPassed(full.validUntil);
    const view = {
      business: { name: business.name, phone: business.phone ?? null, address: business.address ?? null },
      quoteNo: full.quoteNo,
      status: full.status,
      date: full.quoteDate ?? full.createdAt,
      validUntil: full.validUntil ?? null,
      expired,
      currency: full.currency,
      customerName: full.buyerCustomer?.name ?? null,
      note: full.note ?? null,
      subtotal: num(full.subtotal),
      discountAmount: num(full.discountAmount),
      discountLabel: full.discountLabel ?? null,
      vatTotal: num(full.vatTotal),
      total: num(full.total),
      items: [...full.items]
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
        .map((i) => ({
          name: lineMaterialName(i, 'Kalem'),
          description: i.description ?? null,
          kind: i.lineKind,
          quantity: num(i.quantity),
          unit: i.billingUnit ?? null,
          measure: quoteLineMeasure(i),
          widthMm: i.widthMm != null ? num(i.widthMm) : null,
          heightMm: i.heightMm != null ? num(i.heightMm) : null,
          // Tabaka çizimi için stoktaki tabakanın ebadı (işe dönüşmüşse kesimden önceki ölçü).
          sheetWidthMm: i.plate && i.billingUnit === 'area' ? num(i.sheetWidthMm ?? i.plate.widthMm) || null : null,
          sheetHeightMm: i.plate && i.billingUnit === 'area' ? num(i.sheetHeightMm ?? i.plate.heightMm) || null : null,
          unitPrice: num(i.unitPrice),
          lineTotal: num(i.lineTotal),
          // Yalnız kimlik numarası: formül, sabit ve girdiler müşteriye gitmez.
          strategyCode: i.strategy?.code ?? null,
        })),
      decision: full.customerDecision ?? null,
      decisionNote: full.customerDecisionNote ?? null,
      decidedAt: full.customerDecidedAt ?? null,
      canRespond: full.status === QuoteStatus.SENT && !expired,
    };
    // İz, gizlenmemiş hâlden alınır: ayar değişince müşterinin yanıtı geri çevrilmesin.
    const detail = (await this.settings.getDisplay()).quoteDetail;
    return { ...view, items: view.items.map((i) => maskQuoteItem(i, detail)), revision: quoteRevision(view) };
  }

  /**
   * Müşterinin bağlantıdan yanıtı. Onayda teklif kabul edilir ve bağlantıyı paylaşan kullanıcı adına
   * satış/kuyruğa dönüştürülür (dönüşüm olmazsa teklif kabul edilmiş kalır, işletmeye bildirilir).
   */
  async decide(token: string, decision: PublicDecision, note?: string, name?: string, seen?: string) {
    const q = await this.resolve(token);
    const view = await this.publicView(token);
    if (q.status !== QuoteStatus.SENT) {
      throw new ConflictException('Bu teklif artık yanıt beklemiyor (onaylanmış, reddedilmiş ya da işletme geri almış).');
    }
    if (decision !== 'revision' && view.expired) {
      throw new ConflictException('Teklifin geçerlilik süresi dolmuş. İşletmeden güncel teklif isteyin (değişiklik iste).');
    }
    const who = name?.trim() || view.customerName || 'Müşteri';
    const cleanNote = note?.trim() || null;
    const record = {
      customerDecision: decision,
      customerDecisionNote: [cleanNote, name?.trim() ? `(${name.trim()})` : null].filter(Boolean).join(' ') || null,
      customerDecidedAt: ShopContext.now(),
    };
    const log = { at: record.customerDecidedAt.toISOString(), decision, note: cleanNote, name: name?.trim() || null };
    const answer = { record, log, guard: async () => assertSeenRevision(seen, (await this.publicView(token)).revision) };

    let converted = false;
    if (decision === 'accepted') {
      await this.quotes.setStatus(q.id, QuoteStatus.ACCEPTED, undefined, answer);
      if (q.sharedById) {
        try {
          await this.quotes.convert(q.id, q.sharedById, {});
          converted = true;
        } catch (err) {
          this.logger.warn(`Online onaylanan ${q.quoteNo} dönüştürülemedi: ${(err as Error).message}`);
        }
      }
    } else if (decision === 'rejected') {
      await this.quotes.setStatus(q.id, QuoteStatus.REJECTED, { lostReason: 'other', lostNote: cleanNote ?? 'Müşteri bağlantıdan reddetti' }, answer);
    } else {
      await this.quotes.addRevisionRequest(q.id, log, record);
    }

    const label =
      decision === 'accepted'
        ? converted
          ? 'onayladı — satış/kuyruğa aktarıldı'
          : 'onayladı — dönüştürmeyi tekliflerden yapın'
        : decision === 'rejected'
          ? 'reddetti'
          : 'için değişiklik istedi';
    this.events.emit('customer-portal.activity', {
      shopId: q.shopId,
      subject: decision === 'accepted' ? 'Teklif online onaylandı' : decision === 'rejected' ? 'Teklif reddedildi' : 'Teklifte değişiklik istendi',
      body: `${who}, ${q.quoteNo} teklifini bağlantıdan ${label}.${cleanNote ? ` Not: ${cleanNote}` : ''}`,
      relatedId: q.id,
    });
    return this.publicView(token);
  }

  // ── Hatırlatma (işletmeye: yanıtsız teklifler) ───────────────────

  @Cron('20 9 * * *', { timeZone: process.env.SUBSCRIPTION_REMINDER_TZ || 'Europe/Istanbul' })
  async reminderSweep(): Promise<void> {
    if (isReplicaRole() || process.env.NODE_ENV === 'test') return;
    await this.shops.forEachShop('Teklif hatırlatması', async () => void (await this.remindDue()));
  }

  /** Bu dükkânda 3 ve 7 günü dolan yanıtsız (gönderilmiş) teklifleri işletmeye bildirir. */
  async remindDue(now = Date.now()): Promise<number> {
    const shopId = ShopContext.requireShopId();
    const rows: { id: string; quote_no: string; sent_at: Date; reminded_at: Date | null; name: string | null; total: string }[] =
      await this.ds.query(
        `SELECT q.id, q.quote_no, COALESCE(q.shared_at, q.updated_at) AS sent_at, q.reminded_at, c.name, q.total
           FROM quotes q LEFT JOIN customers c ON c.id = q.buyer_customer_id
          WHERE q.shop_id = $1 AND q.deleted_at IS NULL AND q.status = 'sent'`,
        [shopId],
      );
    let n = 0;
    for (const r of rows) {
      const due = dueReminder(new Date(r.sent_at), r.reminded_at ? new Date(r.reminded_at) : null, now);
      if (!due) continue;
      await this.writeReminded(r.id, new Date(now));
      this.events.emit('customer-portal.activity', {
        shopId,
        subject: `Teklif ${due} gündür yanıtsız`,
        body: `${r.quote_no} (${r.name ?? 'müşteri'}, ${num(r.total).toFixed(2)}) ${due} gündür yanıt bekliyor. Müşteriyi arayın ya da tekliflerden "Hatırlat" ile WhatsApp'tan yazın.`,
        relatedId: r.id,
      });
      n++;
    }
    return n;
  }

  // ── Dönüşüm istatistiği ──────────────────────────────────────────

  async stats(from?: string, to?: string) {
    const shopId = ShopContext.requireShopId();
    const f = from ? trDayStartOf(from) : new Date(Date.now() - 90 * 86_400_000);
    const t = to ? trDayEndOf(to) : new Date();
    const rows: { status: string; lost_reason: string | null; n: string; total: string; avg_days: string | null }[] = await this.ds.query(
      `SELECT q.status, q.lost_reason, COUNT(*) AS n, COALESCE(SUM(q.base_total), 0) AS total,
              AVG(EXTRACT(EPOCH FROM (COALESCE(q.accepted_at, q.converted_at) - COALESCE(q.shared_at, q.created_at))) / 86400)
                FILTER (WHERE q.status IN ('accepted', 'converted')) AS avg_days
         FROM quotes q
        WHERE q.shop_id = $1 AND q.deleted_at IS NULL
          AND COALESCE(q.quote_date, q.created_at) BETWEEN $2 AND $3
        GROUP BY q.status, q.lost_reason`,
      [shopId, f, t],
    );
    const by = (st: string[]) => rows.filter((r) => st.includes(r.status));
    const sum = (rs: typeof rows, k: 'n' | 'total') => rs.reduce((s, r) => s + num(r[k]), 0);
    const won = by(['accepted', 'converted']);
    const lost = by(['rejected']);
    const open = by(['draft', 'sent']);
    const decided = sum(won, 'n') + sum(lost, 'n');
    const reasons = new Map<string, number>();
    for (const r of lost) reasons.set(r.lost_reason ?? 'unknown', (reasons.get(r.lost_reason ?? 'unknown') ?? 0) + num(r.n));
    const avgRows = won.filter((r) => r.avg_days != null);
    return {
      from: f.toISOString(),
      to: t.toISOString(),
      total: sum(rows, 'n'),
      won: { count: sum(won, 'n'), amount: sum(won, 'total') },
      lost: { count: sum(lost, 'n'), amount: sum(lost, 'total') },
      open: { count: sum(open, 'n'), amount: sum(open, 'total') },
      conversionRate: decided ? Math.round((sum(won, 'n') / decided) * 1000) / 10 : null,
      avgDaysToAccept: avgRows.length ? Math.round((avgRows.reduce((s, r) => s + num(r.avg_days), 0) / avgRows.length) * 10) / 10 : null,
      lostReasons: [...reasons.entries()]
        .map(([reason, count]) => ({ reason, label: LOST_REASON_LABELS[reason] ?? 'Belirtilmedi', count }))
        .sort((a, b) => b.count - a.count),
    };
  }

  // ── Şablonlar ────────────────────────────────────────────────────

  listTemplates(): Promise<QuoteTemplate[]> {
    return this.templatesRepo.find({ order: { usageCount: 'DESC', name: 'ASC' } });
  }

  async saveTemplate(dto: SaveQuoteTemplateDto, id?: string): Promise<QuoteTemplate> {
    if (!dto.items?.length) throw new BadRequestException('Şablonda en az bir kalem olmalı.');
    // Yalnız formun kalem alanları saklanır (iç kimlik/tarih/stok bilgisi şablona girmez).
    const KEEP = [
      'lineKind', 'plateId', 'itemName', 'description', 'quantity', 'unitPrice', 'billingUnit', 'widthMm', 'heightMm',
      'lengthMeters', 'durationMinutes', 'serviceTypeId', 'serviceTierId', 'measureValue', 'templateId', 'nameAuto', 'minimumMode',
      'consumeWhole', 'vatRate', 'withholdingTenths', 'commissionPercent',
    ];
    const items = dto.items.map((it) => Object.fromEntries(Object.entries(it).filter(([k, v]) => KEEP.includes(k) && v != null)));
    const row = id ? await this.templatesRepo.findOne({ where: { id } }) : this.templatesRepo.create({ usageCount: 0 });
    if (!row) throw new NotFoundException('Şablon bulunamadı.');
    Object.assign(row, { name: dto.name.trim(), description: dto.description?.trim() || null, note: dto.note?.trim() || null, items });
    return this.templatesRepo.save(row);
  }

  async useTemplate(id: string): Promise<QuoteTemplate> {
    const row = await this.templatesRepo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Şablon bulunamadı.');
    await this.templatesRepo.increment({ id }, 'usageCount', 1);
    return row;
  }

  async deleteTemplate(id: string): Promise<void> {
    const row = await this.templatesRepo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Şablon bulunamadı.');
    await this.templatesRepo.softRemove(row);
  }
}
