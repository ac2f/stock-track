import { describe, expect, it } from 'vitest';
import { sameName } from '../../lib/search';
import { currentSection } from './SectionLayout';

describe('bölüm düzeni', () => {
  const groups = [{ items: [{ id: 'a', icon: '🅰️', label: 'A' }] }, { title: 'x', items: [{ id: 'b', icon: '🅱️', label: 'B' }] }];
  it('adresteki bölüm bulunur; tanınmayan bölüm seçilmemiş sayılır', () => {
    expect(currentSection(groups, 'b')?.label).toBe('B');
    expect(currentSection(groups, '')).toBeNull();
    expect(currentSection(groups, 'yok')).toBeNull();
  });
  it('silme onayında ad: büyük/küçük harf ve boşluk önemsiz, eksik ad geçmez', () => {
    expect(sameName(' ışık  TABELA', 'Işık Tabela')).toBe(true);
    expect(sameName('Işık', 'Işık Tabela')).toBe(false);
    expect(sameName('', '')).toBe(false);
  });
});
