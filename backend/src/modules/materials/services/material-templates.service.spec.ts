import { ConflictException } from '@nestjs/common';
import { templateKey } from '../catalog-key.util';
import { MaterialTemplatesService } from './material-templates.service';

/**
 * Aynı ürün türü ikinci kez açılmaz: kategori + marka + renk + ebat +
 * kalınlık + alt tür aynıysa (ad farklı olsa da) reddedilir.
 */
describe('MaterialTemplatesService – kopya engeli', () => {
  const existing = {
    id: 't1',
    name: 'Pleksi Akpolimer[Beyaz] 2.8x1220x2440',
    categoryId: 'pleksi',
    defaultBrandId: 'b1',
    defaultColorId: 'c1',
    defaultSizeId: 's1',
    defaultThicknessId: 'k1',
    defaultVariant: 'Dökme',
  };

  function build(rows: Record<string, unknown>[] = [existing]) {
    const repo = {
      find: jest.fn(async () => rows),
      findOne: jest.fn(async ({ where: { id } }: { where: { id: string } }) =>
        rows.find((r) => r.id === id) ?? null,
      ),
      save: jest.fn(async (x: Record<string, unknown>) => {
        const row = { id: `new-${rows.length}`, ...x };
        rows.push(row);
        return row;
      }),
      create: jest.fn((x: unknown) => x),
      update: jest.fn(),
      manager: {
        // Ad, kayıttan sonra özelliklerden yeniden üretilir (template-names.ts).
        find: jest.fn(async (_e: unknown, { where: { id } }: { where: { id: string } }) => rows.filter((r) => r.id === id)),
        update: jest.fn(async (_e: unknown, { id }: { id: string }, set: Record<string, unknown>) => {
          const row = rows.find((r) => r.id === id);
          if (row) Object.assign(row, set);
        }),
      },
    };
    const catalog = { findOne: jest.fn(async () => ({ categoryId: 'pleksi' })) };
    const service = new MaterialTemplatesService(
      repo as never,
      catalog as never,
      catalog as never,
      catalog as never,
      catalog as never,
      catalog as never,
      {} as never,
    );
    return { service, repo };
  }

  it('aynı özellikleri farklı adla açmayı reddeder', async () => {
    const { service, repo } = build();
    await expect(
      service.create({
        name: 'Beyaz pleksi 2.8',
        categoryId: 'pleksi',
        defaultBrandId: 'b1',
        defaultColorId: 'c1',
        defaultSizeId: 's1',
        defaultThicknessId: 'k1',
        defaultVariant: ' dökme ',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('malzeme türü değişince eski türün markası, rengi, ebadı ve kalınlığı kalmaz', async () => {
    const { service, repo } = build();
    await service.update('t1', { categoryId: 'dekota' });
    expect(repo.update).toHaveBeenCalledWith('t1', {
      categoryId: 'dekota',
      defaultBrandId: null,
      defaultColorId: null,
      defaultSizeId: null,
      defaultThicknessId: null,
    });
    // Tür aynı kalırsa verilmeyen alanlara dokunulmaz.
    await service.update('t1', { categoryId: 'pleksi', description: 'x' });
    expect(repo.update).toHaveBeenLastCalledWith('t1', { categoryId: 'pleksi', description: 'x' });
  });

  it('alt türü farklıysa ayrı üründür', async () => {
    const { service, repo } = build();
    await service.create({
      name: 'Pleksi çekme',
      categoryId: 'pleksi',
      defaultBrandId: 'b1',
      defaultColorId: 'c1',
      defaultSizeId: 's1',
      defaultThicknessId: 'k1',
      defaultVariant: 'Çekme',
    });
    expect(repo.save).toHaveBeenCalled();
  });

  it('ad elle verilemez: gelen ad yok sayılır, ad özelliklerden üretilir', async () => {
    const row = { ...existing, category: { name: 'Pleksi' }, defaultBrand: { name: 'Akpolimer' }, defaultColor: null, defaultSize: null, defaultThickness: { valueMm: '2.80' } };
    const { service, repo } = build([row]);
    await service.update('t1', { name: 'Elle yazılmış ad', description: 'not' });
    const [, fields] = repo.update.mock.calls[0] as [string, Record<string, unknown>];
    expect(fields).not.toHaveProperty('name');
    expect(row.name).toBe('Pleksi Akpolimer 2,8 mm Dökme');
  });

  it('düzenlerken başka bir türün aynısına dönüştürmeyi reddeder', async () => {
    const other = { ...existing, id: 't2', defaultColorId: 'c2' };
    const { service } = build([existing, other]);
    await expect(service.update('t2', { defaultColorId: 'c1' })).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('kendi kaydını düzenlemek kopya sayılmaz', async () => {
    const { service, repo } = build();
    await service.update('t1', { description: 'not' });
    expect(repo.update).toHaveBeenCalled();
  });

  it('özelliği olmayan türleri alt tür ayırt eder (ad sayılmaz; addaki fark alt türe taşınmıştır)', () => {
    const a = templateKey({ categoryId: 'folyo', defaultVariant: '641' });
    const b = templateKey({ categoryId: 'folyo', defaultVariant: ' 641 ' });
    const c = templateKey({ categoryId: 'folyo', defaultVariant: '651' });
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
});

describe('MaterialTemplatesService.remove', () => {
  function build(plates: number, openQuotes: number) {
    const softRemove = jest.fn();
    const query = jest.fn(async (sql: string) => [{ n: sql.includes('material_plates') ? plates : openQuotes }]);
    const repo = { findOne: jest.fn(async () => ({ id: 't1' })), softRemove, manager: { query } };
    const service = new MaterialTemplatesService(repo as never, ...(Array(6).fill({}) as [never, never, never, never, never, never]));
    return { service, softRemove };
  }

  it('stok kalemi olan tür silinmez (kalemler adsız kalırdı)', async () => {
    const { service, softRemove } = build(3, 0);
    await expect(service.remove('t1')).rejects.toThrow('bağlı 3 stok kalemi');
    expect(softRemove).not.toHaveBeenCalled();
  });

  it('açık teklifte stoğa eklenmeyi bekleyen tür silinmez (teklif kabul edilemezdi)', async () => {
    const { service, softRemove } = build(0, 2);
    await expect(service.remove('t1')).rejects.toThrow('2 açık teklifte');
    expect(softRemove).not.toHaveBeenCalled();
  });

  it('kullanılmayan tür silinir', async () => {
    const { service, softRemove } = build(0, 0);
    await service.remove('t1');
    expect(softRemove).toHaveBeenCalledWith({ id: 't1' });
  });
});
