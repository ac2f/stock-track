import { BadRequestException } from '@nestjs/common';
import { UsersService } from '../users/users.service';
import * as bcrypt from 'bcrypt';
import { IdentityService, RESET_TTL_MS, sha256 } from './identity.service';

interface Tok { user_id: string; purpose: string; hash: string; expires: Date; used: boolean }

/** auth_tokens / user_sessions sorgularını bellekte yorumlayan küçük sahte veritabanı. */
function fakeDs() {
  const tokens: Tok[] = [];
  const sessionsByUser = new Map<string, string[]>();
  const updates: Record<string, unknown>[] = [];
  const query = jest.fn(async (sql: string, p: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ').trim();
    if (s.startsWith('INSERT INTO auth_tokens')) {
      tokens.push({ user_id: p[0] as string, purpose: p[1] as string, hash: p[2] as string, expires: p[3] as Date, used: false });
      return [];
    }
    if (/^UPDATE auth_tokens SET used_at = now\(\) WHERE user_id/.test(s)) {
      for (const t of tokens) if (t.user_id === p[0] && (p[1] === undefined ? !/purpose = 'password_reset'/.test(s) || t.purpose === 'password_reset' : t.purpose === p[1]) && !t.used) t.used = true;
      return [];
    }
    if (s.startsWith('SELECT user_id FROM auth_tokens')) {
      return tokens.filter((t) => t.hash === p[0] && t.purpose === p[1] && !t.used && t.expires > new Date()).map((t) => ({ user_id: t.user_id }));
    }
    if (s.startsWith('UPDATE auth_tokens SET used_at = now(), updated_at = now() WHERE token_hash')) {
      const hit = tokens.filter((t) => t.hash === p[0] && t.purpose === p[1] && !t.used && t.expires > new Date());
      hit.forEach((t) => (t.used = true));
      return [hit.map((t) => ({ user_id: t.user_id })), hit.length];
    }
    if (s.startsWith('SELECT count(*) AS total')) {
      const l = sessionsByUser.get(p[0] as string) ?? [];
      return [{ total: String(l.length), same: String(l.filter((x) => x === p[1]).length) }];
    }
    return [];
  });
  return {
    tokens, sessionsByUser, updates, query,
    getRepository: () => ({ update: jest.fn(async (_id: string, patch: Record<string, unknown>) => void updates.push(patch)) }),
  };
}

async function setup() {
  const ds = fakeDs();
  const user = { id: 'u1', email: 'ali.usta@firma.com', fullName: 'Ali Usta', isActive: true, passwordHash: await bcrypt.hash('Eski-Parola-77', 4) };
  const users = {
    findByEmailWithPassword: jest.fn(async (e: string) => (e.trim().toLowerCase() === user.email ? user : null)),
    findById: jest.fn(async (id: string) => (id === user.id ? user : null)),
  };
  const sessions = { revokeOwnOthers: jest.fn(async () => 3) };
  const audit = { record: jest.fn(async (_a: { action: string }) => undefined) };
  const mail = { send: jest.fn(async (_m: { to: string; subject: string; text: string }) => true), configured: true, provider: 'smtp' };
  const config = { get: () => 'http://localhost:5173/portal' };
  const svc = new IdentityService(ds as never, users as never, sessions as never, audit as never, mail as never, config as never);
  return { svc, ds, user, users, sessions, audit, mail };
}

/** Gönderilen e-postadaki bağlantıdan ham belirteç. */
const tokenFromMail = (mail: { send: jest.Mock<Promise<boolean>, [{ text: string }]> }): string => {
  const text = mail.send.mock.calls.at(-1)![0].text;
  return /token=([A-Za-z0-9_-]+)/.exec(text)![1];
};

describe('şifremi unuttum', () => {
  it('kayıtsız e-posta: sessizce biter (belirteç yok, e-posta yok); kayıtlıyla aynı sonuç', async () => {
    const { svc, ds, mail } = await setup();
    await expect(svc.requestPasswordReset('yok@firma.com', '1.2.3.4')).resolves.toBeUndefined();
    expect(ds.tokens).toHaveLength(0);
    expect(mail.send).not.toHaveBeenCalled();
    await expect(svc.requestPasswordReset('ali.usta@firma.com', '1.2.3.4')).resolves.toBeUndefined();
    expect(mail.send).toHaveBeenCalledTimes(1);
  });

  it('pasif hesap için belirteç üretilmez', async () => {
    const { svc, ds, user, mail } = await setup();
    user.isActive = false;
    await svc.requestPasswordReset(user.email, 'x');
    expect(ds.tokens).toHaveLength(0);
    expect(mail.send).not.toHaveBeenCalled();
  });

  it('veritabanında yalnız SHA-256 özeti durur; ham belirteç hiçbir yerde saklanmaz, denetime yazılmaz', async () => {
    const { svc, ds, mail, audit } = await setup();
    await svc.requestPasswordReset('ali.usta@firma.com', '1.2.3.4');
    const raw = tokenFromMail(mail);
    expect(raw.length).toBeGreaterThanOrEqual(43);
    expect(ds.tokens[0].hash).toBe(sha256(raw));
    expect(JSON.stringify(ds.query.mock.calls)).not.toContain(raw);
    expect(JSON.stringify(audit.record.mock.calls)).not.toContain(raw);
    expect(audit.record.mock.calls[0][0]).toMatchObject({ action: 'password.reset_requested' });
  });

  it('ömrü 30 dakika', async () => {
    const { svc, ds } = await setup();
    const before = Date.now();
    await svc.requestPasswordReset('ali.usta@firma.com', 'x');
    const life = ds.tokens[0].expires.getTime() - before;
    expect(life).toBeGreaterThan(RESET_TTL_MS - 5000);
    expect(life).toBeLessThanOrEqual(RESET_TTL_MS + 5000);
  });

  it('yeni istek eski bağlantıyı geçersiz kılar', async () => {
    const { svc, mail } = await setup();
    await svc.requestPasswordReset('ali.usta@firma.com', 'x');
    const first = tokenFromMail(mail);
    await svc.requestPasswordReset('ali.usta@firma.com', 'x');
    await expect(svc.resetPassword(first, 'Yepyeni-Parola-91')).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.resetPassword(tokenFromMail(mail), 'Yepyeni-Parola-91')).resolves.toBeUndefined();
  });
});

describe('şifre sıfırlama', () => {
  it('başarıda parola değişir, TÜM oturumlar kapanır, denetim yazılır, bildirim gider', async () => {
    const { svc, mail, sessions, audit, ds } = await setup();
    await svc.requestPasswordReset('ali.usta@firma.com', 'x');
    await svc.resetPassword(tokenFromMail(mail), 'Yepyeni-Parola-91');
    const patch = ds.updates[0] as { passwordHash: string; passwordChangedAt: Date };
    expect(await bcrypt.compare('Yepyeni-Parola-91', patch.passwordHash)).toBe(true);
    expect(patch.passwordChangedAt).toBeInstanceOf(Date);
    expect(sessions.revokeOwnOthers).toHaveBeenCalledWith('u1', null, 'password'); // null: hiçbir oturum korunmaz
    expect(audit.record.mock.calls.map((c) => c[0].action)).toContain('password.reset');
    expect(mail.send).toHaveBeenCalledTimes(2); // bağlantı + "şifreniz değişti"
  });

  it('TEK KULLANIM: aynı bağlantı ikinci kez geçmez', async () => {
    const { svc, mail } = await setup();
    await svc.requestPasswordReset('ali.usta@firma.com', 'x');
    const t = tokenFromMail(mail);
    await svc.resetPassword(t, 'Yepyeni-Parola-91');
    await expect(svc.resetPassword(t, 'Baska-Parola-1234')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('eşzamanlı iki istek: yalnız biri kazanır', async () => {
    const { svc, mail, ds } = await setup();
    await svc.requestPasswordReset('ali.usta@firma.com', 'x');
    const t = tokenFromMail(mail);
    const r = await Promise.allSettled([svc.resetPassword(t, 'Yepyeni-Parola-91'), svc.resetPassword(t, 'Yepyeni-Parola-92')]);
    expect(r.filter((x) => x.status === 'fulfilled').length).toBe(1);
    expect(ds.updates.filter((u) => 'passwordHash' in u)).toHaveLength(1);
  });

  it('süresi dolmuş bağlantı reddedilir', async () => {
    const { svc, mail, ds } = await setup();
    await svc.requestPasswordReset('ali.usta@firma.com', 'x');
    ds.tokens[0].expires = new Date(Date.now() - 1000);
    await expect(svc.resetPassword(tokenFromMail(mail), 'Yepyeni-Parola-91')).rejects.toThrow(/geçersiz ya da süresi/);
  });

  it('uydurma / kısa / başka amaçlı belirteç reddedilir', async () => {
    const { svc, ds } = await setup();
    await expect(svc.resetPassword('x'.repeat(43), 'Yepyeni-Parola-91')).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.resetPassword('', 'Yepyeni-Parola-91')).rejects.toBeInstanceOf(BadRequestException);
    // e-posta doğrulama belirteci şifre sıfırlamaya yaramaz
    const raw = await svc.issueToken('u1', 'email_verify', 60_000);
    expect(ds.tokens).toHaveLength(1);
    await expect(svc.resetPassword(raw, 'Yepyeni-Parola-91')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('zayıf yeni parola reddedilir ve belirteç YANMAZ', async () => {
    const { svc, mail } = await setup();
    await svc.requestPasswordReset('ali.usta@firma.com', 'x');
    const t = tokenFromMail(mail);
    await expect(svc.resetPassword(t, 'password1234')).rejects.toThrow(/yaygın/);
    await expect(svc.resetPassword(t, 'ali.usta-2026')).rejects.toThrow(/e-posta/);
    await expect(svc.resetPassword(t, 'Yepyeni-Parola-91')).resolves.toBeUndefined();
  });
});

describe('şifre değiştirme', () => {
  const me = { id: 'u1', email: 'ali.usta@firma.com', role: 'employee', fullName: 'Ali Usta', sessionId: 'sess-1' };

  it('mevcut parola yanlış → 400 (401 değil: istemci çıkış yapmasın)', async () => {
    const { svc, ds } = await setup();
    await expect(svc.changePassword(me, { currentPassword: 'yanlis-parola', newPassword: 'Yepyeni-Parola-91' })).rejects.toBeInstanceOf(BadRequestException);
    expect(ds.updates).toHaveLength(0);
  });

  it('kural ihlali ve eskisiyle aynı parola reddedilir', async () => {
    const { svc } = await setup();
    await expect(svc.changePassword(me, { currentPassword: 'Eski-Parola-77', newPassword: 'kisa1' })).rejects.toThrow(/en az 10/);
    await expect(svc.changePassword(me, { currentPassword: 'Eski-Parola-77', newPassword: 'Eski-Parola-77' })).rejects.toThrow(/aynı/);
  });

  it('öntanımlı: diğer oturumlar kapanır, bu oturum korunur; seçenek kapalıysa hiçbiri kapanmaz', async () => {
    const a = await setup();
    const r = await a.svc.changePassword(me, { currentPassword: 'Eski-Parola-77', newPassword: 'Yepyeni-Parola-91' });
    expect(r).toEqual({ ok: true, revokedSessions: 3 });
    expect(a.sessions.revokeOwnOthers).toHaveBeenCalledWith('u1', 'sess-1', 'password');
    // passwordChangedAt'e DOKUNULMAZ: bu oturumun belgeleri de düşerdi
    expect(a.ds.updates[0]).not.toHaveProperty('passwordChangedAt');

    const b = await setup();
    await b.svc.changePassword(me, { currentPassword: 'Eski-Parola-77', newPassword: 'Yepyeni-Parola-91', revokeOthers: false });
    expect(b.sessions.revokeOwnOthers).not.toHaveBeenCalled();
  });

  it('başka kullanıcının oturumuyla (kimlik uyuşmazlığı) değiştirilemez', async () => {
    const { svc } = await setup();
    await expect(svc.changePassword({ ...me, id: 'baska' }, { currentPassword: 'Eski-Parola-77', newPassword: 'Yepyeni-Parola-91' })).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('e-posta doğrulama', () => {
  it('bağlantı tek kullanımlık; denetim yazılır', async () => {
    const { svc, mail, audit } = await setup();
    expect(await svc.sendVerification('u1')).toBe(true);
    const t = tokenFromMail(mail);
    await expect(svc.verifyEmail(t)).resolves.toEqual({ ok: true });
    await expect(svc.verifyEmail(t)).rejects.toBeInstanceOf(BadRequestException);
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'email.verified' }));
  });

  it('e-posta gönderilemese de sendVerification fırlatmaz', async () => {
    const { svc, mail } = await setup();
    mail.send.mockResolvedValueOnce(false);
    await expect(svc.sendVerification('u1')).resolves.toBe(false);
    await expect(svc.sendVerification('yok')).resolves.toBe(false);
  });
});

describe('yeni cihaz uyarısı', () => {
  it('yalnız daha önce görülmemiş etiket için; ilk giriş (oturum geçmişi yok) uyarı sayılmaz', async () => {
    const { svc, ds } = await setup();
    expect(await svc.isNewDevice('u1', 'Chrome · Windows')).toBe(false); // hiç oturum yok
    ds.sessionsByUser.set('u1', ['Chrome · Windows']);
    expect(await svc.isNewDevice('u1', 'Chrome · Windows')).toBe(false);
    expect(await svc.isNewDevice('u1', 'Safari · iOS')).toBe(true);
  });

  it('uyarı e-postası cihaz, IP ve zaman içerir; denetim yazılır', async () => {
    const { svc, mail, audit } = await setup();
    svc.notifyNewDevice({ id: 'u1', email: 'ali.usta@firma.com', fullName: 'Ali Usta' }, 'Safari · iOS', '203.0.113.5');
    await Promise.resolve();
    const text = mail.send.mock.calls[0][0].text;
    expect(text).toContain('Safari · iOS');
    expect(text).toContain('203.0.113.5');
    expect(text).toMatch(/Zaman: /);
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'login.new_device' }));
  });
});

describe('parola ya da e-posta değişince bekleyen sıfırlama bağlantısı', () => {
  it('parola değişince önceden istenmiş bağlantı işlemez', async () => {
    const { svc, mail } = await setup();
    await svc.requestPasswordReset('ali.usta@firma.com', '1.2.3.4');
    const t = tokenFromMail(mail);
    await svc.changePassword({ id: 'u1', email: 'ali.usta@firma.com' } as never, { currentPassword: 'Eski-Parola-77', newPassword: 'Yepyeni-Parola-91' });
    await expect(svc.resetPassword(t, 'Baska-Parola-1234')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('sistem sahibi e-postayı ya da parolayı değiştirince de; yalnız ad değişince bağlantı yaşar', async () => {
    const query = jest.fn(async (_s: string, _p: unknown[]) => []);
    const repo = {
      manager: { query },
      findOne: jest.fn(async () => ({ id: 'u1', email: 'eski@x.local', fullName: 'A' })),
      save: jest.fn(async (u: unknown) => u),
      createQueryBuilder: () => ({ addSelect: () => ({ where: () => ({ getOne: async () => null }) }) }),
    };
    const users = new UsersService(repo as never);
    await users.update('u1', { fullName: 'B', email: 'ESKI@x.local' } as never);
    expect(query).not.toHaveBeenCalled();
    await users.update('u1', { email: 'yeni@x.local' } as never);
    await users.update('u1', { password: 'Yepyeni-Parola-91' } as never);
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[0][0]).toMatch(/password_reset/);
  });
});
