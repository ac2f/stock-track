import { EntityManager } from 'typeorm';
import { ShopContext } from '../../common/shop/shop-context';
import { allocateDocNo, DOC_KINDS, formatDocNo } from './doc-number';

const SHOP = '11111111-1111-4111-8111-111111111111';

/**
 * shop_counters + belge tablosunu bellekte taklit eden sahte yönetici. Gerçek veritabanı davranışı
 * (satır kilidi) canlı denemede ayrıca sınanır; burada sıra mantığı ve numara biçimi doğrulanır.
 */
function fakeManager(existing: string[] = [], counter?: number) {
  const state = { counter, taken: new Set(existing) };
  const manager = {
    query: jest.fn(async (sql: string, params: unknown[]) => {
      if (sql.includes('MAX(')) {
        const head = String(params[1]).replace('%', '');
        const nums = [...state.taken]
          .filter((n) => n.startsWith(head))
          .map((n) => Number(n.slice(head.length)));
        return [{ max: nums.length ? String(Math.max(...nums)) : null }];
      }
      if (sql.startsWith('INSERT INTO shop_counters')) {
        const seed = Number(params[2]);
        state.counter = state.counter === undefined ? seed : Math.max(state.counter + 1, seed);
        return [{ value: String(state.counter) }];
      }
      return [...state.taken].includes(String(params[1])) ? [{ '?column?': 1 }] : [];
    }),
  };
  return { manager: manager as unknown as EntityManager, state };
}

describe('Belge numarası', () => {
  const run = <T>(fn: () => Promise<T>) => ShopContext.forShop(SHOP, fn);
  const at = new Date('2026-05-10T10:00:00Z');

  it('biçim: SAT-2026-000123, ALS-…, TKF-2026-0001', () => {
    expect(formatDocNo('SAT', 2026, 123, 6)).toBe('SAT-2026-000123');
    expect(formatDocNo('ALS', 2026, 1, 6)).toBe('ALS-2026-000001');
    expect(formatDocNo('TKF', 2026, 1, 4)).toBe('TKF-2026-0001');
  });

  it('boş işletmede 1’den başlar, her çağrıda bir artar', async () => {
    const { manager } = fakeManager();
    const nos = await run(async () => [
      await allocateDocNo(manager, DOC_KINDS.sale, at),
      await allocateDocNo(manager, DOC_KINDS.sale, at),
      await allocateDocNo(manager, DOC_KINDS.sale, at),
    ]);
    expect(nos).toEqual(['SAT-2026-000001', 'SAT-2026-000002', 'SAT-2026-000003']);
  });

  it('eski numaralar varsa sayaç onların ilerisinden başlar (eski kayıtlara dokunulmaz)', async () => {
    const { manager } = fakeManager(['TKF-2026-0007', 'TKF-2026-0042', 'TKF-2025-0099']);
    const no = await run(() => allocateDocNo(manager, DOC_KINDS.quote, at));
    expect(no).toBe('TKF-2026-0043');
  });

  it('sayaç geride kalmışsa (elle/yerelden gelen numara) mevcut en büyüğün ilerisine atlar', async () => {
    const { manager } = fakeManager(['SAT-2026-000500'], 3);
    expect(await run(() => allocateDocNo(manager, DOC_KINDS.sale, at))).toBe('SAT-2026-000501');
  });

  it('yıl değişince sıra 1’den başlar (yıllık)', async () => {
    const { manager } = fakeManager(['SAT-2026-000009']);
    const no = await run(() => allocateDocNo(manager, DOC_KINDS.sale, new Date('2027-01-02T10:00:00Z')));
    expect(no).toBe('SAT-2027-000001');
  });

  it('tür başına ayrı sayaç anahtarı kullanılır', async () => {
    const { manager } = fakeManager();
    await run(() => allocateDocNo(manager, DOC_KINDS.purchase, at));
    const insert = (manager.query as jest.Mock).mock.calls.find((c) => String(c[0]).startsWith('INSERT'));
    expect(insert[1]).toEqual([SHOP, 'doc_ALS_2026', 1]);
  });

  it('dükkân bağlamı yoksa hata verir (başka işletmenin sırasına dokunamaz)', async () => {
    const { manager } = fakeManager();
    await expect(allocateDocNo(manager, DOC_KINDS.sale, at)).rejects.toThrow();
  });

  it('yılbaşı gecesi numara Türkiye yılını alır (sunucu UTC, hâlâ 31 Aralık)', async () => {
    const { manager } = fakeManager(['SAT-2026-000349']);
    const no = await run(() => allocateDocNo(manager, DOC_KINDS.sale, new Date('2026-12-31T22:00:00Z')));
    expect(no).toBe('SAT-2027-000001');
  });
});
