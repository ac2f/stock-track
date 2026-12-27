import { assignSheets, SheetState, sheetUsed } from './purchase-stock';

/** Alımı geri alma: hangi tabaka hangi satırın, hangisi hâlâ dokunulmamış? */
const sheet = (id: string, over: Partial<SheetState> = {}): SheetState => ({
  id, sku: `PLK-${id}`, templateId: 't1', widthMm: 2050, heightMm: 3050, sizeWidthMm: 2050, sizeHeightMm: 3050,
  quantity: 1, deleted: false, sold: false, job: false, quoted: false, ...over,
});
const ids = (m: Map<string, SheetState[]>) => Object.fromEntries([...m].map(([k, v]) => [k, v.map((s) => s.id)]));

describe('assignSheets', () => {
  it('tabakalar satırın ilk tabakasından başlayarak ardışık kodla dağılır (10, 9 dan sonra)', () => {
    const lines = [
      { id: 'a', plateId: '000009', templateId: 't1', quantity: 2 },
      { id: 'b', plateId: '000011', templateId: 't1', quantity: 1 },
    ];
    expect(ids(assignSheets(lines, ['000011', '000010', '000009'].map((i) => sheet(i))))).toEqual({
      a: ['000009', '000010'],
      b: ['000011'],
    });
  });
  it('sonradan eklenen tabaka aynı türün eksik satırına gider, satır adedini aşmaz', () => {
    const lines = [
      { id: 'a', plateId: '1', templateId: 't1', quantity: 2 },
      { id: 'b', plateId: '2', templateId: 't2', quantity: 1 },
    ];
    const m = assignSheets(lines, [sheet('1'), sheet('2', { templateId: 't2' }), sheet('3'), sheet('4')]);
    expect(ids(m)).toEqual({ a: ['1', '3'], b: ['2'] });
  });
});

describe('sheetUsed', () => {
  it('dokunulmamış tabaka ve listeden elle silinmiş ama kullanılmamış tabaka geri alınabilir', () => {
    expect(sheetUsed({}, sheet('1'))).toBeNull();
    expect(sheetUsed({}, sheet('1', { deleted: true }))).toBeNull();
    expect(sheetUsed({ widthMm: 1500, heightMm: 3000 }, sheet('1', { widthMm: 1500, heightMm: 3000 }))).toBeNull();
  });
  it('kullanılanın nedeni yazar', () => {
    expect(sheetUsed({}, sheet('1', { sold: true }))).toBe('satıldı');
    expect(sheetUsed({}, sheet('1', { heightMm: 1000 }))).toMatch(/kesildi, kalan 2050×1000/);
    expect(sheetUsed({}, sheet('1', { heightMm: 0, quantity: 0 }))).toBe('tükendi');
    expect(sheetUsed({}, sheet('1', { quantity: 0 }))).toMatch(/işletme stoğunda değil/);
    expect(sheetUsed({}, sheet('1', { job: true }))).toMatch(/iş/);
    expect(sheetUsed({}, sheet('1', { quoted: true }))).toMatch(/teklif/);
  });
});
