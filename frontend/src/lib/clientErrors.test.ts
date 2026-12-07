import { describe, expect, it } from 'vitest';
import { buildClientError } from './clientErrors';

describe('arayüz hata bildirimi', () => {
  it('sorgu dizesi ve parça atılır, iletiler kırpılır', () => {
    const b = buildClientError('onerror', new Error('x'.repeat(900)), '/customers/abc?token=GIZLI#parca');
    expect(b.url).toBe('/customers/abc');
    expect(b.message).toHaveLength(500);
    expect(JSON.stringify(b)).not.toContain('GIZLI');
  });
  it('metin ve boş nedenler de güvenle işlenir', () => {
    expect(buildClientError('unhandledrejection', 'düz metin', '/').message).toBe('düz metin');
    expect(buildClientError('unhandledrejection', undefined, '/').message).toBe('Bilinmeyen hata');
  });
  it('yığın varsa gönderilir', () => {
    expect(buildClientError('boundary', new Error('a'), '/').stack).toContain('Error');
  });
});
