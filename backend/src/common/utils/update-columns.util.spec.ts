import { updateColumns } from './update-columns.util';

describe('updateColumns', () => {
  it('yalnız düzenlenen sütunları yazar; okunan öteki sütunlar geri yazılmaz', async () => {
    const update = jest.fn(() => Promise.resolve());
    const row = { id: 's', fiyat: 5, vade: 30, not: 'a' as string | null };
    await updateColumns({ update } as never, row, (r) => {
      r.fiyat = 7;
      r.not = null;
    });
    expect(update).toHaveBeenCalledWith('s', { fiyat: 7, not: null });
  });

  it('değişen yoksa hiç yazmaz (boş güncelleme hata verirdi)', async () => {
    const update = jest.fn(() => Promise.resolve());
    await updateColumns({ update } as never, { id: 's', fiyat: 5 }, (r) => void (r.fiyat = 5));
    expect(update).not.toHaveBeenCalled();
  });
});
