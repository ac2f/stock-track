import { HttpException } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { AllExceptionsFilter } from './all-exceptions.filter';
import { errorReporter } from '../errors/error-reporter';

function host(url: string, extra: Record<string, unknown> = {}) {
  const res: any = { status: jest.fn().mockReturnThis(), json: jest.fn() };
  const req: any = { method: 'POST', url, originalUrl: url, id: 'req-12345678', route: { path: '/api/v1/sales/:id' }, baseUrl: '', ...extra };
  return { res, h: { switchToHttp: () => ({ getResponse: () => res, getRequest: () => req }) } as any };
}

describe('Genel hata filtresi: hata raporlama', () => {
  beforeEach(() => {
    errorReporter.clear();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('beklenmeyen hata kaydedilir: rota şablonu, istek kimliği; yanıtta istek kimliği, iç ayrıntı yok', () => {
    const { res, h } = host('/api/v1/sales/0b0c1d2e-1111-2222-3333-444455556666?x=1');
    new AllExceptionsFilter().catch(new TypeError('beklenmedik parola=Gizli123'), h);
    const [rec] = errorReporter.list();
    expect(rec.route).toBe('/api/v1/sales/:id');
    expect(rec.requestId).toBe('req-12345678');
    expect(rec.status).toBe(500);
    expect(rec.message).not.toContain('Gizli123');
    const body = res.json.mock.calls[0][0];
    expect(body.requestId).toBe('req-12345678');
    expect(body.message).toBe('Beklenmeyen bir hata oluştu.');
  });

  it('4xx (istemci hatası) raporlanmaz', () => {
    const { h } = host('/api/v1/sales');
    new AllExceptionsFilter().catch(new HttpException('yok', 404), h);
    expect(errorReporter.list()).toHaveLength(0);
  });
});

/** 500 dönünce çevrimdışı kuyruk kaydı sonsuza dek deniyor, kullanıcı neyi düzelteceğini bilmiyordu. */
describe('veritabanının yazamadığı değer 400 ve anlaşılır sözle döner', () => {
  it.each([
    ['22003', /sayı çok büyük/],
    ['22001', /çok uzun/],
    ['22008', /tarih geçersiz/],
    ['22021', /metin kaydedilemiyor/],
  ])('%s', (code, message) => {
    const { res, h } = host('/api/v1/sales');
    new AllExceptionsFilter().catch(new QueryFailedError('INSERT', [], Object.assign(new Error('x'), { code })), h);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json.mock.calls[0][0].message).toMatch(message);
  });
});
