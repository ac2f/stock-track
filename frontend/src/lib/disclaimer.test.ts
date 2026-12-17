import { describe, expect, it } from 'vitest';
import { APP_DISCLAIMER, DOC_DISCLAIMER, PAYMENT_NOTE_HINT, PRODUCT_TAGLINE } from './disclaimer';

describe('ürün konumlandırma metinleri', () => {
  it('ödeme ekranı açıklaması ve belge altbilgisi kararlaştırılan cümlelerdir', () => {
    expect(PAYMENT_NOTE_HINT).toBe('İşletmenizin kendi takip notlarıdır; muhasebe kaydı veya resmî belge yerine geçmez.');
    // Backend'deki belge altbilgisiyle (documents/services/document-model.ts) aynı cümle.
    expect(DOC_DISCLAIMER).toBe(
      'Bilgi amaçlı iç kayıttır; VUK kapsamında fatura veya fatura yerine geçen belge değildir, mali değeri yoktur.',
    );
  });

  it('giriş ekranı ürünü stok takip aracı olarak tanımlar, sorumluluk reddi muhasebe/fatura değil der', () => {
    expect(PRODUCT_TAGLINE.toLowerCase()).toContain('stok takip');
    expect(APP_DISCLAIMER).toMatch(/muhasebe, fatura/);
  });
});
