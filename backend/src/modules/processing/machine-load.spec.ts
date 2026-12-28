import { finishDays, jobMinutes, LoadJob, splitCamMinutes, withMargin } from './machine-load.util';

const job = (o: Partial<LoadJob> = {}): LoadJob => ({
  id: 'j', quoteId: null, plateId: 'p', serviceTypeId: null, billingUnit: 'area', quantity: 1, widthMm: 1000, heightMm: 1000,
  quantityValue: 1, estimatedMinutes: null, ...o,
});
const at = (s: string) => new Date(`${s}+03:00`);

describe('makinenin önündeki iş', () => {
  it('defterdeki örnek: pazartesi sabahı 11 saatlik işin önüne 2 saat eklenince çarşamba biter, perşembe önerilir', () => {
    const days = finishDays([11 * 60, 2 * 60], 6 * 60, at('2026-12-28T08:00:00'));
    expect(days).toEqual(['2026-12-29', '2026-12-30']);
    expect(withMargin(days[1])).toBe('2026-12-31');
  });

  it('pazar çalışılmaz: cumartesi dolunca pazartesiye geçer, pay da pazara düşmez', () => {
    expect(finishDays([360, 1], 360, at('2027-01-02T08:00:00'))).toEqual(['2027-01-02', '2027-01-04']);
    expect(finishDays([60], 360, at('2027-01-03T12:00:00'))).toEqual(['2027-01-04']);
    expect(withMargin('2027-01-02')).toBe('2027-01-04');
  });

  it('gün ilerledikçe bugünün yalnız kalan kısmı sayılır; akşam yarından başlar', () => {
    const noon = at('2026-12-28T13:30:00'); // 9 saatin yarısı geçti: 3 saat kaldı
    expect(finishDays([180], 360, noon)).toEqual(['2026-12-28']);
    expect(finishDays([181], 360, noon)).toEqual(['2026-12-29']);
    expect(finishDays([1], 360, at('2026-12-28T19:00:00'))).toEqual(['2026-12-29']);
    // Gün Türkiye saatine göre: UTC'de hâlâ pazartesi, Türkiye'de salı.
    expect(finishDays([1], 360, new Date('2026-12-28T21:30:00Z'))).toEqual(['2026-12-29']);
  });

  it('süresi bilinmeyen iş önündekiler bitmeden bitmez', () => {
    expect(finishDays([720, 0], 360, at('2026-12-28T08:00:00'))).toEqual(['2026-12-29', '2026-12-29']);
  });

  it('süre sırası: elle yazılan, iyiCAM, süreyle ücretlenen, m²; hiçbiri yoksa bilinmez', () => {
    const time = job({ billingUnit: 'time', quantityValue: 1.5, widthMm: null, heightMm: null });
    expect(jobMinutes(job({ estimatedMinutes: 5 }), 30, 10)).toEqual({ minutes: 5, source: 'manual' });
    expect(jobMinutes(time, 30, 10)).toEqual({ minutes: 30, source: 'iyicam' });
    expect(jobMinutes(time, undefined, 10)).toEqual({ minutes: 90, source: 'billed' });
    expect(jobMinutes(job({ quantity: 2 }), undefined, 10)).toEqual({ minutes: 20, source: 'area' });
    expect(jobMinutes(job(), undefined, null)).toBeNull();
    expect(jobMinutes(job({ serviceTypeId: 's', quantityValue: 4, widthMm: null }), undefined, 10)).toBeNull();
  });

  it('iyiCAM süresi raporda geçen plakaların işlerine alanla bölünür; hizmete ve öteki plakaya düşmez', () => {
    const jobs = [job({ id: 'a', quantity: 3 }), job({ id: 'b' }), job({ id: 'c', plateId: 'x' }), job({ id: 's', serviceTypeId: 's' })];
    expect([...splitCamMinutes(40, ['p'], jobs)]).toEqual([['a', 30], ['b', 10]]);
    expect([...splitCamMinutes(50, [null], jobs)]).toEqual([['a', 30], ['b', 10], ['c', 10]]);
    expect([...splitCamMinutes(50, [], [jobs[3]])]).toEqual([]);
  });
});
