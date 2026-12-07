import { generateKeyPairSync } from 'crypto';
import { mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { DEFAULT_LIMITS } from '../../common/licensing/limits';
import { decodeBusinessLicense, BusinessLicensePayload, signBusinessLicense } from './business-license-codec';
import { decodeLicense, parsePublicKey, signLicense } from './license-codec';
import { LicenseSigner } from './license-signer.service';

const pair = generateKeyPairSync('ed25519');
const pubPem = pair.publicKey.export({ type: 'spki', format: 'pem' }) as string;
const pub = parsePublicKey(pubPem)!;
const SHOP_A = '11111111-1111-4111-8111-111111111111';
const SHOP_B = '22222222-2222-4222-8222-222222222222';

const payload = (over: Partial<BusinessLicensePayload> = {}): BusinessLicensePayload => ({
  v: 1,
  id: 'LB-TEST000001',
  version: 1,
  shopId: SHOP_A,
  licensee: 'Test Reklam',
  issuedAt: '2026-01-01',
  expiresAt: '2027-01-01',
  plan: 'standard',
  limits: { ...DEFAULT_LIMITS, stockItems: 500, customers: null },
  features: ['corel'],
  ...over,
});

describe('işletme lisansı (STB1, Ed25519)', () => {
  it('imzalanan anahtar doğrulanır ve limitleri taşır', () => {
    const r = decodeBusinessLicense(signBusinessLicense(payload(), pair.privateKey), [pub], SHOP_A);
    expect(r).toMatchObject({ ok: true, payload: { shopId: SHOP_A, limits: { stockItems: 500, customers: null } } });
  });

  it('BAŞKA işletmede geçersizdir (işletme kimliği anahtara gömülü)', () => {
    const key = signBusinessLicense(payload(), pair.privateKey);
    expect(decodeBusinessLicense(key, [pub], SHOP_B)).toMatchObject({ ok: false });
    expect(decodeBusinessLicense(key, [pub], SHOP_B)).toMatchObject({ error: expect.stringContaining('başka bir işletme') });
  });

  it('yükü (limit/işletme) değiştirilmiş anahtar reddedilir', () => {
    const [a, , c] = signBusinessLicense(payload(), pair.privateKey).split('.');
    for (const forgedPayload of [payload({ limits: { ...DEFAULT_LIMITS, stockItems: 99999 } }), payload({ shopId: SHOP_B })]) {
      const forged = Buffer.from(JSON.stringify(forgedPayload)).toString('base64url');
      expect(decodeBusinessLicense(`${a}.${forged}.${c}`, [pub])).toMatchObject({ ok: false });
    }
  });

  it('başka anahtarla imzalanmış, açık anahtarsız, boş ve yanlış önekli anahtar reddedilir', () => {
    const other = generateKeyPairSync('ed25519').privateKey;
    expect(decodeBusinessLicense(signBusinessLicense(payload(), other), [pub])).toMatchObject({ ok: false });
    expect(decodeBusinessLicense(signBusinessLicense(payload(), pair.privateKey), [])).toMatchObject({ ok: false });
    expect(decodeBusinessLicense('', [pub])).toMatchObject({ ok: false });
    // Kurulum lisansı (STL1) işletme lisansı olarak kabul edilmez.
    const install = signLicense(
      { v: 1, id: 'LI-1', licensee: 'X', maxBusinesses: 1, expiresAt: null, features: null, issuedAt: '2026-01-01' },
      pair.privateKey,
    );
    expect(decodeBusinessLicense(install, [pub])).toMatchObject({ ok: false });
    expect(decodeLicense(signBusinessLicense(payload(), pair.privateKey), [pub])).toMatchObject({ ok: false });
  });

  it('biçimi bozuk yük imzalanamaz', () => {
    expect(() => signBusinessLicense(payload({ shopId: 'x' }), pair.privateKey)).toThrow();
    expect(() => signBusinessLicense(payload({ expiresAt: '1.1.2027' }), pair.privateKey)).toThrow();
    expect(() => signBusinessLicense(payload({ limits: { ...DEFAULT_LIMITS, customers: -3 } }), pair.privateKey)).toThrow();
    expect(() => signBusinessLicense(payload({ features: ['uydurma'] }), pair.privateKey)).toThrow();
  });
});

describe('LicenseSigner (imzalama anahtarı)', () => {
  const privPem = pair.privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;

  afterEach(() => {
    delete process.env.LICENSE_SIGNING_KEY;
  });

  it('anahtar yokken yapılandırılmamış der ve imzalamaz', () => {
    const s = new LicenseSigner();
    expect(s.configured).toBe(false);
    expect(s.reason).toContain('yapılandırılmamış');
    expect(() => s.withKey(() => 1)).toThrow();
    expect(s.publicKeyPem()).toBeNull();
  });

  it('PEM ortam değişkeninden okur; yalnız açık anahtarı verir', () => {
    process.env.LICENSE_SIGNING_KEY = privPem;
    const s = new LicenseSigner();
    expect(s.configured).toBe(true);
    expect(s.publicKeyPem()).toBe(pubPem);
    expect(JSON.stringify({ a: s.publicKeyPem(), b: s.reason })).not.toContain('PRIVATE');
  });

  it('PEM dosya yolu ve base64 DER de kabul edilir', () => {
    const dir = mkdtempSync(join(tmpdir(), 'stsig-'));
    const file = join(dir, 'k.pem');
    writeFileSync(file, privPem);
    expect(LicenseSigner.parse(file)).not.toBeNull();
    const der = pair.privateKey.export({ type: 'pkcs8', format: 'der' }) as Buffer;
    expect(LicenseSigner.parse(der.toString('base64'))).not.toBeNull();
  });

  it('.env biçimi: PEM tek satırda \\n ile yazılabilir', () => {
    expect(LicenseSigner.parse(privPem.trim().replace(/\n/g, '\\n'))).not.toBeNull();
  });

  it('Ed25519 olmayan ya da bozuk anahtar reddedilir ve hata iletisi anahtarı sızdırmaz', () => {
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
    expect(LicenseSigner.parse(rsa)).toBeNull();
    process.env.LICENSE_SIGNING_KEY = '-----BEGIN PRIVATE KEY-----\nSIRRIN-PARCASI\n-----END PRIVATE KEY-----';
    const s = new LicenseSigner();
    expect(s.configured).toBe(false);
    expect(s.reason ?? '').not.toContain('SIRRIN-PARCASI');
  });
});

