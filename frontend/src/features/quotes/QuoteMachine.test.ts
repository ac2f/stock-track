import { describe, expect, it } from 'vitest';
import { earningShare } from '../reports/MachineEarningsPanel';
import { machineOptions } from './QuoteMachine';

const M = [
  { id: 'a', name: 'Lazer', isActive: true },
  { id: 'b', name: 'Eski CNC', isActive: false },
];

describe('makine seçimi', () => {
  it('pasif makine yalnız zaten seçiliyse görünür', () => {
    expect(machineOptions(M).map((o) => o.label)).toEqual(['Lazer']);
    expect(machineOptions(M, 'b').map((o) => o.label)).toEqual(['Lazer', 'Eski CNC (pasif)']);
  });
  it('silinmiş makineye bağlı teklifte seçim kaybolmaz', () => {
    expect(machineOptions(M, 'x')[1]).toEqual({ id: 'x', label: 'Silinmiş makine' });
  });
});

describe('makine kazancı payı', () => {
  it('toplamdaki yüzde; zarar ya da boş toplamda yazılmaz', () => {
    expect(earningShare(250, 1000)).toBe(25);
    expect(earningShare(-5, 1000)).toBeNull();
    expect(earningShare(5, 0)).toBeNull();
  });
});
