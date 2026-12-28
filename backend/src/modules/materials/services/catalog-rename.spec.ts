import { PriceRule } from '../entities/price-rule.entity';
import { MaterialBrandsService } from './material-brands.service';
import { MaterialCategoriesService } from './material-categories.service';
import { MaterialSizesService } from './material-sizes.service';
import { MaterialThicknessesService } from './material-thicknesses.service';
import { PriceRulesService } from './price-rules.service';

/** Katalog kaydı düzeltilince ya da silinince ona bağlı yerler: stok kalemindeki kopya ve fiyat çatıları. */
function build(rows: Record<string, unknown>[], rules: Record<string, unknown>[] = []) {
  const manager = {
    find: jest.fn(async (e: unknown) => (e === PriceRule ? rules : [])),
    update: jest.fn(async (..._a: unknown[]) => ({ affected: 1 })),
  };
  const repo = {
    manager,
    find: async () => rows,
    findOne: async ({ where: { id } }: { where: { id: string } }) => ({ ...rows.find((r) => r.id === id) }),
    save: jest.fn(async (x: unknown) => x),
    softRemove: jest.fn(),
  };
  const used = { count: async () => 0, update: jest.fn() };
  const plates = { count: async () => 0, update: jest.fn() };
  return {
    manager, repo, plates,
    brands: new MaterialBrandsService(repo as never, used as never, plates as never, used as never),
    thicknesses: new MaterialThicknessesService(repo as never, used as never, plates as never),
    sizes: new MaterialSizesService(repo as never, used as never, plates as never),
    categories: new MaterialCategoriesService(repo as never, used as never),
  };
}

const alfa = { id: 'a', categoryId: 'c', name: 'Alfa' };
const beta = { id: 'b', categoryId: 'c', name: 'Beta' };

describe('katalog kaydının adı değişince', () => {
  it('marka adı ve kalınlık stok kalemlerindeki kopyaya da yazılır', async () => {
    const b = build([alfa]);
    await b.brands.update('a', { name: ' Delta  X ' });
    expect(b.repo.save).toHaveBeenCalledWith(expect.objectContaining({ name: 'Delta X' }));
    expect(b.plates.update).toHaveBeenCalledWith({ brandId: 'a' }, { brand: 'Delta X' });
    const t = build([{ id: 't', categoryId: 'c', valueMm: 3 }]);
    await t.thicknesses.update('t', { valueMm: 3.2 });
    expect(t.plates.update).toHaveBeenCalledWith({ thicknessId: 't' }, { thicknessMm: 3.2 });
  });

  it('fiyat çatısındaki "hariç" kaydı yeni adı taşır', async () => {
    const ref = { id: 'a', key: 'alfa', label: 'Alfa' };
    const other = { id: 'b', key: 'beta', label: 'Beta' };
    const { brands, manager } = build([alfa], [{ id: 'r', exclusions: { brands: [ref, other], colors: [] } }, { id: 's', exclusions: null }]);
    await brands.update('a', { name: 'Delta' });
    expect(manager.update.mock.calls).toEqual([
      [PriceRule, 'r', { exclusions: { brands: [{ id: 'a', key: 'delta', label: 'Delta' }, other], colors: [] } }],
    ]);
  });

  it('boş ad reddedilir; kopyaları birleştirmek için aynı ad verilebilir', async () => {
    const b = build([alfa, beta]);
    await expect(b.brands.update('b', { name: '  ' })).rejects.toMatchObject({ status: 400 });
    await expect(b.categories.update('b', { name: '   ' })).rejects.toMatchObject({ status: 400 });
    await b.brands.update('b', { name: 'alfa' });
    await b.categories.update('b', { name: 'alfa' });
    expect(b.repo.save).toHaveBeenCalledTimes(2);
  });
});

describe('fiyat çatısında kullanılan katalog kaydı', () => {
  it('silinemez; hangi çatıda olduğu söylenir', async () => {
    const inScope = build([alfa], [{ id: 'r', brandId: 'a', brand: alfa, category: { name: 'Pleksi' } }]);
    await expect(inScope.brands.remove('a')).rejects.toThrow('Pleksi · Alfa');
    const excluded = build([alfa], [{ id: 'r', category: { name: 'Pleksi' }, exclusions: { brands: [{ id: 'a', key: 'alfa', label: 'Alfa' }] } }]);
    await expect(excluded.brands.remove('a')).rejects.toMatchObject({ status: 409 });
    expect(excluded.repo.softRemove).not.toHaveBeenCalled();
    const free = build([alfa], [{ id: 'r', brandId: 'b' }]);
    await free.brands.remove('a');
    expect(free.repo.softRemove).toHaveBeenCalled();
    const cat = build([alfa], [{ id: 'r', categoryId: 'a', category: alfa }]);
    await expect(cat.categories.remove('a')).rejects.toMatchObject({ status: 409 });
  });

  it('eskiden silinmiş "hariç" kaydı çatının düzenlenmesini engellemez', async () => {
    const gone = async () => Promise.reject(Object.assign(new (jest.requireActual('@nestjs/common').NotFoundException)('Marka bulunamadı.')));
    const service = Object.assign(Object.create(PriceRulesService.prototype), {
      categories: { findOne: async () => ({ id: 'c', name: 'Pleksi' }) },
      brands: { findOne: async (id: string) => (id === 'a' ? { ...alfa } : gone()) },
      rulesRepo: { create: (x: unknown) => x },
    }) as unknown as { draftRule: (d: unknown) => Promise<PriceRule> };
    const draft = await service.draftRule({ categoryId: 'c', excludedBrandIds: ['silinmis', 'a'] });
    expect(draft.exclusions?.brands?.map((r) => r.id)).toEqual(['a']);
    await expect(service.draftRule({ categoryId: 'c', brandId: 'silinmis' })).rejects.toMatchObject({ status: 404 });
  });
});

