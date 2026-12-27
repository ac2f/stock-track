import { describe, expect, it } from 'vitest';
import { incomingLabel, quoteLabel } from './requestLabels';

describe('gelen talep etiketleri', () => {
  it('teklifi silinen ve yarım kalan talep ayrı yazılır', () => {
    expect(incomingLabel({ status: 'quoted', canAnswer: false })).toBe('Teklif verildi');
    expect(incomingLabel({ status: 'quoted', canAnswer: true })).toBe('Teklifi silindi');
    expect(incomingLabel({ status: 'converting', canAnswer: true })).toBe('Yarım kaldı');
    expect(incomingLabel({ status: 'new', canAnswer: true })).toBe('Yeni');
  });
  it('teklif durumu Türkçe yazılır', () => {
    for (const s of ['draft', 'sent', 'accepted', 'rejected', 'expired', 'converted']) expect(quoteLabel(s)).not.toBe(s);
  });
});
