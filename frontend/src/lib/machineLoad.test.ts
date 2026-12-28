import { describe, expect, it } from 'vitest';
import { dayWord, loadText, mayMiss, minutesText, quoteWork } from './machineLoad';

const today = '2026-12-28'; // pazartesi
const load = { machineId: 'm', machineName: 'Router', minutes: 660, unknownJobs: 3, finishDay: '2026-12-31', jobs: [] };

describe('makinenin önündeki iş', () => {
  it('kuyruk yazısı', () => {
    expect(loadText(load, today)).toBe('11 saat iş var, perşembe biter · 3 işin süresi yok');
    expect(loadText({ ...load, finishDay: null, minutes: 0 }, today)).toBe('3 işin süresi yok');
    expect(minutesText(45)).toBe('45 dk');
    expect(minutesText(150)).toBe('2,5 saat');
    expect(dayWord('2026-12-28', today)).toBe('bugün');
    expect(dayWord('2027-01-12', today)).toBe('12.01.2027');
  });

  it('yetişmeyebilir: yalnız günü geçmemiş ve sıraya göre geç bitecek iş', () => {
    const j = { id: 'j', minutes: 5, source: 'manual' as const, finishDay: '2026-12-30' };
    expect(mayMiss({ promisedDate: '2026-12-29' }, j, today)).toBe(true);
    expect(mayMiss({ promisedDate: '2026-12-30' }, j, today)).toBe(false);
    expect(mayMiss({ promisedDate: '2026-12-27' }, j, today)).toBe(false);
    expect(mayMiss({ promisedDate: null }, j, today)).toBe(false);
    expect(mayMiss({ promisedDate: '2026-12-29' }, undefined, today)).toBe(false);
  });

  it('teklifin süresi makine başına toplanır; satış kalemi ve saatsiz makine sayılmaz', () => {
    const machines = [{ id: 'a', dailyHours: '6.0', minutesPerM2: '10.00' }, { id: 'b', dailyHours: 6 }, { id: 'c' }];
    const cut = { lineKind: 'processing', billingUnit: 'area', quantity: 2, widthMm: 1000, heightMm: 1000 };
    const items = [
      cut,
      { ...cut, billingUnit: 'time', durationMinutes: 45 },
      { ...cut, machineId: 'b' },
      { ...cut, machineId: 'c' },
      { ...cut, lineKind: 'sale' },
      { lineKind: 'service', quantity: 1 },
    ];
    expect(quoteWork(items, 'a', true, machines)).toEqual({ work: 'a:65,b:0', unknown: 2 });
    expect(quoteWork(items, null, false, machines)).toEqual({ work: '', unknown: 0 });
  });
});
