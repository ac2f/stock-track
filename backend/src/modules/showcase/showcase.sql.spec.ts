import { returnedRows, updateReturning } from './showcase.sql';

describe('UPDATE ... RETURNING sonucu', () => {
  it('postgres sürücüsünün [satırlar, sayı] ikilisini satır dizisine çevirir; düz diziye dokunmaz', () => {
    expect(returnedRows([[{ id: 'a' }], 1])).toEqual([{ id: 'a' }]);
    expect(returnedRows([[], 0])).toEqual([]);
    expect(returnedRows([{ id: 'a' }, { id: 'b' }])).toEqual([{ id: 'a' }, { id: 'b' }]);
    expect(returnedRows([])).toEqual([]);
    expect(returnedRows(undefined)).toEqual([]);
  });

  it('etkilenen satır yokken uzunluk 0 olur ("bulunamadı" kontrolü çalışır)', async () => {
    const runner = { query: async () => [[], 0] };
    expect(await updateReturning(runner, 'UPDATE x SET a = 1 RETURNING id')).toHaveLength(0);
  });
});
