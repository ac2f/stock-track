import { describe, expect, it } from 'vitest';
import type { Appointment } from '../../api/field.api';
import { checkUpload, dayKey, groupByDay, isoToLocalInput, localInputToIso, MAX_UPLOAD_BYTES, weekStart } from './fieldHelpers';

describe('saha yardımcıları', () => {
  it('yükleme ön kontrolü boş, büyük ve yasak türü reddeder', () => {
    expect(checkUpload({ size: 0, type: 'image/png' })).toMatch(/boş/);
    expect(checkUpload({ size: MAX_UPLOAD_BYTES + 1, type: 'image/png' })).toMatch(/MB/);
    expect(checkUpload({ size: 10, type: 'image/svg+xml' })).toMatch(/PDF/);
    expect(checkUpload({ size: 10, type: 'text/html' })).not.toBeNull();
    expect(checkUpload({ size: 10, type: 'application/pdf' })).toBeNull();
    expect(checkUpload({ size: 10, type: 'image/webp' })).toBeNull();
  });

  it('hafta Pazartesi başlar', () => {
    // 2026-03-04 Çarşamba → 2026-03-02 Pazartesi
    expect(dayKey(weekStart(new Date(2026, 2, 4, 15, 30)))).toBe('2026-03-02');
    expect(dayKey(weekStart(new Date(2026, 2, 8)))).toBe('2026-03-02'); // Pazar
    expect(dayKey(weekStart(new Date(2026, 2, 2)))).toBe('2026-03-02');
  });

  it('randevular yerel güne göre gruplanır', () => {
    const mk = (id: string, d: Date) => ({ id, startsAt: d.toISOString() }) as Appointment;
    const g = groupByDay([mk('a', new Date(2026, 2, 2, 9)), mk('b', new Date(2026, 2, 2, 17)), mk('c', new Date(2026, 2, 3, 9))]);
    expect(g.get('2026-03-02')?.map((x) => x.id)).toEqual(['a', 'b']);
    expect(g.get('2026-03-03')?.length).toBe(1);
  });

  it('datetime-local ↔ ISO gidiş dönüşü', () => {
    const iso = localInputToIso('2026-03-02T09:30');
    expect(iso).not.toBeNull();
    expect(isoToLocalInput(iso!)).toBe('2026-03-02T09:30');
    expect(localInputToIso('')).toBeNull();
  });
});
