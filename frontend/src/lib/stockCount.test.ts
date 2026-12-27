import { describe, expect, it } from 'vitest';
import type { CountLine } from '../api/stock.api';
import { countInputValid, checkImportFile, countTotals, filterLines, parseCountInput } from './stockCount';

const line = (over: Partial<CountLine>): CountLine => ({
  id: 'l', plateId: 'p', plateName: 'Pleksi', sku: 'PLK-1', unit: 'adet', warehouseId: 'w',
  expectedQty: 10, countedQty: null, diff: null, appliedDelta: null, note: null, ...over,
});

describe('sayım yardımcıları', () => {
  it('giriş metnini sayıya çevirir', () => {
    expect(parseCountInput('12')).toBe(12);
    expect(parseCountInput(' 12,5 ')).toBe(12.5);
    expect(parseCountInput('1.250')).toBe(1250);
    expect(parseCountInput('')).toBeNull();
    expect(parseCountInput('-1')).toBeUndefined();
    expect(parseCountInput('abc')).toBeUndefined();
    expect(parseCountInput('1,234')).toBeUndefined();
  });

  it('satırları duruma ve aramaya göre süzer', () => {
    const ls = [
      line({ id: '1', countedQty: null }),
      line({ id: '2', countedQty: 10 }),
      line({ id: '3', countedQty: 7, plateName: 'Dekota', sku: 'DKT-1' }),
    ];
    expect(filterLines(ls, 'todo', '').map((l) => l.id)).toEqual(['1']);
    expect(filterLines(ls, 'diff', '').map((l) => l.id)).toEqual(['3']);
    expect(filterLines(ls, 'all', 'dkt').map((l) => l.id)).toEqual(['3']);
  });

  it('eksik ve fazla toplamlarını hesaplar; sayılmayanı katmaz', () => {
    const t = countTotals([
      line({ countedQty: 7 }),
      line({ countedQty: 12.5 }),
      line({ countedQty: 10 }),
      line({ countedQty: null }),
    ]);
    expect(t).toEqual({ total: 4, counted: 3, diffLines: 2, shortage: -3, surplus: 2.5 });
  });

  it('içe aktarma dosyasını yüklemeden denetler', () => {
    expect(checkImportFile({ name: 'a.xlsx', size: 100 })).toBeNull();
    expect(checkImportFile({ name: 'a.CSV', size: 100 })).toBeNull();
    expect(checkImportFile({ name: 'a.xlsm', size: 100 })).toMatch(/xlsx/);
    expect(checkImportFile({ name: 'a.csv', size: 6 * 1024 * 1024 })).toMatch(/5 MB/);
    expect(checkImportFile({ name: 'a.csv', size: 0 })).toMatch(/boş/);
  });
});

describe('countInputValid', () => {
  it('tabakada yalnız 0 ya da 1; ötekinde her geçerli sayı', () => {
    const sheet = { sheet: true, expectedQty: 1 };
    expect(['0', '1', ''].every((r) => countInputValid(sheet, r))).toBe(true);
    expect(['2', '0,5', 'x'].some((r) => countInputValid(sheet, r))).toBe(false);
    expect(countInputValid({ sheet: true, expectedQty: 3 }, '3')).toBe(true);
    expect(countInputValid({ expectedQty: 1 }, '12,5')).toBe(true);
  });
});
