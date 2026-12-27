import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { quoteShareUrl } from './quotes.api';
import { customerOrigin, setCustomerOrigin } from './system.api';

describe('müşteriye gönderilen bağlantının adresi', () => {
  beforeAll(() => {
    vi.stubGlobal('window', { location: { origin: 'http://192.168.1.20' } });
  });
  afterAll(() => vi.unstubAllGlobals());
  afterEach(() => setCustomerOrigin({ role: 'primary' }));

  it('merkezde arayüzün kendi adresi', () => {
    setCustomerOrigin({ role: 'primary' });
    expect(customerOrigin()).toBe('http://192.168.1.20');
  });

  it('yerel sunucuda merkezin adresi (dükkân ağının adresi müşteride açılmaz)', () => {
    setCustomerOrigin({ role: 'replica', upstreamUrl: 'https://merkez.example.com/api/v1' });
    expect(quoteShareUrl('abc')).toBe('https://merkez.example.com/teklif/abc');
  });

  it('merkez adresi bilinmiyor ya da bozuksa arayüzün adresi', () => {
    setCustomerOrigin({ role: 'replica', upstreamUrl: null });
    expect(customerOrigin()).toBe('http://192.168.1.20');
    setCustomerOrigin({ role: 'replica', upstreamUrl: 'bozuk' });
    expect(customerOrigin()).toBe('http://192.168.1.20');
  });
});
