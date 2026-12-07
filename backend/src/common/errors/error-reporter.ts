import { createHash, randomUUID } from 'crypto';
import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

/**
 * Hata raporlama: yakalanmamış sunucu hataları (5xx) ve tarayıcıdan gelen hatalar için yapılandırılmış günlük satırı,
 * bellekte son-hatalar listesi (sistem sahibi görür) ve isteğe bağlı webhook (ERROR_WEBHOOK_URL).
 *
 * Gizlilik: gövde, sorgu dizesi, başlık, parola ve jeton ASLA kaydedilmez. Yalnız yöntem, ROTA ŞABLONU (kimlik yok),
 * durum, istek/kullanıcı/işletme kimliği, hata adı, kırpılmış ve temizlenmiş ileti ile yığın.
 * Aynı hata (parmak izi: ad + ileti + rota + ilk yığın satırı) tek satırda birleşir (sayaç); webhook'a aynı parmak izi
 * için en çok WEBHOOK_REPEAT_MS'de bir, genelde dakikada en çok WEBHOOK_PER_MINUTE kez gider.
 */
export interface ErrorRecord {
  id: string;
  source: 'server' | 'client';
  fingerprint: string;
  name: string;
  message: string;
  stack?: string;
  method?: string;
  route?: string;
  status?: number;
  requestId?: string;
  userId?: string;
  shopId?: string;
  count: number;
  firstSeen: string;
  lastSeen: string;
}

export interface ErrorInput {
  source: 'server' | 'client';
  name?: string;
  message?: string;
  stack?: string;
  method?: string;
  route?: string;
  status?: number;
  requestId?: string;
  userId?: string;
  shopId?: string;
}

const MAX_RECORDS = 100;
const MAX_MESSAGE = 400;
const MAX_STACK = 3000;
export const WEBHOOK_REPEAT_MS = 10 * 60_000;
export const WEBHOOK_PER_MINUTE = 10;

const JWT_RE = /eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{4,}/g;
const BEARER_RE = /(bearer|token|secret|password|parola|authorization|api[_-]?key)(["'\s:=]+)[^\s"',;]{4,}/gi;
const EMAIL_RE = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
const LONG_HEX_RE = /\b[0-9a-f]{32,}\b/gi;

/** İletiden jeton/parola/e-posta benzeri değerleri siler ve kırpar. */
export function scrub(text: unknown, max: number): string {
  const s = typeof text === 'string' ? text : text == null ? '' : String(text);
  return s
    .replace(JWT_RE, '[jeton]')
    .replace(/bearer\s+[\w.~+/=-]+/gi, 'Bearer [gizli]')
    .replace(BEARER_RE, '$1$2[gizli]')
    .replace(EMAIL_RE, '[e-posta]')
    .replace(LONG_HEX_RE, '[gizli]')
    .replace(/\0/g, '')
    .slice(0, max);
}

/** Sorgu/parça ve kimlikleri atar: "/api/v1/customers/<uuid>?x=1" → "/api/v1/customers/:id". */
export function routeOf(url: string | undefined): string {
  if (!url) return '';
  const path = url.split(/[?#]/)[0].slice(0, 200);
  return path
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
    .replace(/\/\d{3,}(?=\/|$)/g, '/:n');
}

export class ErrorReporter {
  private readonly logger = new Logger('HataRaporu');
  private readonly records: ErrorRecord[] = [];
  private readonly byFingerprint = new Map<string, ErrorRecord>();
  private readonly lastWebhook = new Map<string, number>();
  private windowStart = 0;
  private windowCount = 0;

  constructor(
    private readonly webhookUrl: () => string | undefined = () => process.env.ERROR_WEBHOOK_URL,
    private readonly send: (url: string, body: unknown) => Promise<unknown> = defaultSend,
    private readonly now: () => number = () => Date.now(),
  ) {}

  report(input: ErrorInput): ErrorRecord {
    const message = scrub(input.message, MAX_MESSAGE);
    const stack = input.stack ? scrub(input.stack, MAX_STACK) : undefined;
    const name = scrub(input.name || 'Error', 80);
    const route = routeOf(input.route);
    const firstFrame = (stack ?? '').split('\n').find((l) => /^\s*at /.test(l))?.trim() ?? '';
    const fingerprint = createHash('sha1')
      .update([input.source, name, message.split('\n')[0], route, input.method ?? '', firstFrame].join('|'))
      .digest('hex')
      .slice(0, 16);
    const nowIso = new Date(this.now()).toISOString();

    let rec = this.byFingerprint.get(fingerprint);
    const repeat = !!rec;
    if (rec) {
      rec.count++;
      rec.lastSeen = nowIso;
      rec.requestId = input.requestId ?? rec.requestId;
      rec.userId = input.userId ?? rec.userId;
      rec.shopId = input.shopId ?? rec.shopId;
      // En son görülen en üste.
      this.records.splice(this.records.indexOf(rec), 1);
      this.records.unshift(rec);
    } else {
      rec = {
        id: randomUUID(),
        source: input.source,
        fingerprint,
        name,
        message,
        stack,
        method: input.method,
        route,
        status: input.status,
        requestId: input.requestId,
        userId: input.userId,
        shopId: input.shopId,
        count: 1,
        firstSeen: nowIso,
        lastSeen: nowIso,
      };
      this.records.unshift(rec);
      this.byFingerprint.set(fingerprint, rec);
      while (this.records.length > MAX_RECORDS) {
        const old = this.records.pop()!;
        this.byFingerprint.delete(old.fingerprint);
        this.lastWebhook.delete(old.fingerprint);
      }
    }

    // Yapılandırılmış günlük: tek satır JSON (aynı hatanın tekrarı da yazılır; ayrıntı kayıtta sayaçla).
    this.logger.error(
      JSON.stringify({
        event: 'unhandled_error',
        source: input.source,
        fingerprint,
        repeat,
        name,
        message,
        method: input.method,
        route,
        status: input.status,
        requestId: input.requestId,
        userId: input.userId,
        shopId: input.shopId,
      }),
      input.source === 'server' && !repeat ? stack : undefined,
    );
    this.notify(rec);
    return rec;
  }

  list(): ErrorRecord[] {
    return this.records.map((r) => ({ ...r }));
  }

  clear(): void {
    this.records.length = 0;
    this.byFingerprint.clear();
    this.lastWebhook.clear();
  }

  private notify(rec: ErrorRecord): void {
    const url = this.webhookUrl();
    if (!url || !/^https?:\/\//i.test(url)) return;
    const t = this.now();
    const last = this.lastWebhook.get(rec.fingerprint);
    if (last !== undefined && t - last < WEBHOOK_REPEAT_MS) return;
    if (t - this.windowStart >= 60_000) {
      this.windowStart = t;
      this.windowCount = 0;
    }
    if (this.windowCount >= WEBHOOK_PER_MINUTE) return;
    this.windowCount++;
    this.lastWebhook.set(rec.fingerprint, t);
    const text = `[StockTrack ${rec.source === 'client' ? 'arayüz' : 'sunucu'} hatası] ${rec.name}: ${rec.message}${rec.route ? ` (${rec.method ?? ''} ${rec.route})` : ''}`;
    // Slack/Discord/genel webhook'lar için `text` + `content`; ayrıntılar `error` altında (yığın dahil değil).
    const payload = {
      text,
      content: text,
      error: {
        source: rec.source,
        fingerprint: rec.fingerprint,
        status: rec.status,
        requestId: rec.requestId,
        userId: rec.userId,
        shopId: rec.shopId,
        count: rec.count,
      },
    };
    void this.send(url, payload).catch(() => undefined);
  }
}

async function defaultSend(url: string, body: unknown): Promise<unknown> {
  return fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(3000),
  });
}

/** Süreç genelinde tek örnek (filtre `new` ile kurulur; denetleyici de aynısını kullanır). */
export const errorReporter = new ErrorReporter();

const REQ_ID_RE = /^[\w.-]{8,64}$/;
/** Her isteğe kimlik verir (gelen X-Request-Id uygunsa korunur) ve yanıt başlığına yazar. */
export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.headers['x-request-id'];
  const id = typeof incoming === 'string' && REQ_ID_RE.test(incoming) ? incoming : randomUUID();
  (req as Request & { id?: string }).id = id;
  res.setHeader('X-Request-Id', id);
  next();
}
