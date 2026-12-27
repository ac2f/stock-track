import { describe, expect, it } from 'vitest';
import { ACTION_LABEL, QUOTE_STATUS, REQUEST_STATUS, requestLabel, requestQuoteText, validPhone } from './customerLabels';

describe('müşteri paneli etiketleri', () => {
  it('her durumun Türkçe adı vardır; ham durum kodu ekranda görünmez', () => {
    for (const s of ['new', 'seen', 'quoted', 'declined', 'cancelled']) expect(REQUEST_STATUS[s].label).toBeTruthy();
    for (const s of ['sent', 'accepted', 'rejected', 'expired', 'converted']) expect(QUOTE_STATUS[s].label).toBeTruthy();
    expect(Object.keys(ACTION_LABEL)).toEqual(['accepted', 'rejected', 'revision']);
  });

  it('telefon en az 10 rakam ister', () => {
    expect(validPhone('0532 555 12 34')).toBe(true);
    expect(validPhone('555 12')).toBe(false);
  });

  it('teklif henüz gönderilmediyse "hazırlanıyor" yazar; "Teklif null: 0,00" yazmaz', () => {
    const quote = { id: null, quoteNo: null, status: 'preparing', total: null, currency: null };
    expect(requestLabel({ status: 'quoted', quote })).toBe('Teklif hazırlanıyor');
    expect(requestQuoteText(quote)).toBe('İşletme teklifinizi hazırlıyor.');
  });

  it('teklifi silinen talepte "Teklif hazır" denmez', () => {
    expect(requestLabel({ status: 'quoted', quote: null })).toBe('İşletme gördü');
  });

  it('yalnız yanıt bekleyen teklifte "yanıtlayın" der', () => {
    const quote = { id: 'q', quoteNo: 'TKF-1', status: 'sent', total: 100, currency: 'TRY' };
    expect(requestQuoteText(quote)).toMatch(/yanıtlayın/);
    expect(requestQuoteText({ ...quote, status: 'accepted' })).toMatch(/\(Onayladınız\)/);
  });
});
