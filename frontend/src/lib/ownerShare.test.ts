import { describe, expect, it } from 'vitest';
import { ownerShare } from './ownerShare';

describe('sahibine yazılacak pay', () => {
  it('yüzdede işletme payı düşülür, net tutarda yazılan geçer, sahipsizde 0', () => {
    expect(ownerShare({ ownerCustomerId: 'y', commissionPercent: 20 }, 3000)).toBe(2400);
    expect(ownerShare({ ownerCustomerId: 'y' }, 3000)).toBe(3000);
    expect(ownerShare({ ownerCustomerId: 'y', ownerSettlement: 'manual_amount', ownerAmount: 1750.5, commissionPercent: 20 }, 3000)).toBe(1750.5);
    expect(ownerShare({ commissionPercent: 20 }, 3000)).toBe(0);
  });
});
