import { DEFAULT_STAGES, dayBounds, findConflicts, nextStageId, normalizeStages, Slot } from './field.util';

const slot = (id: string, startIso: string, min: number, who: string[], status: Slot['status'] = 'planned'): Slot => ({
  id,
  startsAt: new Date(startIso),
  durationMinutes: min,
  assigneeIds: who,
  status,
});

describe('saha yardımcıları', () => {
  describe('aşama listesi', () => {
    it('varsayılan beş aşama sıralıdır', () => {
      expect(DEFAULT_STAGES).toEqual(['Tasarım', 'Onay', 'Üretim', 'Montaj', 'Teslim']);
    });
    it('adları kırpar; büyük/küçük harf duyarsız tekrarı, boşu, tek aşamayı reddeder', () => {
      expect(normalizeStages([{ name: '  Kesim  ' }, { name: 'Montaj' }])).toEqual({ ok: true, items: [{ id: undefined, name: 'Kesim' }, { id: undefined, name: 'Montaj' }] });
      expect(normalizeStages([{ name: 'Işık' }, { name: 'ışık' }]).ok).toBe(false);
      expect(normalizeStages([{ name: 'A' }, { name: ' ' }]).ok).toBe(false);
      expect(normalizeStages([{ name: 'A' }]).ok).toBe(false);
      expect(normalizeStages(Array.from({ length: 13 }, (_, i) => ({ name: `S${i}` }))).ok).toBe(false);
    });
    it('sıradaki aşama: boşsa ilk, sondaysa null', () => {
      expect(nextStageId(['a', 'b', 'c'], null)).toBe('a');
      expect(nextStageId(['a', 'b', 'c'], 'a')).toBe('b');
      expect(nextStageId(['a', 'b', 'c'], 'c')).toBeNull();
      expect(nextStageId(['a', 'b'], 'silinmis')).toBe('a');
      expect(nextStageId([], null)).toBeNull();
    });
  });

  describe('randevu çakışması', () => {
    const base = slot('x', '2026-03-02T09:00:00Z', 60, ['u1']);
    it('aynı çalışan ve kesişen saat çakışır', () => {
      const c = findConflicts(base, [slot('y', '2026-03-02T09:30:00Z', 60, ['u1', 'u2'])]);
      expect(c).toEqual([{ id: 'y', userIds: ['u1'] }]);
    });
    it('başka çalışan, bitişik saat, iptal edilmiş ve kendisi çakışmaz', () => {
      expect(findConflicts(base, [slot('y', '2026-03-02T09:30:00Z', 60, ['u2'])])).toEqual([]);
      expect(findConflicts(base, [slot('y', '2026-03-02T10:00:00Z', 60, ['u1'])])).toEqual([]);
      expect(findConflicts(base, [slot('y', '2026-03-02T09:30:00Z', 60, ['u1'], 'cancelled')])).toEqual([]);
      expect(findConflicts(base, [slot('x', '2026-03-02T09:30:00Z', 60, ['u1'])])).toEqual([]);
    });
    it('iptal edilen aday ve atanansız randevu çakışma üretmez', () => {
      expect(findConflicts({ ...base, status: 'cancelled' }, [slot('y', '2026-03-02T09:00:00Z', 60, ['u1'])])).toEqual([]);
      expect(findConflicts({ ...base, assigneeIds: [] }, [slot('y', '2026-03-02T09:00:00Z', 60, ['u1'])])).toEqual([]);
    });
  });

  it('gün sınırları saat dilimine göre hesaplanır', () => {
    // İstanbul UTC+3: 2026-03-02 22:30 UTC = 03-03 01:30 yerel → gün 03-03 00:00 yerel = 03-02 21:00 UTC
    const { from, to } = dayBounds(new Date('2026-03-02T22:30:00Z'), 180);
    expect(from.toISOString()).toBe('2026-03-02T21:00:00.000Z');
    expect(to.toISOString()).toBe('2026-03-03T21:00:00.000Z');
  });
});
