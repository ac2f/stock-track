import { of, lastValueFrom } from 'rxjs';
import { IdempotencyInterceptor } from './idempotency.interceptor';
import { hasSecret } from './secret-response';

describe('gizli yanıtlar tekrar koruması tablosuna yazılmaz', () => {
  it('oturum belgesi, kurtarma kodu, iki adım anahtarı, yerel sunucu anahtarı tanınır', () => {
    expect(hasSecret({ success: true, data: { accessToken: 'a', refreshToken: 'b' } })).toBe(true);
    expect(hasSecret({ data: { status: 'active', auth: { accessToken: 'a' } } })).toBe(true);
    expect(hasSecret({ data: { twoFactorRequired: true, twoFactorToken: 't' } })).toBe(true);
    expect(hasSecret({ data: { recoveryCodes: ['x'] } })).toBe(true);
    expect(hasSecret({ data: { secret: 's', otpauthUri: 'otpauth://' } })).toBe(true);
    expect(hasSecret({ data: { replica: {}, token: 'str_abc' } })).toBe(true);
    // Paylaşım bağlantısı ve sıradan kayıt saklanır: çevrimdışı kuyruğun tekrarı bozulmasın.
    expect(hasSecret({ data: { id: '1', token: 'paylasim' } })).toBe(false);
    expect(hasSecret({ data: [{ id: '1' }] })).toBe(false);
    expect(hasSecret(null)).toBe(false);
  });

  it('gizli yanıtta anahtar bırakılır, sıradan yanıt saklanır', async () => {
    const run = async (body: unknown) => {
      const store = { begin: jest.fn(async () => ({ kind: 'new' })), finish: jest.fn(), abandon: jest.fn() };
      const req = { method: 'POST', headers: { 'idempotency-key': 'anahtar-12345' }, url: '/x' };
      const ctx = { getType: () => 'http', switchToHttp: () => ({ getRequest: () => req, getResponse: () => ({ statusCode: 200, setHeader: jest.fn() }) }) };
      const out = await lastValueFrom(new IdempotencyInterceptor(store as never).intercept(ctx as never, { handle: () => of(body) }));
      expect(out).toBe(body);
      return store;
    };
    const secret = await run({ data: { accessToken: 'a' } });
    expect(secret.finish).not.toHaveBeenCalled();
    expect(secret.abandon).toHaveBeenCalledWith('anahtar-12345');
    const plain = await run({ data: { id: '1' } });
    expect(plain.finish).toHaveBeenCalled();
  });
});
