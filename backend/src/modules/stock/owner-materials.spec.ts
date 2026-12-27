import { OwnedMovement, OwnedPlate, ownerMaterials, SheetUse } from './owner-materials';

const t = (n: number) => new Date(Date.UTC(2026, 0, n));
const sheet = (id: string, p: Partial<OwnedPlate> = {}): OwnedPlate => ({
  id, name: 'Pleksi Şeffaf', isSheet: true, unit: 'adet', widthMm: 2050, heightMm: 3050, quantity: 1, addedAt: '2026-01-01', deletedAt: null, soleOwner: true, ...p,
});
const move = (plateId: string, day: number, type: string, quantity: number, ref?: string, mine = true): OwnedMovement => ({
  plateId, at: t(day), mine, type, quantity, refType: ref ? 'processing_job' : null, refId: ref ?? null,
});
const cut = (plateId: string, ref: string, widthMm: number, heightMm: number, day = 1): SheetUse => ({ plateId, refType: 'processing_job', refId: ref, at: t(day), widthMm, heightMm });

describe('müşteri malı dökümü', () => {
  it('defterdeki örnek: 5 tabaka geldi, 3 tam + 1 yarım kesildi → 1 tam, 1 yarım kaldı', () => {
    const plates = [
      sheet('a'), sheet('b', { heightMm: 1525 }),
      ...['c', 'd', 'e'].map((id) => sheet(id, { heightMm: 0, quantity: 0, deletedAt: t(9) })),
    ];
    const moves = [
      ...plates.map((p) => move(p.id, 1, 'initial', 1)),
      move('b', 3, 'processing', 0, 'j1'),
      ...['c', 'd', 'e'].map((id, i) => move(id, 4 + i, 'processing', -1, `j${id}`)),
    ];
    const uses = [cut('b', 'j1', 0, 1525), ...['c', 'd', 'e'].map((id) => cut(id, `j${id}`, 0, 3050))];
    const { remaining, entries } = ownerMaterials(plates, moves, uses);
    expect(remaining.map((r) => [r.quantity, r.widthMm, r.heightMm])).toEqual([[1, 2050, 3050], [1, 2050, 1525]]);
    const arrival = entries.at(-1)!;
    expect(arrival).toMatchObject({ type: 'initial', quantity: 5, leftWidthMm: 2050, leftHeightMm: 3050, day: '2026-01-01' });
    expect(entries).toHaveLength(5);
    expect(entries.find((e) => e.refId === 'j1')).toMatchObject({ cutHeightMm: 1525, leftHeightMm: 1525, leftQuantity: 1 });
    expect(entries.find((e) => e.refId === 'jc')).toMatchObject({ quantity: -1, cutHeightMm: 3050, leftQuantity: 0 });
  });

  it('iptal edilen kesim görünmez (geri alma harekete yazılmasa da); yeniden tamamlanan iş bir kez görünür', () => {
    const iptal = ownerMaterials([sheet('a')], [move('a', 1, 'initial', 1), move('a', 2, 'processing', 0, 'j1')], []);
    expect(iptal.entries.map((e) => e.type)).toEqual(['initial']);
    const yeniden = ownerMaterials(
      [sheet('a', { heightMm: 0, quantity: 0, deletedAt: t(9) })],
      [move('a', 1, 'initial', 1), move('a', 2, 'processing', -1, 'j1'), move('a', 3, 'return', 1, 'j1'), move('a', 4, 'processing', -1, 'j1')],
      [cut('a', 'j1', 0, 3050)],
    );
    expect(yeniden.entries).toHaveLength(2);
    expect(yeniden.entries[0]).toMatchObject({ type: 'processing', quantity: -1, at: t(4) });
  });

  it('adet: kalan geriye doğru yürür; kısmi iade net miktarı verir', () => {
    const p = sheet('a', { isSheet: false, quantity: 7, widthMm: 0, heightMm: 0 });
    const { entries, remaining } = ownerMaterials([p], [move('a', 1, 'initial', 10), move('a', 2, 'processing', -4, 'j1'), move('a', 3, 'return', 1, 'j1')], []);
    expect(remaining[0].quantity).toBe(7);
    expect(entries.map((e) => [e.quantity, e.leftQuantity])).toEqual([[-3, 7], [10, 10]]);
  });

  it('işletmeye devredilen tabakanın sonraki kesimi müşterinin dökümüne girmez, devirdeki ebadı bozmaz', () => {
    const p = sheet('a', { heightMm: 1050, quantity: 0, soleOwner: false });
    const { entries, remaining } = ownerMaterials(
      [p],
      [move('a', 1, 'initial', 1), move('a', 2, 'ownership', -1), move('a', 2, 'ownership', 1, undefined, false), move('a', 3, 'processing', 0, 'j1', false)],
      [cut('a', 'j1', 0, 2000)],
    );
    expect(remaining).toEqual([]);
    expect(entries.map((e) => e.type)).toEqual(['ownership', 'initial']);
    expect(entries[1]).toMatchObject({ leftHeightMm: 3050, leftQuantity: 1 });
  });

  it('elle silinen kalem kalanlarda durmaz, çıkışı görünür', () => {
    const { entries, remaining } = ownerMaterials([sheet('a', { deletedAt: t(5) })], [move('a', 1, 'initial', 1)], []);
    expect(remaining).toEqual([]);
    expect(entries[0]).toMatchObject({ type: 'depletion', quantity: -1, leftQuantity: 0 });
  });
});
