import { describe, expect, it } from 'vitest';
import { archiveCsv, monthLabel } from './archiveCsv';

describe('hareket geçmişi arşivi', () => {
  it('kayıtları ekrandaki sözlerle, Türkiye saatiyle yazar', () => {
    const csv = archiveCsv([
      { createdAt: '2025-08-01T21:30:00Z', userName: 'Ayşe', actorRole: 'admin', action: 'delete', entity: 'customers', entityId: 'c1', summary: '=1+1', changes: { ad: 'x' }, ip: null },
    ]);
    const [head, line] = csv.split('\r\n');
    expect(head).toContain('"Zaman";"Kim"');
    expect(line).toContain('02.08.2025 00:30:00');
    expect(line).toContain('"Yönetici"');
    expect(line).not.toContain('customers');
    expect(line).toContain("\"'=1+1\"");
  });

  it('ayı Türkçe yazar', () => {
    expect(monthLabel('2025-08')).toBe('Ağustos 2025');
  });
});
