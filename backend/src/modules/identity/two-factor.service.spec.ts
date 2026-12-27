import { ConfigService } from '@nestjs/config';
import { CacheService } from '../../common/cache/cache.service';
import { sha256 } from './identity.service';
import { keyFromSecret, seal } from './secret-box';
import { TwoFactorLimitedException, TwoFactorService } from './two-factor.service';
import { base32Decode, base32Encode, generateRecoveryCodes, hotp, normalizeRecoveryCode, totpStep } from './totp';

function memoryCache(): CacheService {
  const config = {
    get: (k: string) => (k === 'redis' ? { url: '', prefix: `t${Math.random().toString(36).slice(2, 8)}`, cacheEnabled: true, connectTimeoutMs: 200 } : undefined),
  } as unknown as ConfigService;
  return new CacheService(config);
}

const REFRESH = 'testrefreshsecret1234567890';
const secretB32 = base32Encode(Buffer.from('12345678901234567890'));
const secret = base32Decode(secretB32);
const codeAt = (step: number) => hotp(secret, step);

/** user_security satırını bellekte tutan sahte DataSource (SELECT ... FOR UPDATE + iki UPDATE). */
function setup(recovery: string[] = []) {
  const row = {
    totp_secret: seal(secretB32, keyFromSecret(REFRESH)) as string | null,
    totp_last_step: null as string | null,
    recovery_hashes: recovery.map((c) => sha256(normalizeRecoveryCode(c))),
    totp_enabled_at: new Date() as Date | null,
  };
  const m = {
    query: jest.fn(async (sql: string, p: unknown[]) => {
      const s = sql.replace(/\s+/g, ' ');
      if (s.startsWith('SELECT totp_secret') && row.totp_enabled_at) return [{ ...row }];
      if (s.startsWith('UPDATE user_security SET totp_last_step')) return void (row.totp_last_step = String(p[1]));
      if (s.startsWith('UPDATE user_security SET recovery_hashes')) return void (row.recovery_hashes = JSON.parse(p[1] as string));
      return [];
    }),
  };
  // SELECT ... FOR UPDATE satır kilidini modeller: işlemler sırayla çalışır.
  let tail: Promise<unknown> = Promise.resolve();
  const ds = {
    transaction: (fn: (m: unknown) => unknown) => {
      const run = tail.then(() => fn(m));
      tail = run.catch(() => undefined);
      return run;
    },
    query: jest.fn(async () => []),
  };
  const audit = { record: jest.fn(async () => undefined) };
  const config = { get: (k: string) => (k === 'jwt.refreshSecret' ? REFRESH : undefined) };
  const svc = new TwoFactorService(ds as never, memoryCache(), audit as never, {} as never, {} as never, config as never);
  return { svc, row, audit };
}

describe('iki adımlı doğrulama: kod doğrulama', () => {
  it('aynı anda gelen yanlış kodlar sınırı birlikte geçemez; doğru kod sayılmaz', async () => {
    const { svc } = setup();
    const out = await Promise.all(Array.from({ length: 40 }, () => svc.verifyCode('u1', '000000').catch((e) => e)));
    expect(out.filter((e) => e instanceof TwoFactorLimitedException)).toHaveLength(30);
    const codes = generateRecoveryCodes(15);
    const other = setup(codes);
    for (const c of codes) expect(await other.svc.verifyCode('u1', c)).toBe('recovery');
  });

  it('güncel kod kabul edilir; aynı kod (aynı adım) ikinci kez REDDEDİLİR', async () => {
    const { svc } = setup();
    const code = codeAt(totpStep(Date.now()));
    expect(await svc.verifyCode('u1', code)).toBe('totp');
    expect(await svc.verifyCode('u1', code)).toBeNull();
  });

  it('boşluklu yazılan kod kabul edilir', async () => {
    const { svc } = setup();
    const c = codeAt(totpStep(Date.now()));
    expect(await svc.verifyCode('u1', `${c.slice(0, 3)} ${c.slice(3)}`)).toBe('totp');
  });

  it('±1 adım kayma kabul; kabul edilen son adımdan ESKİ kod reddedilir', async () => {
    const { svc } = setup();
    const now = totpStep(Date.now());
    expect(await svc.verifyCode('u1', codeAt(now + 1))).toBe('totp');
    // önceki adımın kodu (hâlâ pencerede) artık geri kabul edilmez
    expect(await svc.verifyCode('u1', codeAt(now))).toBeNull();
  });

  it('pencere dışı ve yanlış kod reddedilir', async () => {
    const { svc } = setup();
    const now = totpStep(Date.now());
    expect(await svc.verifyCode('u1', codeAt(now + 5))).toBeNull();
    expect(await svc.verifyCode('u1', '000000')).toBeNull();
    expect(await svc.verifyCode('u1', 'abcdef')).toBeNull();
  });

  it('kurtarma kodu TEK KULLANIMLIK; kullanımı denetime yazılır; diğer kodlar geçerli kalır', async () => {
    const codes = generateRecoveryCodes(10);
    const { svc, row, audit } = setup(codes);
    expect(await svc.verifyCode('u1', codes[3].toUpperCase())).toBe('recovery');
    expect(row.recovery_hashes).toHaveLength(9);
    expect(await svc.verifyCode('u1', codes[3])).toBeNull();
    expect(await svc.verifyCode('u1', codes[4])).toBe('recovery');
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: '2fa.recovery_used' }));
    // denetim kaydında kodun kendisi yok
    expect(JSON.stringify(audit.record.mock.calls)).not.toContain(codes[3]);
  });

  it('2FA açık olmayan kullanıcıda hiçbir kod geçmez', async () => {
    const { svc, row } = setup();
    row.totp_enabled_at = null;
    expect(await svc.verifyCode('u1', codeAt(totpStep(Date.now())))).toBeNull();
  });

  it('anahtar çözülemezse (şifreleme anahtarı değişmiş) güvenli biçimde ret', async () => {
    const { svc, row } = setup();
    row.totp_secret = seal(secretB32, keyFromSecret('baska-anahtar-123456'));
    expect(await svc.verifyCode('u1', codeAt(totpStep(Date.now())))).toBeNull();
  });

  it('hız sınırı: 10 yanlıştan sonra DOĞRU kod bile 429', async () => {
    const { svc } = setup();
    for (let i = 0; i < 10; i++) expect(await svc.verifyCode('u1', '000000')).toBeNull();
    await expect(svc.verifyCode('u1', codeAt(totpStep(Date.now())))).rejects.toBeInstanceOf(TwoFactorLimitedException);
    // başka kullanıcı etkilenmez
    await expect(svc.verifyCode('u2', '000000')).resolves.toBeNull();
  });

  it('eşzamanlı iki istek aynı kodu birlikte tüketemez (FOR UPDATE ile sıralanır; gerçek kilit canlı denemede doğrulandı)', async () => {
    const { svc } = setup();
    const code = codeAt(totpStep(Date.now()));
    const r = await Promise.all([svc.verifyCode('u1', code), svc.verifyCode('u1', code)]);
    expect(r.filter((x) => x === 'totp')).toHaveLength(1);
  });
});
