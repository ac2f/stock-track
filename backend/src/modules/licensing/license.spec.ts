import { generateKeyPairSync } from 'crypto';
import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { ShopContext } from '../../common/shop/shop-context';
import { decodeLicense, licenseExpired, LicensePayload, parsePublicKey, signLicense } from './license-codec';
import { LICENSE_EXEMPT_KEY, LicenseGuard } from './license.guard';
import { LicenseService, licenseMode, maskFeatures, maxBusinessesFor } from './license.service';
import { acceptsSessionlessToken } from '../auth/strategies/jwt.strategy';
import { deviceLabel, durationMs } from './sessions.service';

const pair = generateKeyPairSync('ed25519');
const privPem = pair.privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
const pubPem = pair.publicKey.export({ type: 'spki', format: 'pem' }) as string;
const pub = parsePublicKey(pubPem)!;

const payload = (over: Partial<LicensePayload> = {}): LicensePayload => ({
  v: 1,
  id: 'L-1',
  licensee: 'Test Ltd.',
  maxBusinesses: 3,
  expiresAt: '2099-01-01',
  features: null,
  issuedAt: '2026-01-01',
  ...over,
});

describe('lisans anahtarı (Ed25519)', () => {
  it('imzalanan anahtar doğrulanır', () => {
    const r = decodeLicense(signLicense(payload(), privPem), [pub]);
    expect(r).toMatchObject({ ok: true, payload: { licensee: 'Test Ltd.', maxBusinesses: 3 } });
  });

  it('yükü değiştirilmiş anahtar reddedilir', () => {
    const [a, , c] = signLicense(payload(), privPem).split('.');
    const forged = Buffer.from(JSON.stringify(payload({ maxBusinesses: 999 }))).toString('base64url');
    expect(decodeLicense(`${a}.${forged}.${c}`, [pub])).toMatchObject({ ok: false });
  });

  it('başka anahtarla imzalanmış, boş ya da açık anahtarsız doğrulama reddedilir', () => {
    const other = generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
    expect(decodeLicense(signLicense(payload(), other), [pub])).toMatchObject({ ok: false });
    expect(decodeLicense('', [pub])).toMatchObject({ ok: false });
    expect(decodeLicense(signLicense(payload(), privPem), [])).toMatchObject({ ok: false });
    expect(decodeLicense('garip.metin', [pub])).toMatchObject({ ok: false });
  });

  it('biçimi bozuk yük imzalanamaz', () => {
    expect(() => signLicense(payload({ maxBusinesses: 0 }), privPem)).toThrow();
    expect(() => signLicense(payload({ expiresAt: '31.12.2030' }), privPem)).toThrow();
  });

  it('bitiş günü dahil geçerlidir', () => {
    expect(licenseExpired({ expiresAt: '2026-05-10' }, new Date('2026-05-10T23:00:00Z'))).toBe(false);
    expect(licenseExpired({ expiresAt: '2026-05-10' }, new Date('2026-05-11T00:00:01Z'))).toBe(true);
    expect(licenseExpired({ expiresAt: null })).toBe(false);
  });
});

describe('lisans kipi', () => {
  it('LICENSE_REQUIRED=false: lisanssız sınırsız çalışır (geriye uyum)', () => {
    const m = licenseMode({ required: false, payload: null });
    expect(m).toBe('unlicensed');
    expect(maxBusinessesFor(m, null)).toBeNull();
  });

  it('LICENSE_REQUIRED=true ve lisans yok: kısıtlı (tek işletme, salt okunur)', () => {
    const m = licenseMode({ required: true, payload: null });
    expect(m).toBe('restricted');
    expect(maxBusinessesFor(m, null)).toBe(1);
  });

  it('süresi dolmuş lisans "expired"; geçerli lisans işletme sayısını sınırlar', () => {
    expect(licenseMode({ required: false, payload: payload({ expiresAt: '2020-01-01' }) })).toBe('expired');
    const ok = licenseMode({ required: true, payload: payload() });
    expect(ok).toBe('licensed');
    expect(maxBusinessesFor(ok, payload())).toBe(3);
  });

  it('izinli özellik listesi dışındakiler kapanır; lisanssızda dokunulmaz', () => {
    const all = { corel: true, network: true, directory: true, trade: true } as never;
    const p = payload({ features: ['corel'] });
    expect(maskFeatures(all, 'licensed', p)).toMatchObject({ corel: true, network: false, directory: false, trade: false });
    expect(maskFeatures(all, 'unlicensed', null)).toEqual(all);
  });

  it('üretimde gömülü anahtar varsa ortam değişkenindeki açık anahtar yok sayılır', () => {
    const keys = LicenseService.publicKeys({ publicKey: pubPem, production: true }, [pubPem]);
    expect(keys).toHaveLength(1);
    const dev = LicenseService.publicKeys({ publicKey: pubPem, production: false }, []);
    expect(dev).toHaveLength(1);
    expect(LicenseService.publicKeys({ publicKey: pubPem, production: true }, [])).toHaveLength(1);
  });
});

describe('LicenseGuard (salt okunur kip)', () => {
  const ctx = (method: string, meta: Record<string, boolean> = {}) => {
    const handler = () => undefined;
    const reflector = { getAllAndOverride: (k: string) => meta[k] } as unknown as Reflector;
    return {
      reflector,
      exec: {
        getType: () => 'http',
        switchToHttp: () => ({ getRequest: () => ({ method }) }),
        getHandler: () => handler,
        getClass: () => class {},
      } as never,
    };
  };
  const guard = (readOnly: boolean, meta: Record<string, boolean> = {}, method = 'POST') => {
    const c = ctx(method, meta);
    return { g: new LicenseGuard(c.reflector, { readOnly, mode: 'expired' } as never), exec: c.exec };
  };

  it('lisans geçerliyken her şey geçer', () => {
    const { g, exec } = guard(false);
    expect(g.canActivate(exec)).toBe(true);
  });

  it('salt okunurken yazma 403 LICENSE_READ_ONLY, okuma serbest', () => {
    const w = guard(true);
    expect(() => w.g.canActivate(w.exec)).toThrow(ForbiddenException);
    const r = guard(true, {}, 'GET');
    expect(r.g.canActivate(r.exec)).toBe(true);
  });

  it('herkese açık uç, lisans ucu ve yerel sunucudan aktarılan işlem muaf', () => {
    const pubr = guard(true, { [IS_PUBLIC_KEY]: true });
    expect(pubr.g.canActivate(pubr.exec)).toBe(true);
    const ex = guard(true, { [LICENSE_EXEMPT_KEY]: true });
    expect(ex.g.canActivate(ex.exec)).toBe(true);
    const rep = guard(true);
    expect(() => rep.g.canActivate(rep.exec)).toThrow(ForbiddenException);
    const replay = { replicaId: 'r1', actor: 'user' as const, clientIds: {}, docNos: {} };
    expect(ShopContext.run({ sync: { replay } } as never, () => rep.g.canActivate(rep.exec))).toBe(true);
  });
});

describe('oturum yardımcıları', () => {
  it('oturum kimliksiz belge yalnız yükseltme öncesi ya da iç yeniden oynatma için kabul edilir', () => {
    const cutoff = 2_000_000_000;
    expect(acceptsSessionlessToken(cutoff - 10, false, cutoff)).toBe(true);
    expect(acceptsSessionlessToken(cutoff + 10, false, cutoff)).toBe(false);
    expect(acceptsSessionlessToken(undefined, false, cutoff)).toBe(false);
    expect(acceptsSessionlessToken(cutoff + 10, true, cutoff)).toBe(true);
  });

  it('cihaz adı tarayıcı ve sistemden çıkarılır', () => {
    expect(deviceLabel('Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537')).toBe('Chrome · Windows');
    expect(deviceLabel('Mozilla/5.0 (iPhone) Safari/604')).toBe('Safari · iOS');
    expect(deviceLabel(undefined)).toBe('Bilinmeyen cihaz');
  });

  it('süre biçimleri milisaniyeye çevrilir', () => {
    expect(durationMs('15m')).toBe(900_000);
    expect(durationMs('7d')).toBe(604_800_000);
    expect(durationMs('bozuk')).toBe(604_800_000);
  });
});
