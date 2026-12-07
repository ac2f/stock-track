import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { DeviceLimitException } from '../licensing/sessions.service';
import { TWO_FACTOR_TOKEN_MAX_ATTEMPTS } from '../identity/two-factor.service';
import { sha256 } from '../identity/identity.service';
import { AuthService } from './auth.service';

interface Tok { id: string; user_id: string; hash: string; used: boolean; verified: boolean; attempts: number; expires: Date }

function setup(opts: { enabled?: boolean; codeOk?: boolean; openError?: Error } = {}) {
  const user = { id: 'u1', email: 'a@x.local', fullName: 'A', role: 'employee', isActive: true, kind: 'business' };
  const tokens: Tok[] = [];
  const query = jest.fn(async (sql: string, p: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ');
    if (s.startsWith('SELECT id, user_id, verified_at FROM auth_tokens')) {
      return tokens.filter((t) => t.hash === p[0] && !t.used && t.expires > new Date()).map((t) => ({ id: t.id, user_id: t.user_id, verified_at: t.verified ? new Date() : null }));
    }
    if (s.startsWith('UPDATE auth_tokens SET attempts')) {
      const t = tokens.find((x) => x.id === p[0] && !x.used)!;
      t.attempts++;
      if (t.attempts >= (p[1] as number)) t.used = true;
      return [];
    }
    if (s.startsWith('UPDATE auth_tokens SET verified_at')) return void (tokens.find((x) => x.id === p[0])!.verified = true);
    if (s.startsWith('UPDATE auth_tokens SET used_at = now(), updated_at = now() WHERE id')) {
      const t = tokens.find((x) => x.id === p[0] && !x.used);
      if (t) t.used = true;
      return [t ? [{ id: t.id }] : [], t ? 1 : 0];
    }
    if (s.startsWith('UPDATE auth_tokens SET used_at = NULL')) return void (tokens.find((x) => x.id === p[0])!.used = false);
    return [];
  });
  const users = { findByEmailWithPassword: jest.fn(), findById: jest.fn(async () => user) };
  const sessions = {
    open: jest.fn(async () => {
      if (opts.openError) throw opts.openError;
      return { id: 'sess-1' };
    }),
  };
  const identity = {
    issueToken: jest.fn(async () => {
      tokens.push({ id: `t${tokens.length}`, user_id: 'u1', hash: sha256('ARA-BELIRTEC'), used: false, verified: false, attempts: 0, expires: new Date(Date.now() + 60_000) });
      return 'ARA-BELIRTEC';
    }),
    isNewDevice: jest.fn(async () => false),
    notifyNewDevice: jest.fn(),
  };
  const twoFactor = { isEnabled: jest.fn(async () => opts.enabled ?? true), verifyCode: jest.fn(async () => (opts.codeOk === false ? null : ('totp' as const))) };
  const audit = { record: jest.fn(async () => undefined) };
  const jwt = { signAsync: jest.fn(async () => 'jwt') };
  const config = { get: () => ({ accessSecret: 'a', refreshSecret: 'r', accessExpiresIn: '15m', refreshExpiresIn: '7d' }) };
  const throttle = { assertAllowed: jest.fn(), failed: jest.fn() };
  const auth = new AuthService(users as never, jwt as never, config as never, throttle as never, sessions as never, identity as never, twoFactor as never, audit as never, { query } as never);
  return { auth, sessions, tokens, twoFactor, identity, user };
}

const tokenDto = (extra: object = {}) => ({ twoFactorToken: 'ARA-BELIRTEC', ...extra });

describe('girişin ikinci adımı', () => {
  it('2FA açıkken tamamlanmamış girişte OTURUM / BELGE VERİLMEZ', async () => {
    const { auth, sessions, tokens, identity } = setup();
    (auth as unknown as { usersService: { findByEmailWithPassword: jest.Mock } }).usersService.findByEmailWithPassword.mockResolvedValue({
      id: 'u1', email: 'a@x.local', fullName: 'A', role: 'employee', isActive: true,
      passwordHash: await require('bcrypt').hash('Dogru-Parola-1', 4),
    });
    const r = await auth.login({ email: 'a@x.local', password: 'Dogru-Parola-1' }, '1.1.1.1');
    expect(r).toEqual({ twoFactorRequired: true, twoFactorToken: 'ARA-BELIRTEC' });
    expect(r).not.toHaveProperty('accessToken');
    expect(r).not.toHaveProperty('refreshToken');
    expect(sessions.open).not.toHaveBeenCalled(); // cihaz limiti / oturum kaydı ikinci adımdan sonra
    expect(tokens).toHaveLength(1);
    expect(identity.issueToken).toHaveBeenCalledWith('u1', 'two_factor_login', 5 * 60_000, '1.1.1.1');
  });

  it('doğru kod: oturum açılır; ara belirteç TEK KULLANIMLIK', async () => {
    const { auth, sessions, identity } = setup();
    await identity.issueToken();
    const r = await auth.completeTwoFactor(tokenDto({ code: '123456' }) as never, '1.1.1.1', 'Mozilla/5.0 Chrome/120 Windows');
    expect(r.accessToken).toBe('jwt');
    expect(sessions.open).toHaveBeenCalledTimes(1);
    await expect(auth.completeTwoFactor(tokenDto({ code: '123456' }) as never, '1.1.1.1')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(sessions.open).toHaveBeenCalledTimes(1);
  });

  it('eşzamanlı iki istek aynı belirteçle yalnız BİR oturum açar', async () => {
    const { auth, sessions, identity } = setup();
    await identity.issueToken();
    const r = await Promise.allSettled([
      auth.completeTwoFactor(tokenDto({ code: '123456' }) as never),
      auth.completeTwoFactor(tokenDto({ code: '123456' }) as never),
    ]);
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(sessions.open).toHaveBeenCalledTimes(1);
  });

  it('yanlış kod: 401; 5 yanlıştan sonra belirteç ölür (doğru kod bile geçmez)', async () => {
    const { auth, sessions, identity, twoFactor } = setup({ codeOk: false });
    await identity.issueToken();
    for (let i = 0; i < TWO_FACTOR_TOKEN_MAX_ATTEMPTS; i++) {
      await expect(auth.completeTwoFactor(tokenDto({ code: '000000' }) as never)).rejects.toThrow(/kodu hatalı/);
    }
    twoFactor.verifyCode.mockResolvedValue('totp');
    await expect(auth.completeTwoFactor(tokenDto({ code: '123456' }) as never)).rejects.toThrow(/süresi doldu/);
    expect(sessions.open).not.toHaveBeenCalled();
  });

  it('süresi dolmuş / uydurma belirteç reddedilir', async () => {
    const { auth, tokens, identity } = setup();
    await expect(auth.completeTwoFactor({ twoFactorToken: 'uydurma', code: '123456' } as never)).rejects.toBeInstanceOf(UnauthorizedException);
    await identity.issueToken();
    tokens[0].expires = new Date(Date.now() - 1);
    await expect(auth.completeTwoFactor(tokenDto({ code: '123456' }) as never)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('kod verilmeden ilk denemede 400', async () => {
    const { auth, identity } = setup();
    await identity.issueToken();
    await expect(auth.completeTwoFactor(tokenDto() as never)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('cihaz limiti dolu (409): belirteç ve kabul edilmiş kod korunur, yeniden denemede kod istenmez', async () => {
    const limit = new DeviceLimitException('dolu', { groups: [], sessions: [] });
    const { auth, sessions, identity, twoFactor } = setup({ openError: limit });
    await identity.issueToken();
    await expect(auth.completeTwoFactor(tokenDto({ code: '123456' }) as never)).rejects.toBe(limit);
    expect(twoFactor.verifyCode).toHaveBeenCalledTimes(1);
    sessions.open.mockResolvedValueOnce({ id: 'sess-2' });
    const r = await auth.completeTwoFactor(tokenDto({ revokeOwnOthers: true }) as never); // kod YOK
    expect(r.accessToken).toBe('jwt');
    expect(twoFactor.verifyCode).toHaveBeenCalledTimes(1);
  });

  it('2FA kapalı kullanıcı doğrudan oturum alır (ara adım yok)', async () => {
    const { auth, sessions } = setup({ enabled: false });
    (auth as unknown as { usersService: { findByEmailWithPassword: jest.Mock } }).usersService.findByEmailWithPassword.mockResolvedValue({
      id: 'u1', email: 'a@x.local', fullName: 'A', role: 'employee', isActive: true, kind: 'business',
      passwordHash: await require('bcrypt').hash('Dogru-Parola-1', 4),
    });
    const r = await auth.login({ email: 'a@x.local', password: 'Dogru-Parola-1' }, '1.1.1.1');
    expect(r).toHaveProperty('accessToken');
    expect(sessions.open).toHaveBeenCalledTimes(1);
  });
});
