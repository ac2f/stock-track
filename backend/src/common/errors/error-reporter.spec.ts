import { ErrorReporter, WEBHOOK_PER_MINUTE, WEBHOOK_REPEAT_MS, requestIdMiddleware, routeOf, scrub } from './error-reporter';
import { ClientErrorsController, ErrorsAdminController } from './errors.controller';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { RATE_LIMIT_KEY } from '../cache/rate-limit';

function make(url: string | null = 'https://hooks.example/x') {
  let t = 1_000_000;
  const sent: { url: string; body: any }[] = [];
  const rep = new ErrorReporter(
    () => url ?? undefined,
    async (u, b) => void sent.push({ url: u, body: b }),
    () => t,
  );
  return { rep, sent, tick: (ms: number) => (t += ms) };
}

describe('Hata raporlayıcı', () => {
  beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  it('rota kimlikleri ve sorgu dizesi atılır', () => {
    expect(routeOf('/api/v1/customers/0b0c1d2e-1111-2222-3333-444455556666/payments?token=abc#x')).toBe('/api/v1/customers/:id/payments');
  });

  it('iletideki jeton, parola ve e-posta temizlenir', () => {
    const s = scrub('Authorization: Bearer abcdef123456 kişi a.b@firma.com password=Gizli123 eyJhbGciOiJIUzI1.eyJzdWIiOiIxMjM0.abcdEFGH', 500);
    expect(s).not.toMatch(/abcdef123456|a\.b@firma|Gizli123|eyJhbGci/);
  });

  it('aynı hata tek kayıtta birleşir ve sayaç artar', () => {
    const { rep } = make(null);
    const e = { source: 'server' as const, name: 'TypeError', message: 'x undefined', method: 'GET', route: '/api/v1/a/0b0c1d2e-1111-2222-3333-444455556666', stack: 'TypeError: x\n    at f (a.js:1:1)' };
    rep.report(e);
    rep.report({ ...e, route: '/api/v1/a/11111111-1111-2222-3333-444455556666' });
    const l = rep.list();
    expect(l).toHaveLength(1);
    expect(l[0].count).toBe(2);
  });

  it('webhook: aynı hata için aralıkla, toplamda dakikada sınırlı gider; sonra yeniden gider', () => {
    const { rep, sent, tick } = make();
    const e = { source: 'server' as const, name: 'Error', message: 'a', route: '/r' };
    rep.report(e);
    rep.report(e);
    expect(sent).toHaveLength(1);
    tick(WEBHOOK_REPEAT_MS + 1);
    rep.report(e);
    expect(sent).toHaveLength(2);
    for (let i = 0; i < 30; i++) rep.report({ ...e, message: 'farklı ' + i });
    expect(sent.length).toBeLessThanOrEqual(WEBHOOK_PER_MINUTE + 1) // ilk gönderim önceki pencerede;
  });

  it('webhook adresi yoksa ya da http(s) değilse hiçbir şey gönderilmez; yük gövde/parola içermez', () => {
    const none = make(null);
    none.rep.report({ source: 'server', message: 'm' });
    const bad = make('file:///etc/passwd');
    bad.rep.report({ source: 'server', message: 'm' });
    expect(none.sent).toHaveLength(0);
    expect(bad.sent).toHaveLength(0);
    const ok = make();
    ok.rep.report({ source: 'server', message: 'm', userId: 'u1', shopId: 's1', requestId: 'r1' });
    expect(JSON.stringify(ok.sent[0].body)).not.toMatch(/stack/);
  });

  it('liste en fazla 100 kayıt tutar', () => {
    const { rep } = make(null);
    for (let i = 0; i < 130; i++) rep.report({ source: 'client', message: 'hata ' + i });
    expect(rep.list()).toHaveLength(100);
  });

  it('istek kimliği: uygun gelen başlık korunur, uygunsuz olan yenilenir', () => {
    const set = jest.fn();
    const req: any = { headers: { 'x-request-id': 'abc-12345678' } };
    requestIdMiddleware(req, { setHeader: set } as any, () => undefined);
    expect(req.id).toBe('abc-12345678');
    const req2: any = { headers: { 'x-request-id': 'x y\n<script>' } };
    requestIdMiddleware(req2, { setHeader: set } as any, () => undefined);
    expect(req2.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('istemci hata ucu herkese açık ama hız sınırlı; son hatalar listesi yalnız sistem sahibine', () => {
    const post = ClientErrorsController.prototype.report;
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, post)).toBe(true);
    expect(Reflect.getMetadata(RATE_LIMIT_KEY, post)[0].by).toBe('ip');
    expect(Reflect.getMetadata(ROLES_KEY, ErrorsAdminController)).toEqual(['owner']);
  });
});
