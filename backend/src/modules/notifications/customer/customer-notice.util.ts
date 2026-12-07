import { createHash, createHmac, timingSafeEqual } from 'crypto';
import { normalizePhone } from '../../../common/utils/phone.util';
import {
  NoticeChannel,
  NOTICE_CHANNELS,
  TEMPLATE_VARS,
  TemplateValues,
  TemplateVar,
  CustomerNoticeType,
  SkipReason,
} from './customer-notice.types';

/* ───────────────────────── Şablon ───────────────────────── */

export const TEMPLATE_MAX_LENGTH = 1000;
const VAR_RE = /\{([a-z_]+)\}/g;
const VALUE_MAX = 200;
// Kontrol, satır/paragraf ayırıcı, sıfır genişlikli ve yön denetim karakterleri.
// eslint-disable-next-line no-control-regex
const CONTROL_RE = new RegExp('[\\u0000-\\u001f\\u007f\\u0085\\u2028\\u2029\\u200b-\\u200f\\u202a-\\u202e\\u2066-\\u2069\\ufeff]', 'g');

/**
 * Değişken değerini güvenli hale getirir: kontrol/satır sonu/yön karakterleri atılır (e-posta başlığı enjeksiyonu,
 * WhatsApp şablon parametresi kuralı: satır sonu/sekme yok), uzunluk sınırlanır.
 */
export function sanitizeValue(v: string | null | undefined): string {
  if (!v) return '';
  return String(v)
    .replace(CONTROL_RE, ' ')
    .replace(/ {2,}/g, ' ')
    .trim()
    .slice(0, VALUE_MAX);
}

/**
 * Şablonu doldurur. Tek geçiş: değerlerin içindeki `{...}` yeniden açılmaz (enjeksiyon yok). Bilinmeyen değişken boş
 * kalır. Değer yoksa boş metin yazılır; çift boşluklar toplanır.
 */
export function fillTemplate(template: string, values: TemplateValues): string {
  const out = template.replace(VAR_RE, (_m, key: string) =>
    (TEMPLATE_VARS as readonly string[]).includes(key) ? sanitizeValue(values[key as TemplateVar]) : '',
  );
  return out.replace(/[ \t]{2,}/g, ' ').replace(/ +([.,;:!?])/g, '$1').trim();
}

/** Şablonda tanımsız değişken var mı? (kaydederken reddetmek için) */
export function unknownVars(template: string): string[] {
  const bad = new Set<string>();
  for (const m of template.matchAll(VAR_RE)) {
    if (!(TEMPLATE_VARS as readonly string[]).includes(m[1])) bad.add(m[1]);
  }
  return [...bad];
}

/** Kaydedilecek şablon metnini doğrular; hata iletisi ya da null. */
export function validateTemplate(t: string | null | undefined): string | null {
  if (t == null || t === '') return null;
  if (t.length > TEMPLATE_MAX_LENGTH) return `Şablon en çok ${TEMPLATE_MAX_LENGTH} karakter olabilir.`;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(t)) return 'Şablon geçersiz karakter içeriyor.';
  const bad = unknownVars(t);
  if (bad.length) return `Bilinmeyen değişken: ${bad.map((b) => `{${b}}`).join(', ')}.`;
  return null;
}

/* ───────────────────────── Telefon / e-posta ───────────────────────── */

/**
 * Telefonu E.164'e ("+905321234567") çevirir; geçersizse null. Türkiye için 0532…, 532…, 90532… ve +90… biçimleri
 * kabul edilir; yurtdışı numara "+" ya da "00" ile başlamalıdır. TR cep numarası 5 ile başlayan 10 hane olmalıdır
 * (sabit hatta WhatsApp mesajı gitmez).
 */
export function toE164(raw: string | null | undefined): string | null {
  const n = normalizePhone(raw ?? '');
  if (!n) return null;
  if (n.startsWith('90')) {
    // Türkiye: 90 + 10 hane, cep 5xx.
    if (!/^90\d{10}$/.test(n)) return null;
    if (n[2] !== '5') return null;
    return `+${n}`;
  }
  if (n.length < 8 || n.length > 15) return null;
  // Ülke kodsuz kısa/yerel numara ("1234567") WhatsApp için güvenilmez: yalnız uluslararası yazım kabul.
  const text = String(raw ?? '').trim();
  const intl = text.startsWith('+') || text.replace(/[\s().-]/g, '').startsWith('00');
  return intl ? `+${n}` : null;
}

/** Basit ama sıkı e-posta denetimi (başlık enjeksiyonu karakterleri ve boşluk yok). */
export function validEmail(v: string | null | undefined): string | null {
  const e = (v ?? '').trim().toLowerCase();
  if (!e || e.length > 254) return null;
  return /^[a-z0-9._%+'-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(e) ? e : null;
}

/** Günlükte gösterim için maskeler: a***@gmail.com, +90532•••••67. */
export function maskRecipient(channel: NoticeChannel, value: string): string {
  if (channel === 'email') {
    const [local, domain] = value.split('@');
    if (!domain) return '***';
    return `${local.slice(0, 1)}***@${domain}`;
  }
  const digits = value.replace(/\D/g, '');
  if (digits.length <= 6) return '***';
  return `+${digits.slice(0, 4)}${'•'.repeat(digits.length - 6)}${digits.slice(-2)}`;
}

/* ───────────────────────── Çözümleme ───────────────────────── */

export interface ChannelDecisionInput {
  /** Matristeki anahtar (yok = kapalı). */
  enabled: boolean;
  /** Kanal bu işletme için gönderebilir mi (SMTP / WhatsApp kimliği). */
  channelReady: boolean;
  /** Müşteri bu kanalı kapatmış mı (müşteri kaydı ya da müşteri hesabı). */
  optedOut: boolean;
  /** Normalize edilmiş alıcı (yoksa null). */
  contact: string | null;
  contactPresent: boolean;
  /** WhatsApp: onaylı şablon adı var mı ya da serbest metin penceresi açık mı. */
  whatsappSendable?: boolean;
  /** Günlük sınır dolu mu. */
  limitReached: boolean;
}

export type ChannelDecision = { send: true } | { send: false; log: boolean; reason?: SkipReason };

/**
 * Bu tür + kanal için gönderilsin mi? Matris kapalıysa hiçbir şey yazılmaz (günlük şişmesin); açık olup
 * gönderilemiyorsa nedeniyle birlikte "atlandı" kaydı yazılır.
 */
export function decideChannel(i: ChannelDecisionInput): ChannelDecision {
  if (!i.enabled) return { send: false, log: false };
  if (i.optedOut) return { send: false, log: true, reason: 'opted_out' };
  if (!i.contactPresent) return { send: false, log: true, reason: 'no_contact' };
  if (!i.contact) return { send: false, log: true, reason: 'invalid_contact' };
  if (!i.channelReady) return { send: false, log: true, reason: 'not_configured' };
  if (i.whatsappSendable === false) return { send: false, log: true, reason: 'no_template' };
  if (i.limitReached) return { send: false, log: true, reason: 'daily_limit' };
  return { send: true };
}

/** WhatsApp serbest metin yalnız müşterinin son mesajından 24 saat içinde gönderilebilir. */
export function canSendFreeText(sessionUntil: Date | string | null | undefined, now: Date = new Date()): boolean {
  if (!sessionUntil) return false;
  return new Date(sessionUntil).getTime() > now.getTime();
}

/* ───────────────────────── Tekrar koruması / yeniden deneme ───────────────────────── */

/**
 * Aynı olay için aynı müşteriye aynı kanaldan tekrar gönderimi engelleyen anahtar. `eventKey` olayın kimliğidir
 * (ör. "stage:<iş>:<aşama>:<geçiş sayısı>", "payment:<ödeme>"); dükkân tekilliği tabloda (shop_id, key) ile sağlanır.
 */
export function idempotencyKey(type: CustomerNoticeType, channel: NoticeChannel, customerId: string, eventKey: string): string {
  return `${type}:${channel}:${customerId}:${eventKey}`.slice(0, 200);
}

export const MAX_ATTEMPTS = 3;
const BACKOFF_BASE_MS = 60_000;

/** Üstel geri çekilme: 1. başarısızlıktan sonra 1 dk, 2.'den sonra 4 dk ... (en çok MAX_ATTEMPTS deneme). */
export function nextRetryDelayMs(attemptsSoFar: number): number | null {
  if (attemptsSoFar >= MAX_ATTEMPTS) return null;
  return BACKOFF_BASE_MS * 4 ** (attemptsSoFar - 1);
}

/* ───────────────────────── Vazgeçme (opt-out) jetonu ───────────────────────── */

export type UnsubTarget = NoticeChannel | 'all';

export function unsubKey(secret: string): Buffer {
  return createHash('sha256').update(`stocktrack:notice-unsub:${secret}`).digest();
}

/** WhatsApp jetonu gibi gizli değerleri saklamak için AES-256-GCM anahtarı (secret-box.ts ile kullanılır). */
export function encKey(secret: string): Buffer {
  return createHash('sha256').update(`stocktrack:notice-enc:${secret}`).digest();
}

const b64 = (s: string | Buffer) => Buffer.from(s).toString('base64url');

/**
 * İmzalı vazgeçme jetonu: `<yük>.<imza>`. Yük dükkân, müşteri ve kanalı taşır (içinde kişisel veri yok, yalnız kimlikler);
 * HMAC-SHA256 ile imzalıdır, sunucuda saklanmaz. Süresiz geçerlidir (eski e-postadaki bağlantı çalışmaya devam etmeli).
 */
export function signUnsubscribe(key: Buffer, shopId: string, customerId: string, target: UnsubTarget): string {
  const payload = b64(`${shopId}|${customerId}|${target}`);
  return `${payload}.${createHmac('sha256', key).update(payload).digest('base64url')}`;
}

export function verifyUnsubscribe(key: Buffer, token: string): { shopId: string; customerId: string; target: UnsubTarget } | null {
  try {
    if (typeof token !== 'string' || token.length > 300) return null;
    const [payload, sig] = token.split('.');
    if (!payload || !sig) return null;
    const expected = createHmac('sha256', key).update(payload).digest();
    const given = Buffer.from(sig, 'base64url');
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
    const [shopId, customerId, target] = Buffer.from(payload, 'base64url').toString('utf8').split('|');
    if (!shopId || !customerId) return null;
    if (target !== 'all' && !(NOTICE_CHANNELS as readonly string[]).includes(target)) return null;
    return { shopId, customerId, target: target as UnsubTarget };
  } catch {
    return null;
  }
}

/* ───────────────────────── Biçimler ───────────────────────── */

/** 1234.5 → "1.234,50 ₺" (TRY dışı para biriminde kodu yazar). */
export function formatMoney(amount: number | string | null | undefined, currency = 'TRY'): string {
  const n = Number(amount);
  if (!Number.isFinite(n)) return '';
  const s = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
  return currency === 'TRY' ? `${s} ₺` : `${s} ${currency}`;
}

const TZ = process.env.SUBSCRIPTION_REMINDER_TZ || 'Europe/Istanbul';

/** "12.12.2026" ya da saatli "12.12.2026 14:30" (işletme saat diliminde). */
export function formatDateTr(d: Date | string, withTime = false): string {
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('tr-TR', {
    timeZone: TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit', hour12: false } : {}),
  })
    .format(date)
    .replace(',', '');
}

/** Teklifsiz iş için kısa iş kodu: "#A1B2C3D4". */
export function jobCode(id: string): string {
  return `#${id.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

/** "Teslim" aşaması mı? (aşama adında teslim geçiyorsa; Türkçe büyük/küçük harf duyarsız) */
export function isDeliveredStage(name: string): boolean {
  return name.toLocaleLowerCase('tr-TR').includes('teslim');
}
