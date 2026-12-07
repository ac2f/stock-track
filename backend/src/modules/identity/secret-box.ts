import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';

/**
 * Gizli değerleri (TOTP anahtarı) veritabanında şifreli tutar: AES-256-GCM, anahtar `TWO_FACTOR_ENC_KEY`
 * (yoksa JWT_REFRESH_SECRET) değerinden türetilir. Anahtar değişirse kayıtlı 2FA anahtarları çözülemez
 * (kullanıcı kurtarma koduyla girer, sistem sahibi 2FA'yı sıfırlar).
 */
export function keyFromSecret(secret: string): Buffer {
  return createHash('sha256').update(`stocktrack:2fa:${secret}`).digest();
}

export function seal(plain: string, key: Buffer): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return `v1.${iv.toString('base64url')}.${c.getAuthTag().toString('base64url')}.${enc.toString('base64url')}`;
}

export function open(boxed: string, key: Buffer): string | null {
  try {
    const [v, iv, tag, data] = boxed.split('.');
    if (v !== 'v1') return null;
    const d = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
    d.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([d.update(Buffer.from(data, 'base64url')), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}
