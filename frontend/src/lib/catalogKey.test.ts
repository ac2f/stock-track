import { describe, expect, it } from 'vitest';
import { templateNamePreview } from './catalogKey';

describe('templateNamePreview (sunucudaki ad üretimiyle aynı biçim)', () => {
  it('tür + marka + renk kodu + kalınlık + ebat + alt tür; olmayan atlanır', () => {
    expect(
      templateNamePreview({
        category: { name: 'Pleksi' },
        brand: { name: 'Akpolimer' },
        color: { name: 'Beyaz', code: 'K-1' },
        thickness: { valueMm: '2.80' },
        size: { widthMm: '1220.00', heightMm: '2440.00' },
        variant: ' Dökme ',
      }),
    ).toBe('Pleksi Akpolimer Beyaz K-1 2,8 mm 1220×2440 Dökme');
    expect(templateNamePreview({ category: { name: 'Dekota' }, brand: { name: 'DEKOTA' }, thickness: { valueMm: 3 } })).toBe('Dekota 3 mm');
    expect(templateNamePreview({})).toBe('Ürün türü');
  });
});
