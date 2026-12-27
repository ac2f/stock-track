import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ShopContext } from '../../../common/shop/shop-context';
import { AuditService } from '../../audit/audit.service';
import { LimitsService } from '../../licensing/limits.service';
import { MailService } from '../../identity/mail/mail.service';
import { open, seal } from '../../identity/secret-box';
import { SettingsService } from '../../settings/settings.service';
import { isReplicaRole } from '../../sync/sync-role';
import { WhatsappChannel } from '../channels/whatsapp.channel';
import { sendWhatsapp, TEMPLATE_LANG_RE, TEMPLATE_NAME_RE, WhatsappCreds, WhatsappPayload } from '../channels/whatsapp-cloud';
import { CustomerNoticeLog } from './customer-notice-log.entity';
import { CustomerNoticeSetting } from './customer-notice-setting.entity';
import { ShopWhatsappConfig } from './shop-whatsapp-config.entity';
import {
  CustomerNoticeType,
  isNoticeChannel,
  isNoticeType,
  NoticeChannel,
  NOTICE_TYPE_INFO,
  NOTICE_TYPES,
  SKIP_REASONS,
  SkipReason,
  TEMPLATE_VARS,
  TEMPLATE_VAR_HINTS,
  TemplateValues,
} from './customer-notice.types';
import {
  canSendFreeText,
  decideChannel,
  encKey,
  fillTemplate,
  formatDateTr,
  formatMoney,
  idempotencyKey,
  isDeliveredStage,
  jobCode,
  maskRecipient,
  MAX_ATTEMPTS,
  nextRetryDelayMs,
  signUnsubscribe,
  toE164,
  UnsubTarget,
  validEmail,
  validateTemplate,
  verifyUnsubscribe,
} from './customer-notice.util';

/** Bir olayın müşteri bildirimine dönüşmüş hali (dinleyiciler ve zamanlayıcılar üretir). */
export interface NoticeEvent {
  type: CustomerNoticeType;
  customerId: string;
  /** Olay kimliği: aynı (tür, kanal, müşteri, olay) bir kez gönderilir. */
  eventKey: string;
  relatedType?: string;
  relatedId?: string;
  /** Şablon değerleri; musteri, isletme ve takip_linki sistem tarafından doldurulur. */
  values: Pick<TemplateValues, 'is_no' | 'durum' | 'tarih' | 'tutar'>;
}

interface CustomerRow {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  notify_email: boolean;
  notify_whatsapp: boolean;
  whatsapp_session_until: Date | null;
  is_active: boolean;
  anonymized_at: Date | null;
  portal_token: string | null;
}

interface ShopRow {
  id: string;
  name: string;
  email: string | null;
}

/** Günlükte gösterilecek bir satır (alıcı zaten maskeli). */
export interface NoticeLogView {
  id: string;
  type: string;
  typeLabel: string;
  channel: string;
  recipient: string | null;
  status: string;
  error: string | null;
  attempts: number;
  isTest: boolean;
  createdAt: Date;
  sentAt: Date | null;
}

const TEST_PER_HOUR = 5;

/** Müşterinin okuyacağı teklif durumu ({durum} alanı); işe dönüşen teklif müşteri için kabul edilmiştir. */
const QUOTE_STATUS_TEXT: Record<string, string> = {
  draft: 'Taslak',
  sent: 'Gönderildi',
  accepted: 'Kabul edildi',
  converted: 'Kabul edildi',
  rejected: 'Reddedildi',
  expired: 'Süresi doldu',
};

/**
 * Müşteriye iş durumu bildirimi (e-posta + WhatsApp). Akış: olay → {@link notify} (matris, vazgeçme, iletişim, kanal ve
 * günlük sınır denetimi) → günlük satırı (tekil anahtar) → arka planda {@link deliver} → başarısızsa üstel geri çekilmeyle
 * yeniden deneme (zamanlayıcı). Hiçbir adım çağıranı bozmaz: {@link notify} asla fırlatmaz.
 * Yerel sunucu (replika) göndermez; işlem merkeze aktarılınca orada tetiklenir.
 */
@Injectable()
export class CustomerNoticeService {
  private readonly logger = new Logger(CustomerNoticeService.name);
  private readonly secret: string;
  private readonly publicApi: string;

  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly mail: MailService,
    private readonly whatsapp: WhatsappChannel,
    private readonly settings: SettingsService,
    private readonly limits: LimitsService,
    private readonly audit: AuditService,
    config: ConfigService,
  ) {
    this.secret = process.env.NOTICE_ENC_KEY || process.env.TWO_FACTOR_ENC_KEY || config.get<string>('jwt.refreshSecret') || 'stocktrack';
    const port = config.get<number>('app.port') ?? 3000;
    const prefix = config.get<string>('app.globalPrefix') ?? 'api';
    // E-postadaki vazgeçme bağlantısının tabanı: PUBLIC_API_URL; yoksa arayüz adresi + /api/v1 (ters vekil); yoksa yerel.
    const appUrl = (process.env.APP_PUBLIC_URL ?? '').trim();
    this.publicApi = (process.env.PUBLIC_API_URL || (appUrl ? `${appUrl}/${prefix}/v1` : `http://localhost:${port}/${prefix}/v1`)).replace(/\/+$/, '');
  }

  /* ───────────── Kanal durumu ve kimlik ───────────── */

  private isProduction(): boolean {
    return process.env.NODE_ENV === 'production';
  }

  /** E-posta kullanılabilir mi: SMTP tanımlıysa evet; yoksa yalnız geliştirmede (LogMailer günlüğe yazar). */
  emailReady(): { ready: boolean; provider: 'smtp' | 'log' } {
    return { ready: this.mail.configured || !this.isProduction(), provider: this.mail.provider };
  }

  /** İşletmenin kendi WhatsApp kimliği (varsa) yoksa sistemin genel kimliği. */
  async waCreds(shopId: string): Promise<{ creds: WhatsappCreds; source: 'shop' | 'system' } | null> {
    const rows: { phone_number_id: string; token_enc: string }[] = await this.ds.query(
      `SELECT phone_number_id, token_enc FROM shop_whatsapp_configs WHERE shop_id = $1 AND deleted_at IS NULL LIMIT 1`,
      [shopId],
    );
    if (rows[0]) {
      const token = open(rows[0].token_enc, encKey(this.secret));
      // Anahtar değişmiş/bozuk kayıt: sessizce sistem kimliğine düşmek yerine "tanımsız" say (işletme yeniden girer).
      if (!token) return null;
      return { creds: { token, phoneNumberId: rows[0].phone_number_id, apiVersion: this.whatsapp.version }, source: 'shop' };
    }
    const sys = this.whatsapp.systemCreds();
    return sys ? { creds: sys, source: 'system' } : null;
  }

  /** Arayüz ve Platform için: kanallar hazır mı? Jeton asla dönmez. */
  async channelStatus(shopId: string) {
    const wa = await this.waCreds(shopId);
    const own: { phone_number_id: string; token_hint: string | null }[] = await this.ds.query(
      `SELECT phone_number_id, token_hint FROM shop_whatsapp_configs WHERE shop_id = $1 AND deleted_at IS NULL LIMIT 1`,
      [shopId],
    );
    return {
      email: this.emailReady(),
      whatsapp: {
        ready: !!wa,
        source: wa?.source ?? 'none',
        systemConfigured: !!this.whatsapp.systemCreds(),
        own: own[0] ? { phoneNumberId: own[0].phone_number_id, tokenSet: true, tokenHint: own[0].token_hint } : null,
      },
    };
  }

  /** Platform (sistem sahibi) görünümü: SMTP / WhatsApp yapılandırıldı mı. */
  platformStatus() {
    return {
      email: { configured: this.mail.configured, provider: this.mail.provider },
      whatsapp: { configured: !!this.whatsapp.systemCreds(), apiVersion: this.whatsapp.version },
      publicApiUrl: this.publicApi,
    };
  }

  async saveWhatsappConfig(dto: { phoneNumberId: string; token: string }): Promise<void> {
    const shopId = ShopContext.requireShopId();
    const phoneNumberId = dto.phoneNumberId.trim();
    const token = dto.token.trim();
    if (!/^\d{5,25}$/.test(phoneNumberId)) throw new BadRequestException('Numara kimliği (Phone Number ID) yalnız rakamlardan oluşur.');
    if (token.length < 20 || token.length > 700 || /\s/.test(token)) throw new BadRequestException('Erişim jetonu geçersiz görünüyor.');
    const enc = seal(token, encKey(this.secret));
    const hint = token.slice(-4);
    const existing: { id: string }[] = await this.ds.query(`SELECT id FROM shop_whatsapp_configs WHERE shop_id = $1 AND deleted_at IS NULL`, [shopId]);
    if (existing[0]) {
      await this.ds.query(
        `UPDATE shop_whatsapp_configs SET phone_number_id = $2, token_enc = $3, token_hint = $4, updated_at = now() WHERE id = $1 AND shop_id = $5`,
        [existing[0].id, phoneNumberId, enc, hint, shopId],
      );
    } else {
      await this.ds.getRepository(ShopWhatsappConfig).save({ phoneNumberId, tokenEnc: enc, tokenHint: hint });
    }
    // Denetim kaydına jeton YAZILMAZ.
    await this.audit.record({ action: 'update', entity: 'shop_whatsapp_configs', summary: 'WhatsApp Business kimliği güncellendi', changes: { phoneNumberId } });
  }

  async removeWhatsappConfig(): Promise<void> {
    const shopId = ShopContext.requireShopId();
    await this.ds.query(`UPDATE shop_whatsapp_configs SET deleted_at = now() WHERE shop_id = $1 AND deleted_at IS NULL`, [shopId]);
    await this.audit.record({ action: 'delete', entity: 'shop_whatsapp_configs', summary: 'WhatsApp Business kimliği kaldırıldı' });
  }

  /* ───────────── Matris ───────────── */

  async matrix() {
    const shopId = ShopContext.requireShopId();
    const rows = await this.ds.getRepository(CustomerNoticeSetting).find();
    const by = new Map(rows.map((r) => [`${r.type}:${r.channel}`, r]));
    const types = NOTICE_TYPES.map((t) => {
      const info = NOTICE_TYPE_INFO[t];
      const ch = (c: NoticeChannel) => {
        const r = by.get(`${t}:${c}`);
        return {
          enabled: r?.enabled ?? false,
          template: r?.template ?? null,
          subject: r?.subject ?? null,
          waTemplateName: r?.waTemplateName ?? null,
          waTemplateLang: r?.waTemplateLang ?? 'tr',
          waTemplateParams: r?.waTemplateParams ?? [],
        };
      };
      return {
        type: t,
        label: info.label,
        description: info.description,
        defaultSubject: info.subject,
        defaultBody: info.body,
        channels: { email: ch('email'), whatsapp: ch('whatsapp') },
      };
    });
    const [status, limit] = await Promise.all([this.channelStatus(shopId), this.dailyLimit(shopId)]);
    return {
      types,
      vars: TEMPLATE_VARS.map((v) => ({ key: v, hint: TEMPLATE_VAR_HINTS[v] })),
      channelStatus: status,
      dailyLimit: limit,
    };
  }

  async saveMatrix(items: MatrixItemInput[]): Promise<void> {
    for (const it of items) {
      if (!isNoticeType(it.type)) throw new BadRequestException(`Bilinmeyen bildirim türü: ${it.type}`);
      if (!isNoticeChannel(it.channel)) throw new BadRequestException(`Bilinmeyen kanal: ${it.channel}`);
      for (const [label, t] of [['Şablon', it.template], ['Konu', it.subject]] as const) {
        const problem = validateTemplate(t);
        if (problem) throw new BadRequestException(`${label}: ${problem}`);
      }
      if (it.subject && it.subject.length > 200) throw new BadRequestException('Konu en çok 200 karakter olabilir.');
      const name = it.waTemplateName?.trim() || null;
      if (name && !TEMPLATE_NAME_RE.test(name)) throw new BadRequestException('WhatsApp şablon adı küçük harf, rakam ve alt çizgi içermelidir.');
      const lang = it.waTemplateLang?.trim() || 'tr';
      if (!TEMPLATE_LANG_RE.test(lang)) throw new BadRequestException('WhatsApp şablon dili geçersiz (ör. tr, en, en_US).');
      const params = (it.waTemplateParams ?? []).map((p) => String(p));
      if (params.length > 10 || params.some((p) => !(TEMPLATE_VARS as readonly string[]).includes(p))) {
        throw new BadRequestException('WhatsApp şablon değişkenleri tanımlı değişkenlerden seçilmelidir (en çok 10).');
      }
    }
    await this.ds.transaction(async (m) => {
      const r = m.getRepository(CustomerNoticeSetting);
      for (const it of items) {
        const cur = await r.findOne({ where: { type: it.type, channel: it.channel } });
        const patch = {
          enabled: !!it.enabled,
          template: it.template?.trim() || null,
          subject: it.channel === 'email' ? it.subject?.trim() || null : null,
          waTemplateName: it.channel === 'whatsapp' ? it.waTemplateName?.trim() || null : null,
          waTemplateLang: it.waTemplateLang?.trim() || 'tr',
          waTemplateParams: it.channel === 'whatsapp' ? (it.waTemplateParams ?? []).map(String) : [],
        };
        if (cur) await r.update({ id: cur.id }, patch);
        else await r.save(r.create({ type: it.type, channel: it.channel, ...patch }));
      }
    });
    await this.audit.record({
      action: 'update',
      entity: 'customer_notice_settings',
      summary: `Müşteri bildirimi ayarları güncellendi (${items.length} satır)`,
      changes: items.map((i) => ({ type: i.type, channel: i.channel, enabled: !!i.enabled })),
    });
  }

  /* ───────────── Sınır ───────────── */

  async dailyLimit(shopId: string): Promise<{ limit: number | null; used: number }> {
    const root = await this.limits.rootOf(shopId);
    if (!root) return { limit: null, used: 0 };
    const [limits, usage] = await Promise.all([this.limits.limitsOf(root), this.limits.usageOf(root.id, ['notificationsPerDay'])]);
    return { limit: limits.notificationsPerDay, used: usage.notificationsPerDay };
  }

  /* ───────────── Üretim ───────────── */

  private async loadCustomer(shopId: string, id: string): Promise<CustomerRow | null> {
    const rows: CustomerRow[] = await this.ds.query(
      `SELECT id, name, email, phone, notify_email, notify_whatsapp, whatsapp_session_until, is_active, anonymized_at, portal_token
         FROM customers WHERE id = $1 AND shop_id = $2 AND deleted_at IS NULL`,
      [id, shopId],
    );
    return rows[0] ?? null;
  }

  private async loadShop(shopId: string): Promise<ShopRow | null> {
    const rows: ShopRow[] = await this.ds.query(`SELECT id, name, email FROM shops WHERE id = $1 AND deleted_at IS NULL`, [shopId]);
    return rows[0] ?? null;
  }

  /** Bağlı müşteri hesabı bu kanalı kapatmış mı? (hesap düzeyinde vazgeçme) */
  private async accountOptedOut(shopId: string, customerId: string): Promise<{ email: boolean; whatsapp: boolean }> {
    const rows: { no_email: boolean | null; no_wa: boolean | null }[] = await this.ds.query(
      `SELECT bool_or(NOT a.notify_email) AS no_email, bool_or(NOT a.notify_whatsapp) AS no_wa
         FROM customer_account_links l JOIN customer_accounts a ON a.id = l.account_id AND a.deleted_at IS NULL
        WHERE l.shop_id = $1 AND l.customer_id = $2 AND l.status = 'active' AND l.deleted_at IS NULL`,
      [shopId, customerId],
    );
    return { email: !!rows[0]?.no_email, whatsapp: !!rows[0]?.no_wa };
  }

  private async trackingLink(c: CustomerRow): Promise<string> {
    if (!c.portal_token) return '';
    const base = (await this.settings.getBusiness()).portalBaseUrl.replace(/\/+$/, '');
    return base ? `${base}/${c.portal_token}` : '';
  }

  private baseValues(shop: ShopRow, c: CustomerRow, link: string, v: NoticeEvent['values']): TemplateValues {
    return { musteri: c.name, isletme: shop.name, takip_linki: link, ...v };
  }

  /**
   * Olayı kanallara dağıtır. Dükkân bağlamı içinde çağrılır. ASLA fırlatmaz: iş akışı bildirim hatasıyla bozulmaz.
   */
  async notify(ev: NoticeEvent): Promise<void> {
    try {
      await this.notifyInner(ev);
    } catch (err) {
      this.logger.warn(`Müşteri bildirimi hazırlanamadı (${ev.type}): ${(err as Error).message}`);
    }
  }

  private async notifyInner(ev: NoticeEvent): Promise<void> {
    if (isReplicaRole()) return;
    const shopId = ShopContext.requireShopId();
    const settings = await this.ds.getRepository(CustomerNoticeSetting).find({ where: { type: ev.type } });
    const enabled = settings.filter((s) => s.enabled);
    if (!enabled.length) return; // öntanımlı: hepsi kapalı → hiçbir şey yazılmaz
    const [shop, customer] = await Promise.all([this.loadShop(shopId), this.loadCustomer(shopId, ev.customerId)]);
    if (!shop || !customer || !customer.is_active || customer.anonymized_at) return;
    const accOpt = await this.accountOptedOut(shopId, customer.id);
    const link = await this.trackingLink(customer);
    const values = this.baseValues(shop, customer, link, ev.values);
    const dl = await this.dailyLimit(shopId);
    let used = dl.used;
    const wa = enabled.some((s) => s.channel === 'whatsapp') ? await this.waCreds(shopId) : null;

    for (const s of enabled) {
      const channel = s.channel as NoticeChannel;
      if (!isNoticeChannel(channel)) continue;
      const rawContact = channel === 'email' ? customer.email : customer.phone;
      const contact = channel === 'email' ? validEmail(rawContact) : toE164(rawContact);
      const waSendable = channel === 'whatsapp' ? !!s.waTemplateName || canSendFreeText(customer.whatsapp_session_until) : undefined;
      const decision = decideChannel({
        enabled: true,
        channelReady: channel === 'email' ? this.emailReady().ready : !!wa,
        optedOut: channel === 'email' ? !customer.notify_email || accOpt.email : !customer.notify_whatsapp || accOpt.whatsapp,
        contact,
        contactPresent: !!(rawContact && rawContact.trim()),
        whatsappSendable: waSendable,
        limitReached: dl.limit !== null && used >= dl.limit,
      });
      if (!decision.send && !decision.log) continue;
      const info = NOTICE_TYPE_INFO[ev.type];
      const subject = fillTemplate(s.subject || info.subject, values);
      const body = fillTemplate(s.template || info.body, values);
      const status = decision.send ? 'pending' : 'skipped';
      const id = await this.insertLog({
        shopId,
        type: ev.type,
        channel,
        customerId: customer.id,
        recipientMasked: contact ? maskRecipient(channel, contact) : null,
        status,
        error: decision.send ? null : decision.reason ?? null,
        // 'pending' satırı çökme durumunda zamanlayıcıdan yeniden alınsın diye 5 dk sonrasına kurulur.
        nextAttemptAt: decision.send ? new Date(Date.now() + 5 * 60_000) : null,
        idempotencyKey: idempotencyKey(ev.type, channel, customer.id, ev.eventKey),
        relatedType: ev.relatedType ?? null,
        relatedId: ev.relatedId ?? null,
        subject,
        body,
        vars: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, String(v ?? '')])),
        isTest: false,
      });
      if (id && decision.send) {
        used++;
        // İstek yanıtını beklemeden arka planda gönder (bağlam: yeni dükkân bağlamı).
        setImmediate(() => {
          void ShopContext.forShop(shopId, () => this.deliver(id)).catch((e) => this.logger.warn(`Bildirim gönderilemedi: ${(e as Error).message}`));
        });
      }
    }
  }

  /** Tekil anahtarla yazar; aynı olay daha önce yazıldıysa null (tekrar gönderim yok). */
  private async insertLog(row: Partial<CustomerNoticeLog> & { shopId: string }): Promise<string | null> {
    const res = await this.ds.getRepository(CustomerNoticeLog).createQueryBuilder().insert().values(row).orIgnore().returning('id').execute();
    const raw = res.raw as { id: string }[];
    return raw[0]?.id ?? null;
  }

  /* ───────────── Gönderim ───────────── */

  /** Bir günlük satırını gönderir; sonucu ve yeniden denemeyi yazar. Dükkân bağlamında çağrılır. */
  async deliver(logId: string): Promise<void> {
    if (isReplicaRole()) return;
    const shopId = ShopContext.requireShopId();
    const repo = this.ds.getRepository(CustomerNoticeLog);
    const row = await repo.findOne({ where: { id: logId } });
    if (!row || (row.status !== 'pending' && row.status !== 'retry')) return;
    const finish = (patch: Partial<CustomerNoticeLog>) => repo.update({ id: row.id }, patch);
    const skip = (reason: SkipReason) => finish({ status: 'skipped', error: reason, nextAttemptAt: null });

    const channel = row.channel as NoticeChannel;
    const [shop, customer] = await Promise.all([this.loadShop(shopId), row.customerId ? this.loadCustomer(shopId, row.customerId) : null]);
    if (!shop || !customer) return void (await finish({ status: 'failed', error: 'Müşteri ya da işletme bulunamadı.', nextAttemptAt: null }));
    // Bekleme sırasında vazgeçmiş olabilir.
    const accOpt = await this.accountOptedOut(shopId, customer.id);
    if (channel === 'email' ? !customer.notify_email || accOpt.email : !customer.notify_whatsapp || accOpt.whatsapp) return void (await skip('opted_out'));

    const attempts = row.attempts + 1;
    let result: { success: boolean; error?: string; note?: string };
    try {
      result = channel === 'email' ? await this.sendEmail(row, shop, customer) : await this.sendWhatsappRow(row, shopId, customer);
    } catch (err) {
      result = { success: false, error: (err as Error).message.slice(0, 280) };
    }
    if (result.success) {
      await finish({ status: 'sent', attempts, sentAt: new Date(), error: result.note ?? null, nextAttemptAt: null });
      return;
    }
    const delay = nextRetryDelayMs(attempts);
    if (delay === null || attempts >= MAX_ATTEMPTS || row.isTest) {
      await finish({ status: 'failed', attempts, error: (result.error ?? 'Gönderilemedi').slice(0, 290), nextAttemptAt: null });
    } else {
      await finish({ status: 'retry', attempts, error: (result.error ?? 'Gönderilemedi').slice(0, 290), nextAttemptAt: new Date(Date.now() + delay) });
    }
  }

  private unsubUrl(shopId: string, customerId: string, target: UnsubTarget): string {
    return `${this.publicApi}/notice/unsubscribe?t=${signUnsubscribe(encKey(this.secret), shopId, customerId, target)}`;
  }

  private async sendEmail(row: CustomerNoticeLog, shop: ShopRow, c: CustomerRow): Promise<{ success: boolean; error?: string; note?: string }> {
    const to = validEmail(c.email);
    if (!to) return { success: false, error: 'Müşterinin e-posta adresi geçersiz.' };
    const url = this.unsubUrl(row.shopId, c.id, 'email');
    const text =
      `${row.body ?? ''}\n\n—\n${shop.name}\n` +
      'Bu ileti işinizle ilgili bir bilgilendirmedir; reklam ya da kampanya içermez.\n' +
      `Bu tür bildirimleri kapatmak için: ${url}\n`;
    const ok = await this.mail.send({
      to,
      subject: (row.subject ?? 'Bilgilendirme').slice(0, 200),
      text,
      fromName: shop.name,
      replyTo: validEmail(shop.email) ?? undefined,
      headers: { 'List-Unsubscribe': `<${url}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
    });
    if (!ok) return { success: false, error: 'E-posta sunucusu iletiyi kabul etmedi.' };
    return { success: true, note: this.mail.configured ? undefined : 'SMTP tanımlı değil: ileti yalnız günlüğe yazıldı (geliştirme).' };
  }

  private async sendWhatsappRow(row: CustomerNoticeLog, shopId: string, c: CustomerRow): Promise<{ success: boolean; error?: string }> {
    const to = toE164(c.phone);
    if (!to) return { success: false, error: 'Müşterinin telefonu geçersiz.' };
    const wa = await this.waCreds(shopId);
    if (!wa) return { success: false, error: 'WhatsApp kimliği tanımlı değil.' };
    const setting = await this.ds.getRepository(CustomerNoticeSetting).findOne({ where: { type: row.type, channel: 'whatsapp' } });
    let payload: WhatsappPayload;
    if (setting?.waTemplateName) {
      payload = {
        kind: 'template',
        name: setting.waTemplateName,
        lang: setting.waTemplateLang || 'tr',
        params: (setting.waTemplateParams ?? []).map((k) => row.vars?.[k] ?? ''),
      };
    } else if (canSendFreeText(c.whatsapp_session_until)) {
      payload = { kind: 'text', text: `${row.body ?? ''}\n\nBildirimleri kapatmak için: ${this.unsubUrl(shopId, c.id, 'whatsapp')}` };
    } else {
      return { success: false, error: SKIP_REASONS.no_template };
    }
    return sendWhatsapp(wa.creds, to, payload);
  }

  /** Zamanlayıcı: vadesi gelen yeniden denemeleri (ve çökmeden kalan bekleyenleri) alıp gönderir. */
  async processDue(limit = 50): Promise<number> {
    if (isReplicaRole()) return 0;
    // SKIP LOCKED + ileri tarihe alma: birden çok süreç aynı satırı iki kez göndermez.
    const claimed: { id: string; shop_id: string }[] = await this.ds.query(
      `UPDATE customer_notice_log SET next_attempt_at = now() + interval '5 minutes'
        WHERE id IN (SELECT id FROM customer_notice_log
                      WHERE status IN ('pending', 'retry') AND next_attempt_at <= now()
                      ORDER BY next_attempt_at LIMIT $1 FOR UPDATE SKIP LOCKED)
        RETURNING id, shop_id`,
      [limit],
    );
    // UPDATE ... RETURNING pg sürücüsünde [rows, count] döndürebilir.
    const rows = (Array.isArray(claimed[0]) ? claimed[0] : claimed) as { id: string; shop_id: string }[];
    for (const r of rows) {
      await ShopContext.forShop(r.shop_id, () => this.deliver(r.id)).catch((e) => this.logger.warn(`Yeniden deneme başarısız: ${(e as Error).message}`));
    }
    return rows.length;
  }

  /* ───────────── Örnek gönderim, günlük ───────────── */

  /**
   * "Örnek gönder": e-posta yöneticinin KENDİ adresine, WhatsApp yöneticinin yazdığı numaraya gider; örnek değerlerle
   * doldurulur. Saatte en çok 5 örnek; günlük sınıra sayılır; yeniden denenmez.
   */
  async sendTest(userId: string, type: string, channel: string, whatsappTo?: string): Promise<NoticeLogView> {
    if (isReplicaRole()) throw new ConflictException('Örnek gönderim yalnız merkezde yapılır.');
    if (!isNoticeType(type) || !isNoticeChannel(channel)) throw new BadRequestException('Tür ya da kanal geçersiz.');
    const shopId = ShopContext.requireShopId();
    const shop = await this.loadShop(shopId);
    if (!shop) throw new NotFoundException('İşletme bulunamadı.');
    const [{ n }]: { n: string }[] = await this.ds.query(
      `SELECT COUNT(*) AS n FROM customer_notice_log WHERE shop_id = $1 AND is_test AND created_at > now() - interval '1 hour'`,
      [shopId],
    );
    if (Number(n) >= TEST_PER_HOUR) throw new ConflictException(`Saatte en çok ${TEST_PER_HOUR} örnek gönderilebilir.`);
    const dl = await this.dailyLimit(shopId);
    if (dl.limit !== null && dl.used >= dl.limit) throw new ConflictException(SKIP_REASONS.daily_limit);

    // Örnek alıcı: e-postada oturumdaki yöneticinin kendi adresi; WhatsApp'ta yazılan numara.
    let recipient: string;
    if (channel === 'email') {
      const u: { email: string | null }[] = await this.ds.query(`SELECT email FROM users WHERE id = $1 AND deleted_at IS NULL`, [userId]);
      const e = validEmail(u[0]?.email);
      if (!e) throw new BadRequestException('Hesabınızda geçerli bir e-posta adresi yok.');
      if (!this.emailReady().ready) throw new ConflictException(SKIP_REASONS.not_configured);
      recipient = e;
    } else {
      const p = toE164(whatsappTo);
      if (!p) throw new BadRequestException('Geçerli bir telefon numarası girin (ör. 0532 123 45 67).');
      if (!(await this.waCreds(shopId))) throw new ConflictException(SKIP_REASONS.not_configured);
      recipient = p;
    }
    const setting = await this.ds.getRepository(CustomerNoticeSetting).findOne({ where: { type, channel } });
    const info = NOTICE_TYPE_INFO[type];
    const values: TemplateValues = {
      musteri: 'Örnek Müşteri',
      isletme: shop.name,
      is_no: 'TKF-2026-0001',
      durum: 'Üretim',
      tarih: formatDateTr(new Date(), true),
      tutar: formatMoney(1250),
      takip_linki: '',
    };
    const id = await this.insertLog({
      shopId,
      type,
      channel,
      customerId: null,
      recipientMasked: maskRecipient(channel, recipient),
      status: 'pending',
      nextAttemptAt: null,
      idempotencyKey: `test:${type}:${channel}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
      subject: `[ÖRNEK] ${fillTemplate(setting?.subject || info.subject, values)}`.slice(0, 290),
      body: fillTemplate(setting?.template || info.body, values),
      vars: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, String(v ?? '')])),
      isTest: true,
    });
    const repo = this.ds.getRepository(CustomerNoticeLog);
    const row = (await repo.findOne({ where: { id: id! } }))!;
    let result: { success: boolean; error?: string; note?: string };
    if (channel === 'email') {
      const ok = await this.mail.send({
        to: recipient,
        subject: row.subject ?? 'Örnek',
        text: `${row.body}\n\n—\n${shop.name}\nBu bir örnek iletidir.`,
        fromName: shop.name,
        replyTo: validEmail(shop.email) ?? undefined,
      });
      result = ok ? { success: true, note: this.mail.configured ? undefined : 'SMTP tanımlı değil: ileti yalnız günlüğe yazıldı (geliştirme).' } : { success: false, error: 'E-posta sunucusu iletiyi kabul etmedi.' };
    } else {
      const wa = (await this.waCreds(shopId))!;
      const payload: WhatsappPayload = setting?.waTemplateName
        ? { kind: 'template', name: setting.waTemplateName, lang: setting.waTemplateLang || 'tr', params: (setting.waTemplateParams ?? []).map((k) => row.vars?.[k] ?? '') }
        : { kind: 'text', text: row.body ?? '' };
      result = await sendWhatsapp(wa.creds, recipient, payload);
    }
    await repo.update(
      { id: row.id },
      result.success
        ? { status: 'sent', attempts: 1, sentAt: new Date(), error: result.note ?? null }
        : { status: 'failed', attempts: 1, error: (result.error ?? 'Gönderilemedi').slice(0, 290) },
    );
    return this.view((await repo.findOne({ where: { id: row.id } }))!);
  }

  private view(r: CustomerNoticeLog): NoticeLogView {
    const info = isNoticeType(r.type) ? NOTICE_TYPE_INFO[r.type] : null;
    const reason = r.status === 'skipped' && r.error && r.error in SKIP_REASONS ? SKIP_REASONS[r.error as SkipReason] : r.error;
    return {
      id: r.id,
      type: r.type,
      typeLabel: info?.label ?? r.type,
      channel: r.channel,
      recipient: r.recipientMasked ?? null,
      status: r.status,
      error: reason ?? null,
      attempts: r.attempts,
      isTest: r.isTest,
      createdAt: r.createdAt,
      sentAt: r.sentAt ?? null,
    };
  }

  async log(opts: { limit?: number; status?: string }): Promise<NoticeLogView[]> {
    const take = Math.min(Math.max(opts.limit ?? 100, 1), 300);
    const where = opts.status && ['pending', 'retry', 'sent', 'failed', 'skipped'].includes(opts.status) ? { status: opts.status } : {};
    const rows = await this.ds.getRepository(CustomerNoticeLog).find({ where, order: { createdAt: 'DESC' }, take });
    return rows.map((r) => this.view(r));
  }

  /* ───────────── wa.me yedeği ───────────── */

  /**
   * Elle gönderim: iş/teklif için hazır metinli wa.me bağlantısı. WhatsApp kimliği olmasa da çalışır (müşterinin
   * telefonu E.164'e çevrilir; yoksa `phone` boş döner ve bağlantı numarasız açılır).
   */
  async waLink(relatedType: string, relatedId: string, typeParam?: string) {
    const shopId = ShopContext.requireShopId();
    const shop = await this.loadShop(shopId);
    if (!shop) throw new NotFoundException('İşletme bulunamadı.');
    let ctx: { customerId: string | null; type: CustomerNoticeType; values: NoticeEvent['values'] } | null = null;
    if (relatedType === 'quote') ctx = await this.quoteContext(shopId, relatedId);
    else if (relatedType === 'job') ctx = await this.jobContext(shopId, relatedId);
    else throw new BadRequestException('İlgili kayıt türü quote ya da job olmalıdır.');
    if (!ctx) throw new NotFoundException('Kayıt bulunamadı.');
    const type = typeParam ? (isNoticeType(typeParam) ? typeParam : null) : ctx.type;
    if (!type) throw new BadRequestException('Bildirim türü geçersiz.');
    const customer = ctx.customerId ? await this.loadCustomer(shopId, ctx.customerId) : null;
    const link = customer ? await this.trackingLink(customer) : '';
    const setting = await this.ds.getRepository(CustomerNoticeSetting).findOne({ where: { type, channel: 'whatsapp' } });
    const values = this.baseValues(shop, customer ?? ({ name: '' } as CustomerRow), link, ctx.values);
    const text = fillTemplate(setting?.template || NOTICE_TYPE_INFO[type].body, values);
    const e164 = customer ? toE164(customer.phone) : null;
    const phone = e164 ? e164.slice(1) : '';
    return {
      type,
      typeLabel: NOTICE_TYPE_INFO[type].label,
      customerName: customer?.name ?? null,
      phone: e164,
      text,
      url: `https://wa.me/${phone}?text=${encodeURIComponent(text)}`,
    };
  }

  /* ───────────── Bağlam çözücüler (dinleyiciler ve wa.me) ───────────── */

  async quoteContext(shopId: string, id: string) {
    const rows: { buyer_customer_id: string | null; quote_no: string; status: string; base_total: string | null; total: string | null; currency: string }[] = await this.ds.query(
      `SELECT buyer_customer_id, quote_no, status, base_total, total, currency FROM quotes WHERE id = $1 AND shop_id = $2 AND deleted_at IS NULL`,
      [id, shopId],
    );
    const q = rows[0];
    if (!q) return null;
    return {
      customerId: q.buyer_customer_id,
      type: q.status === 'accepted' || q.status === 'converted' ? CustomerNoticeType.QUOTE_ACCEPTED : CustomerNoticeType.QUOTE_SENT,
      values: { is_no: q.quote_no, tutar: formatMoney(q.total ?? q.base_total, q.currency || 'TRY'), durum: QUOTE_STATUS_TEXT[q.status] ?? q.status },
    };
  }

  async jobContext(shopId: string, id: string) {
    const rows: { customer_id: string | null; status: string; quote_no: string | null; stage_name: string | null }[] = await this.ds.query(
      `SELECT j.customer_id, j.status, q.quote_no,
              (SELECT h.to_stage_name FROM job_stage_history h WHERE h.job_id = j.id AND h.shop_id = j.shop_id ORDER BY h.created_at DESC LIMIT 1) AS stage_name
         FROM processing_jobs j
         LEFT JOIN quotes q ON q.id = j.quote_id AND q.shop_id = j.shop_id
        WHERE j.id = $1 AND j.shop_id = $2 AND j.deleted_at IS NULL`,
      [id, shopId],
    );
    const j = rows[0];
    if (!j) return null;
    let type = CustomerNoticeType.JOB_QUEUED;
    let durum = 'Kuyrukta';
    if (j.status === 'completed') {
      type = CustomerNoticeType.JOB_READY;
      durum = 'Hazır';
    } else if (j.stage_name) {
      type = isDeliveredStage(j.stage_name) ? CustomerNoticeType.JOB_DELIVERED : CustomerNoticeType.JOB_STAGE;
      durum = j.stage_name;
    } else if (j.status === 'in_progress') {
      type = CustomerNoticeType.JOB_STARTED;
      durum = 'Üretimde';
    }
    return { customerId: j.customer_id, type, values: { is_no: j.quote_no || jobCode(id), durum } };
  }

  /** Randevunun müşterisi (işi ya da teklifi üzerinden), türü ve zamanı. */
  async appointmentContext(shopId: string, id: string) {
    const rows: { kind: string; starts_at: Date; status: string; job_id: string | null; customer_id: string | null; quote_no: string | null }[] = await this.ds.query(
      `SELECT a.kind, a.starts_at, a.status, a.job_id, COALESCE(j.customer_id, q.buyer_customer_id) AS customer_id,
              COALESCE(q.quote_no, qj.quote_no) AS quote_no
         FROM field_appointments a
         LEFT JOIN processing_jobs j ON j.id = a.job_id AND j.shop_id = a.shop_id
         LEFT JOIN quotes q ON q.id = a.quote_id AND q.shop_id = a.shop_id
         LEFT JOIN quotes qj ON qj.id = j.quote_id AND qj.shop_id = a.shop_id
        WHERE a.id = $1 AND a.shop_id = $2 AND a.deleted_at IS NULL`,
      [id, shopId],
    );
    const a = rows[0];
    if (!a) return null;
    const kindLabel = ({ survey: 'keşif', install: 'montaj', delivery: 'teslim' } as Record<string, string>)[a.kind] ?? 'randevu';
    return {
      customerId: a.customer_id,
      kind: a.kind,
      status: a.status,
      jobId: a.job_id,
      startsAt: a.starts_at,
      values: { is_no: a.quote_no || (a.job_id ? jobCode(a.job_id) : ''), durum: kindLabel, tarih: formatDateTr(a.starts_at, true) },
    };
  }

  /* ───────────── Vazgeçme ───────────── */

  /** İmzalı bağlantıdan vazgeçme (yalnız müşteri kaydını günceller; hesabı etkilemez). Tekrarı zararsız. */
  async unsubscribe(token: string, undo = false): Promise<{ shopName: string; target: UnsubTarget; resubscribed: boolean } | null> {
    const t = verifyUnsubscribe(encKey(this.secret), token);
    if (!t) return null;
    return ShopContext.forShop(t.shopId, async () => {
      const cols = t.target === 'all' ? ['notify_email', 'notify_whatsapp'] : [t.target === 'email' ? 'notify_email' : 'notify_whatsapp'];
      const res: unknown = await this.ds.query(
        `UPDATE customers SET ${cols.map((c) => `${c} = ${undo ? 'true' : 'false'}`).join(', ')}, updated_at = now() WHERE id = $1 AND shop_id = $2 AND deleted_at IS NULL RETURNING id`,
        [t.customerId, t.shopId],
      );
      const flat = Array.isArray(res) && Array.isArray(res[0]) ? (res[0] as unknown[]) : (res as unknown[]);
      if (!flat.length) return null;
      const shop = await this.loadShop(t.shopId);
      return { shopName: shop?.name ?? '', target: t.target, resubscribed: undo };
    });
  }

  /** Doğrulanmış jeton için dükkân adı (onay sayfası). */
  checkToken(token: string) {
    return verifyUnsubscribe(encKey(this.secret), token);
  }

  /** Yetki yardımcı: yalnız işletme yöneticisi/sistem sahibi. */
  static assertAdmin(shop: { isAdmin: boolean; isOwner: boolean }): void {
    if (!shop.isAdmin && !shop.isOwner) throw new ForbiddenException('Bu işlemi yalnızca işletme yöneticisi yapabilir.');
  }
}

export interface MatrixItemInput {
  type: string;
  channel: string;
  enabled: boolean;
  template?: string | null;
  subject?: string | null;
  waTemplateName?: string | null;
  waTemplateLang?: string | null;
  waTemplateParams?: string[] | null;
}
