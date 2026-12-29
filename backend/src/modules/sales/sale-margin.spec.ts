import { businessMarginOf } from './sale-calc.util';

describe('işletme kârı ve KDV', () => {
  it('KDV kâra girmez; KDV dahil belgede sahip payının KDV\'si de ayrılır', () => {
    expect(businessMarginOf(120, 60)).toBe(60);
    expect(businessMarginOf(120, 60, { mode: 'excluded', netTotal: 100 })).toBe(40);
    expect(businessMarginOf(120, 60, { mode: 'included', netTotal: 100 })).toBe(50);
  });
});
