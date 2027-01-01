import { ShopContext } from '../../../common/shop/shop-context';
import { MeasurementType } from '../../../common/enums/measurement-type.enum';
import { inOrder } from '../../../common/utils/in-order';
import { PlateIntakeService } from './plate-intake.service';

const tick = () => new Promise((r) => setTimeout(r, 1));

describe('Aynı anda aynı yeni türde ürün girişi', () => {
  it('tür ve ürün türü bir kez açılır, hiçbir istek reddedilmez', async () => {
    const cats: { id: string; name: string }[] = [];
    const templates: { id: string; categoryId: string; name: string }[] = [];
    const categories = {
      findAll: async () => [...cats],
      findOrCreateByName: async (name: string) => {
        const hit = cats.find((c) => c.name === name);
        await tick();
        if (hit) return hit;
        if (cats.some((c) => c.name === name)) throw new Error('Bu kayıt zaten var');
        const row = { id: `c${cats.length}`, name };
        cats.push(row);
        return row;
      },
    };
    const repo = {
      find: async () => {
        const all = [...templates];
        await tick();
        return all;
      },
      findOne: async () => templates[0],
      create: (x: object) => x,
      save: async (x: { categoryId: string }) => {
        const row = { ...x, id: `t${templates.length}`, name: 'Vida' };
        templates.push(row);
        return row;
      },
      manager: { query: async () => [], find: async () => [], update: async () => undefined },
    };
    const none = {} as never;
    const svc = new PlateIntakeService(repo as never, categories as never, none, none, none, none, none, { required: async () => false, categoryRequired: async () => false } as never, none);
    const item = { categoryName: 'Vida', measurementType: MeasurementType.PIECE } as never;
    const ids = await Promise.all([1, 2, 3, 4].map(() => svc.resolveTemplateByNames(item)));
    expect(new Set(ids).size).toBe(1);
    expect(cats).toHaveLength(1);
    expect(templates).toHaveLength(1);
  });

  it('sıradaki işin hatası sonrakini durdurmaz, başka anahtar beklemez', async () => {
    const log: string[] = [];
    const a = inOrder('x', async () => {
      await tick();
      log.push('a');
      throw new Error('olmadı');
    });
    const b = inOrder('x', async () => log.push('b'));
    const c = inOrder('y', async () => log.push('c'));
    await expect(a).rejects.toThrow('olmadı');
    await Promise.all([b, c]);
    expect(log).toEqual(['c', 'a', 'b']);
  });
});

describe('Toplu stok girişi tek işlemdir', () => {
  const build = (failAt?: number) => {
    const written: { sku?: string; manager: unknown }[] = [];
    const manager = { tx: true, query: async () => [] };
    const rolledBack = jest.fn();
    const connection = {
      transaction: async (cb: (m: unknown) => Promise<void>) => {
        try {
          await cb(manager);
        } catch (e) {
          rolledBack();
          throw e;
        }
      },
    };
    const repo = { manager: { connection } };
    const plates = {
      createSheets: async (dto: { sku?: string }, m: unknown) => {
        if (written.length === failAt) throw new Error('kod dolu');
        written.push({ sku: dto.sku, manager: m });
        return [`p${written.length}`];
      },
    };
    const none = {} as never;
    const svc = new PlateIntakeService(repo as never, none, none, none, none, none, plates as never, { required: async () => false, categoryRequired: async () => false } as never, { assertCanAdd: async () => undefined } as never);
    return { svc, written, manager, rolledBack };
  };
  const batch = (...items: object[]) => ({ items: items.map((i) => ({ templateId: 't1', ...i })) }) as never;

  it('ortadaki kalem hata verirse hepsi aynı işlemle geri alınır', async () => {
    const t = build(2);
    await expect(ShopContext.run({ shopId: 's1' } as never, () => t.svc.createBatch(batch({}, {}, {})))).rejects.toThrow('kod dolu');
    expect(t.written.every((w) => w.manager === t.manager)).toBe(true);
    expect(t.rolledBack).toHaveBeenCalledTimes(1);
  });

  it('elle gönderilen stok kodu kullanılmaz; her kalemin kodunu sistem verir', async () => {
    const t = build();
    const r = await ShopContext.run({ shopId: 's1' } as never, () => t.svc.createBatch(batch({ sku: 'A1', copies: 3 }, {})));
    expect(t.written.map((w) => w.sku)).toEqual([undefined, undefined, undefined, undefined]);
    expect(r.created).toBe(4);
  });
});

describe('katalogda olmayan malzeme türü', () => {
  const build = (needed: boolean) => {
    const submitCategoryCreate = jest.fn(async () => ({ id: 'cr1' }));
    const categories = { findByName: async (n: string) => (n.trim().toLowerCase() === 'pleksi' ? { id: 'c1', name: 'Pleksi' } : null), findOrCreateByName: jest.fn() };
    const none = {} as never;
    const approval = { required: async () => false, categoryRequired: async () => needed, submitCategoryCreate };
    const svc = new PlateIntakeService({ find: async () => [] } as never, categories as never, none, none, none, none, none, approval as never, { assertCanAdd: async () => undefined } as never);
    return { svc, categories, submitCategoryCreate };
  };

  it('basit katalogda da açılmaz: onaya gider, stok girişi hiçbir şey yazmaz', async () => {
    const t = build(true);
    await expect(ShopContext.run({ shopId: 's1' } as never, () => t.svc.createBatch({ items: [{ categoryName: 'Uydurma' }, { categoryName: 'uydurma ' }] } as never))).rejects.toThrow('onayına gönderildi: uydurma');
    expect(t.submitCategoryCreate).toHaveBeenCalledTimes(1);
    expect(t.categories.findOrCreateByName).not.toHaveBeenCalled();
  });
  it('"türü kaydet" yolunda da onaya gider', async () => {
    const t = build(true);
    const r = await ShopContext.run({ shopId: 's1' } as never, () => t.svc.ensureTemplate({ categoryName: 'Uydurma' } as never));
    expect(r).toMatchObject({ pendingApproval: true, template: null });
  });
  it('var olan tür ve sistem sahibi için onay istenmez', async () => {
    await expect(build(true).svc.assertCategories([{ categoryName: 'pleksi' }, { templateId: 't1' }] as never)).resolves.toBeUndefined();
    await expect(build(false).svc.assertCategories([{ categoryName: 'Uydurma' }] as never)).resolves.toBeUndefined();
  });
});
