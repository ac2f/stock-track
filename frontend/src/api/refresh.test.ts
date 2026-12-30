import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';

const store = new Map<string, string>();
const location = { pathname: '/quotes', search: '', href: '' };
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
});
vi.stubGlobal('window', { location, dispatchEvent: () => true, addEventListener: () => undefined });

const { api, tokenStore } = await import('./client');

const fail = (config: InternalAxiosRequestConfig, status?: number) =>
  new AxiosError('hata', status ? 'ERR' : 'ERR_NETWORK', config, null, status ? ({ status, data: {}, headers: {}, config, statusText: '' } as never) : undefined);

/** `/me` süresi dolmuş belgeyle 401 döner; yenileme verilen sonucu üretir. */
async function open(refresh: () => Promise<unknown>) {
  api.defaults.adapter = (config) =>
    String(config.headers.Authorization).includes('yeni')
      ? Promise.resolve({ status: 200, data: { data: { id: 'u1' } }, headers: {}, config, statusText: 'OK' })
      : Promise.reject(fail(config, 401));
  vi.spyOn(axios, 'post').mockImplementation(refresh as never);
  return api.get('/auth/me').then(
    (r) => ({ ok: r.data }),
    (e) => ({ status: e.response?.status }),
  );
}

describe('oturum yenileme', () => {
  beforeEach(() => {
    location.href = '';
    tokenStore.set('eski', 'r1');
  });
  afterEach(() => vi.restoreAllMocks());

  it.each([undefined, 429, 500, 502, 503])('geçici hatada (%s) oturum durur ve 401 iletilmez', async (status) => {
    const r = await open(() => Promise.reject(fail({} as never, status)));
    expect(r).not.toEqual({ status: 401 });
    expect(tokenStore.refresh).toBe('r1');
    expect(location.href).toBe('');
  });

  it('sunucu "geçersiz" derse oturum kapanır', async () => {
    await open(() => Promise.reject(fail({} as never, 401)));
    expect(tokenStore.refresh).toBeNull();
    expect(location.href).toContain('/login');
  });

  it('başka sekmede yeniden giriş yapıldıysa yeni oturum silinmez', async () => {
    const r = await open(() => {
      tokenStore.set('yeni', 'r2');
      return Promise.reject(fail({} as never, 401));
    });
    expect(r).toEqual({ ok: { id: 'u1' } });
    expect(tokenStore.refresh).toBe('r2');
  });

  it('yenileme olunca istek sürer', async () => {
    const r = await open(() => Promise.resolve({ data: { data: { accessToken: 'yeni', refreshToken: 'r3' } } }));
    expect(r).toEqual({ ok: { id: 'u1' } });
    expect(tokenStore.refresh).toBe('r3');
  });
});
