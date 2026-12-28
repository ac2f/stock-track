import { describe, expect, it } from 'vitest';
import { isFailedQuery } from './failedQueries';

const q = (over: { status?: string; data?: unknown; http?: number; seen?: number; ambient?: boolean }) =>
  ({
    state: { status: over.status ?? 'error', data: over.data, error: over.http ? { response: { status: over.http } } : new Error('Network Error') },
    meta: over.ambient ? { ambient: true } : undefined,
    getObserversCount: () => over.seen ?? 1,
  }) as unknown as Parameters<typeof isFailedQuery>[0];

describe('yüklenemeyen sorgu', () => {
  it('sunucu hatası, aşırı istek ve kopan bağlantı sayılır', () => {
    for (const http of [500, 502, 503, 408, 429, undefined]) expect(isFailedQuery(q({ http })), String(http)).toBe(true);
  });

  it('yetki reddi ve bulunamayan kayıt sayılmaz', () => {
    for (const http of [400, 401, 403, 404]) expect(isFailedQuery(q({ http })), String(http)).toBe(false);
  });

  it('başarılı, eski verisi duran, ekranda olmayan ve kabuğa ait sorgu sayılmaz', () => {
    expect(isFailedQuery(q({ status: 'success', data: [] }))).toBe(false);
    expect(isFailedQuery(q({ status: 'pending' }))).toBe(false);
    expect(isFailedQuery(q({ http: 500, data: [] }))).toBe(false);
    expect(isFailedQuery(q({ http: 500, seen: 0 }))).toBe(false);
    expect(isFailedQuery(q({ http: 500, ambient: true }))).toBe(false);
  });
});
