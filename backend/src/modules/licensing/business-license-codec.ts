import { KeyObject, sign, verify } from 'crypto';
import { DEFAULT_LIMITS, LIMIT_KEYS, Limits, LIMIT_MAX, OPTIONAL_LICENSE_LIMIT_KEYS } from '../../common/licensing/limits';
import { SHOP_FEATURES } from '../../common/shop/shop-features';

/**
 * İşletme lisansı: bir işletmeye (ana dükkân) verilen, Ed25519 imzalı anahtar.
 *
 *   STB1.<base64url(JSON yük)>.<base64url(imza)>
 *
 * Kurulum lisansıyla (STL1, license-codec.ts) aynı desen ve aynı imza anahtarı; fark: yük İŞLETME KİMLİĞİNİ
 * (shopId) taşır, bu yüzden başka işletmede doğrulanamaz (decodeBusinessLicense `expectShopId`). İmzalama özel
 * anahtarı yalnız sunucunun LICENSE_SIGNING_KEY'inde bulunur (license-signer.service.ts); kayıtlara, günlüğe ve
 * yanıtlara girmez.
 */
export const BUSINESS_LICENSE_PREFIX = 'STB1';

export interface BusinessLicensePayload {
  v: 1;
  /** Lisans kodu (sürümler arasında sabit; LB-XXXXXXXXXX). */
  id: string;
  /** Sürüm (düzenledikçe artar; yalnız son sürüm geçerlidir). */
  version: number;
  /** İşletmenin (ana dükkânın) kimliği: anahtar yalnız bu işletme içindir. */
  shopId: string;
  licensee: string;
  issuedAt: string;
  /** Son geçerlilik günü (dahil, YYYY-AA-GG). */
  expiresAt: string;
  /** Paket kodu (yoksa null). */
  plan: string | null;
  /** Limitler (null = sınırsız). */
  limits: Limits;
  /** Açık özellikler. */
  features: string[];
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const b64u = (buf: Buffer): string => buf.toString('base64url');

/** Yükün biçimini denetler; hata iletisi ya da null. */
export function businessPayloadProblem(p: unknown): string | null {
  if (!p || typeof p !== 'object') return 'Lisans içeriği okunamadı.';
  const x = p as Record<string, unknown>;
  if (x.v !== 1) return 'Desteklenmeyen lisans sürümü.';
  if (typeof x.id !== 'string' || !x.id) return 'Lisans kimliği eksik.';
  if (!Number.isInteger(x.version) || (x.version as number) < 1) return 'Lisans sürümü geçersiz.';
  if (typeof x.shopId !== 'string' || !UUID.test(x.shopId)) return 'İşletme kimliği geçersiz.';
  if (typeof x.licensee !== 'string' || !x.licensee.trim()) return 'Lisans sahibi eksik.';
  if (typeof x.issuedAt !== 'string' || !DATE.test(x.issuedAt)) return 'Düzenlenme tarihi geçersiz.';
  if (typeof x.expiresAt !== 'string' || !DATE.test(x.expiresAt)) return 'Bitiş tarihi geçersiz.';
  if (!(x.plan === null || typeof x.plan === 'string')) return 'Paket geçersiz.';
  const lim = x.limits as Record<string, unknown> | null;
  if (!lim || typeof lim !== 'object') return 'Limitler eksik.';
  for (const k of LIMIT_KEYS) {
    const v = lim[k];
    // Sonradan eklenen limit anahtarı eski imzalı anahtarlarda yoktur: eksikse paketten gelir, lisans geçerli kalır.
    if (v === undefined && OPTIONAL_LICENSE_LIMIT_KEYS.includes(k)) continue;
    if (!(v === null || (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= LIMIT_MAX))) {
      return `Limit geçersiz: ${k}.`;
    }
  }
  if (
    !Array.isArray(x.features) ||
    !x.features.every((f) => typeof f === 'string' && (SHOP_FEATURES as readonly string[]).includes(f))
  ) {
    return 'Özellik listesi geçersiz.';
  }
  return null;
}

/** İşletme lisansını imzalar (özel anahtar yalnız bellekte, çağıranın verdiği KeyObject). */
export function signBusinessLicense(payload: BusinessLicensePayload, privateKey: KeyObject): string {
  const problem = businessPayloadProblem(payload);
  if (problem) throw new Error(problem);
  const body = `${BUSINESS_LICENSE_PREFIX}.${b64u(Buffer.from(JSON.stringify(payload), 'utf8'))}`;
  return `${body}.${b64u(sign(null, Buffer.from(body, 'utf8'), privateKey))}`;
}

export type DecodeBusinessResult = { ok: true; payload: BusinessLicensePayload } | { ok: false; error: string };

/**
 * İmzayı, biçimi ve (verilirse) işletme kimliğini doğrular. Süre denetlenmez. `expectShopId` başka işletmeye
 * ait anahtarı reddeder.
 */
export function decodeBusinessLicense(
  token: string | undefined | null,
  keys: KeyObject[],
  expectShopId?: string,
): DecodeBusinessResult {
  const text = (token ?? '').replace(/\s+/g, '');
  if (!text) return { ok: false, error: 'Lisans anahtarı girilmemiş.' };
  const parts = text.split('.');
  if (parts.length !== 3 || parts[0] !== BUSINESS_LICENSE_PREFIX) {
    return { ok: false, error: 'İşletme lisansı biçimi tanınmadı.' };
  }
  if (!keys.length) return { ok: false, error: 'Lisans doğrulama anahtarı (açık anahtar) tanımlı değil.' };
  let sig: Buffer;
  try {
    sig = Buffer.from(parts[2], 'base64url');
  } catch {
    return { ok: false, error: 'Lisans imzası okunamadı.' };
  }
  const data = Buffer.from(`${parts[0]}.${parts[1]}`, 'utf8');
  const signed = keys.some((k) => {
    try {
      return verify(null, data, k, sig);
    } catch {
      return false;
    }
  });
  if (!signed) return { ok: false, error: 'Lisans imzası geçersiz (değiştirilmiş ya da başka anahtarla imzalanmış).' };
  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    return { ok: false, error: 'Lisans içeriği okunamadı.' };
  }
  const problem = businessPayloadProblem(payload);
  if (problem) return { ok: false, error: problem };
  const p = payload as BusinessLicensePayload;
  if (p.limits.notificationsPerDay === undefined) p.limits = { ...p.limits, notificationsPerDay: DEFAULT_LIMITS.notificationsPerDay };
  if (expectShopId && p.shopId.toLowerCase() !== expectShopId.toLowerCase()) {
    return { ok: false, error: 'Bu lisans başka bir işletme için üretilmiş.' };
  }
  return { ok: true, payload: p };
}
