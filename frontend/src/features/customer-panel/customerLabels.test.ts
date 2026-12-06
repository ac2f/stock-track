import { describe, expect, it } from 'vitest';
import { ACTION_LABEL, QUOTE_STATUS, REQUEST_STATUS, validPhone } from './customerLabels';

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
});
