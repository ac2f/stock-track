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
    const svc = new PlateIntakeService(repo as never, categories as never, none, none, none, none, none, { required: async () => false } as never, none);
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
