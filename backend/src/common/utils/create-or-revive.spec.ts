import { createOrRevive, releaseDeletedKey } from './create-or-revive';

const col = (propertyName: string, o: object = {}) => ({ propertyName, isNullable: false, default: undefined, ...o });

function repoWith(old: unknown) {
  return {
    metadata: { columns: [col('id', { isPrimary: true }), col('shopId', { isNullable: true }), col('name'), col('type', { isNullable: true }), col('isActive', { default: true }), col('deletedAt', { isDeleteDate: true, isNullable: true })] },
    findOne: jest.fn(async () => old),
    findOneOrFail: jest.fn(async () => ({ id: 'eski' })),
    create: (d: unknown) => d,
    save: jest.fn(async (d: unknown) => d),
    update: jest.fn(async (..._a: unknown[]) => undefined),
  };
}

describe('createOrRevive', () => {
  it('aynı adla silinmiş kayıt geri açılır; verilmeyen alanlar eskisinden kalmaz', async () => {
    const repo = repoWith({ id: 'eski', deletedAt: new Date() });
    await createOrRevive(repo as never, { name: 'Kira', isActive: undefined }, ['name'] as never);
    expect(repo.save).not.toHaveBeenCalled();
    expect(repo.update).toHaveBeenCalledWith('eski', { name: 'Kira', type: null, isActive: true, deletedAt: null });
  });

  it('duran kayıt ezilmez: yeni kayıt denenir, çakışmayı veritabanı bildirir', async () => {
    const repo = repoWith({ id: 'duran', deletedAt: null });
    await createOrRevive(repo as never, { name: 'Kira' }, ['name'] as never);
    expect(repo.update).not.toHaveBeenCalled();
    expect(repo.save).toHaveBeenCalledTimes(1);
  });
});

describe('releaseDeletedKey', () => {
  it('silinmiş kayıttaki ad serbest kalır', async () => {
    const repo = repoWith({ id: 'abcdefgh-1', deletedAt: new Date() });
    await releaseDeletedKey(repo as never, 'baska', { name: 'Kira' }, 'name' as never);
    expect(repo.update).toHaveBeenCalledWith('abcdefgh-1', { name: 'Kira (silinmiş abcdefgh)' });
  });

  it('duran kayda ve verilmeyen anahtara dokunmaz', async () => {
    const repo = repoWith({ id: 'duran', deletedAt: null });
    await releaseDeletedKey(repo as never, 'baska', { name: 'Kira' }, 'name' as never);
    await releaseDeletedKey(repo as never, 'baska', {}, 'name' as never);
    expect(repo.update).not.toHaveBeenCalled();
    expect(repo.findOne).toHaveBeenCalledTimes(1);
  });
});
