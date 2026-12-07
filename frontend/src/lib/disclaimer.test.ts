import { describe, expect, it } from 'vitest';
import { APP_DISCLAIMER, DOC_DISCLAIMER, PAYMENT_NOTE_HINT, PRODUCT_TAGLINE } from './disclaimer';

describe('ürün konumlandırma metinleri', () => {
  it('ödeme ekranı açıklaması ve belge altbilgisi kararlaştırılan cümlelerdir', () => {
    expect(PAYMENT_NOTE_HINT).toBe('İşletmenizin kendi takip notlarıdır; muhasebe kaydı veya resmî belge yerine geçmez.');
    expect(DOC_DISCLAIMER).toBe('Bilgi amaçlıdır; mali değeri yoktur, fatura yerine geçmez.');
  });

  it('giriş ekranı ürünü stok takip aracı olarak tanımlar, sorumluluk reddi muhasebe/fatura değil der', () => {
    expect(PRODUCT_TAGLINE.toLowerCase()).toContain('stok takip');
    expect(APP_DISCLAIMER).toMatch(/muhasebe, fatura/);
  });
});
