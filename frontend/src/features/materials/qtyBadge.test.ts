import { describe, expect, it } from 'vitest';
import { qtyBadgeClass } from './PlatesListPage';

describe('miktar rozeti', () => {
  it('tek tabaka, takım seviyesiyle karşılaştırılmaz; metre malda seviye geçerlidir', () => {
    expect(qtyBadgeClass({ quantityInStock: 1, reorderLevel: 5, measurementType: 'area' } as never)).toContain('emerald');
    expect(qtyBadgeClass({ quantityInStock: 0, reorderLevel: 5, measurementType: 'area' } as never)).toContain('red');
    expect(qtyBadgeClass({ quantityInStock: 4, reorderLevel: 5, measurementType: 'length' } as never)).toContain('amber');
  });
});
