import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'crypto';

/** RFC 4648 base32 (dolgusuz; kimlik doğrulayıcı uygulamalar bunu bekler). */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string): Buffer {
  const clean = text.toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx < 0) throw new Error('Geçersiz base32 karakteri.');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** RFC 4226 HOTP (HMAC-SHA1 varsayılan; RFC 6238 sınama vektörleri SHA256/512'yi de kullanır). */
export function hotp(secret: Buffer, counter: number, digits = 6, algo: 'sha1' | 'sha256' | 'sha512' = 'sha1'): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac(algo, secret).update(msg).digest();
  const off = h[h.length - 1] & 0x0f;
  const bin = ((h[off] & 0x7f) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
  return String(bin % 10 ** digits).padStart(digits, '0');
}

export const TOTP_PERIOD = 30;
/** Saat kayması: ±1 adım (±30 sn). */
export const TOTP_WINDOW = 1;

export function totpStep(nowMs: number, period = TOTP_PERIOD): number {
  return Math.floor(nowMs / 1000 / period);
}

function safeEq(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Kodu doğrular; eşleşen ADIM numarasını döner (yoksa null). Çağıran, adımı "son kullanılan adım"la
 * karşılaştırarak aynı kodun yeniden kullanımını reddeder. Pencerenin tamamı sabit sürede taranır.
 */
export function verifyTotp(secret: Buffer, code: string, nowMs = Date.now(), window = TOTP_WINDOW): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const now = totpStep(nowMs);
  let matched: number | null = null;
  for (let w = -window; w <= window; w++) {
    if (safeEq(hotp(secret, now + w), code) && matched === null) matched = now + w;
  }
  return matched;
}

export function generateSecret(): string {
  return base32Encode(randomBytes(20)); // 160 bit: RFC 4226 önerisi
}

/** Kimlik doğrulayıcı uygulamaların okuduğu otpauth:// adresi (QR içeriği; QR çizimi arayüzde yok, metin gösterilir). */
export function otpauthUri(secretBase32: string, account: string, issuer: string): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  return `otpauth://totp/${label}?secret=${secretBase32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=${TOTP_PERIOD}`;
}

/** Kurtarma kodları: "xxxxx-xxxxx" (karışmayan harf/rakam alfabesi, 50 bit). */
const RECOVERY_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
export function generateRecoveryCodes(n = 10): string[] {
  const one = () => Array.from({ length: 10 }, () => RECOVERY_ALPHABET[randomInt(RECOVERY_ALPHABET.length)]).join('');
  return Array.from({ length: n }, () => {
    const c = one();
    return `${c.slice(0, 5)}-${c.slice(5)}`;
  });
}

export function normalizeRecoveryCode(input: string): string {
  return input.trim().toLowerCase().replace(/[\s-]/g, '');
}

export function looksLikeRecoveryCode(input: string): boolean {
  return /^[a-z2-9]{10}$/.test(normalizeRecoveryCode(input));
}
