import { createPrivateKey, createPublicKey, KeyObject, sign, verify } from 'crypto';

/**
 * Kurulum lisansı: Ed25519 ile imzalı, düz metin taşınabilen anahtar.
 *
 *   STL1.<base64url(JSON yük)>.<base64url(imza)>
 *
 * İmza "STL1.<yük>" baytları üzerindedir. Açık anahtarlı imza seçildi: sunucuda yalnız AÇIK anahtar bulunur;
 * lisansı yalnız özel anahtarı tutan (lisans veren) üretebilir — HMAC'te doğrulayan sır, üretmeye de yeterdi.
 * Üretim aracı: scripts/license.mjs (özel anahtar repoya girmez).
 */
export const LICENSE_PREFIX = 'STL1';

export interface LicensePayload {
  /** Biçim sürümü. */
  v: 1;
  /** Lisans kimliği (lisans verenin kaydı için). */
  id: string;
  /** Lisans sahibi (firma adı). */
  licensee: string;
  /** En çok kaç işletme (ana dükkân; şubeler sayılmaz). null = sınırsız. */
  maxBusinesses: number | null;
  /** Son geçerlilik günü (dahil, YYYY-AA-GG). null = süresiz. */
  expiresAt: string | null;
  /** İzinli özellikler (corel, network, directory, trade). null = hepsi. */
  features: string[] | null;
  /** Düzenlenme günü (YYYY-AA-GG). */
  issuedAt: string;
}

const b64u = (buf: Buffer): string => buf.toString('base64url');
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** PEM ya da base64 (SPKI DER) açık anahtar → KeyObject; geçersizse null. */
export function parsePublicKey(raw: string | undefined | null): KeyObject | null {
  const text = (raw ?? '').trim();
  if (!text) return null;
  try {
    const key = text.includes('BEGIN')
      ? createPublicKey(text)
      : createPublicKey({ key: Buffer.from(text, 'base64'), format: 'der', type: 'spki' });
    return key.asymmetricKeyType === 'ed25519' ? key : null;
  } catch {
    return null;
  }
}

/** Yükün biçimini denetler; hata iletisi ya da null. */
export function payloadProblem(p: unknown): string | null {
  if (!p || typeof p !== 'object') return 'Lisans içeriği okunamadı.';
  const x = p as Record<string, unknown>;
  if (x.v !== 1) return 'Desteklenmeyen lisans sürümü.';
  if (typeof x.id !== 'string' || !x.id) return 'Lisans kimliği eksik.';
  if (typeof x.licensee !== 'string' || !x.licensee.trim()) return 'Lisans sahibi eksik.';
  if (!(x.maxBusinesses === null || (Number.isInteger(x.maxBusinesses) && (x.maxBusinesses as number) >= 1))) {
    return 'İşletme sayısı geçersiz.';
  }
  if (!(x.expiresAt === null || (typeof x.expiresAt === 'string' && DATE.test(x.expiresAt)))) return 'Bitiş tarihi geçersiz.';
  if (!(x.features === null || (Array.isArray(x.features) && x.features.every((f) => typeof f === 'string')))) {
    return 'Özellik listesi geçersiz.';
  }
  if (typeof x.issuedAt !== 'string' || !DATE.test(x.issuedAt)) return 'Düzenlenme tarihi geçersiz.';
  return null;
}

/** Lisans üretir (yalnız lisans aracı ve testler; sunucu ÜRETMEZ). */
export function signLicense(payload: LicensePayload, privateKey: string | KeyObject): string {
  const problem = payloadProblem(payload);
  if (problem) throw new Error(problem);
  const body = `${LICENSE_PREFIX}.${b64u(Buffer.from(JSON.stringify(payload), 'utf8'))}`;
  const sig = sign(null, Buffer.from(body, 'utf8'), typeof privateKey === 'string' ? createPrivateKey(privateKey) : privateKey);
  return `${body}.${b64u(sig)}`;
}

export type DecodeResult = { ok: true; payload: LicensePayload } | { ok: false; error: string };

/**
 * İmzayı ve biçimi doğrular (süre DEĞİL: süresi geçmiş lisans "geçerli ama dolmuş" sayılır, salt okunur kip).
 * Birden çok açık anahtar denenebilir (anahtar değişimi sırasında eski ve yeni).
 */
export function decodeLicense(token: string | undefined | null, keys: KeyObject[]): DecodeResult {
  const text = (token ?? '').replace(/\s+/g, '');
  if (!text) return { ok: false, error: 'Lisans anahtarı girilmemiş.' };
  const parts = text.split('.');
  if (parts.length !== 3 || parts[0] !== LICENSE_PREFIX) return { ok: false, error: 'Lisans anahtarı biçimi tanınmadı.' };
  if (!keys.length) return { ok: false, error: 'Lisans doğrulama anahtarı (açık anahtar) tanımlı değil.' };
  const data = Buffer.from(`${parts[0]}.${parts[1]}`, 'utf8');
  let sig: Buffer;
  try {
    sig = Buffer.from(parts[2], 'base64url');
  } catch {
    return { ok: false, error: 'Lisans imzası okunamadı.' };
  }
  const signed = keys.some((k) => {
    try {
      return verify(null, data, k, sig);
    } catch {
      return false;
    }
  });
  if (!signed) return { ok: false, error: 'Lisans imzası geçersiz (bu kurulum için üretilmemiş ya da değiştirilmiş).' };
  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    return { ok: false, error: 'Lisans içeriği okunamadı.' };
  }
  const problem = payloadProblem(payload);
  if (problem) return { ok: false, error: problem };
  return { ok: true, payload: payload as LicensePayload };
}

/** Lisansın son günü geçti mi? (bitiş günü dahil geçerli) */
export function licenseExpired(p: Pick<LicensePayload, 'expiresAt'>, now: Date = new Date()): boolean {
  return !!p.expiresAt && now.toISOString().slice(0, 10) > p.expiresAt;
}
