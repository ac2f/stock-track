import type { DataSource, EntityManager, Repository } from 'typeorm';
import { ShopContext } from '../../common/shop/shop-context';
import { LimitReachedException, LimitsService } from '../licensing/limits.service';
import type { PriceStrategy } from './entities/price-strategy.entity';
import { newStrategyCode, normalizeStrategyCode, PriceStrategiesService } from './price-strategies.service';
import { StoredStrategy, strategyView } from './stored-strategy';

const SHOP = '11111111-1111-4111-8111-111111111111';
const CUSTOMER = '22222222-2222-4222-8222-222222222222';
const definition = {
  days: 90,
  constants: [{ name: 'Oran', value: 100 }],
  inputs: [],
  steps: [{ name: 'Fiyat', formula: 'm² × Oran + iş sayısı' }],
};
const row = { id: 's1', shopId: SHOP, code: 'FS-ABCDEFGH', name: 'Deneme', revision: 4, definition, sharedAt: null } as unknown as PriceStrategy;
const line = { widthMm: 1000, heightMm: 2000, quantity: 2 };

function service(opts: { found?: PriceStrategy | null; jobs?: number } = {}) {
  const repo = { findOne: jest.fn(async () => (opts.found === undefined ? row : opts.found)) };
  const ds = { query: jest.fn(async () => [{ n: String(opts.jobs ?? 0), total: '0' }]) };
  return { repo, ds, s: new PriceStrategiesService(repo as unknown as Repository<PriceStrategy>, ds as unknown as DataSource, {} as LimitsService, { baseCurrency: 'TRY', convert: async (a: number) => ({ amount: Math.round((a / 40) * 100) / 100, rate: 1 / 40 }) } as never) };
}
const inShop = <T>(fn: () => Promise<T>) => ShopContext.forShop(SHOP, fn);

describe('teklif kalemindeki strateji kopyası', () => {
  it('o anki tanımı, girdileri ve sonucu saklar', async () => {
    const { s, ds } = service({ jobs: 3 });
    const r = await inShop(() => s.forQuoteLine({ strategyId: 's1', price: 403 }, line, CUSTOMER, 1));
    expect(r).toMatchObject({ code: 'FS-ABCDEFGH', revision: 4, price: 403, definition, inputs: [{ key: 'm2', value: 4 }, { key: 'is sayisi', value: 3 }] });
    expect(ds.query).toHaveBeenCalledWith(expect.stringContaining('shop_id = $1'), [SHOP, CUSTOMER, expect.any(Date)]);
  });
  it('dövizli teklifte sonuç kurla çevrilir, dökümde görünür', async () => {
    const { s } = service({ jobs: 3 });
    const r = await inShop(() => s.forQuoteLine({ strategyId: 's1', price: 10.07 }, line, CUSTOMER, 1, 'USD'));
    expect(r.price).toBe(10.07);
    expect(r.steps.at(-1)).toEqual({ name: 'USD karşılığı (1 USD = 40 TRY)', value: 10.07 });
  });
  it('ekranda görülen fiyat artık tutmuyorsa kaydetmez', async () => {
    const { s } = service({ jobs: 4 });
    await expect(inShop(() => s.forQuoteLine({ strategyId: 's1', price: 403 }, line, CUSTOMER, 2))).rejects.toMatchObject({ response: { code: 'STRATEGY_CHANGED', message: expect.stringContaining('2. kalem') } });
  });
  it('eksik ölçü 0 sayılmaz, silinmiş strateji yeni kalemde kullanılamaz', async () => {
    await expect(inShop(() => service().s.forQuoteLine({ strategyId: 's1' }, { quantity: 1 }, CUSTOMER, 1))).rejects.toThrow('Eksik değer: m²');
    await expect(inShop(() => service({ found: null }).s.forQuoteLine({ strategyId: 's1' }, line, CUSTOMER, 1))).rejects.toThrow('artık yok');
  });
  it('ekrana formül ve sabit gitmez; tutar farklıysa elle değiştirilmiş sayılır', () => {
    const stored = { code: 'FS-1', price: 403, definition, inputs: [], steps: [] } as unknown as StoredStrategy;
    expect(strategyView(stored, '403.00')).toEqual({ code: 'FS-1', price: 403, inputs: [], steps: [], edited: false });
    expect(strategyView(stored, 400)).toMatchObject({ edited: true });
    expect(strategyView(null, 5)).toBeNull();
  });
});

describe('paylaşma', () => {
  it('numara biçimi: elle yazılan hâller aynı numarayı bulur', () => {
    const code = newStrategyCode();
    expect(code).toMatch(/^FS-[0-9A-Z]{8}$/);
    for (const v of [code.toLowerCase(), ` ${code} `, code.slice(3), code.replace('-', ' ')]) expect(normalizeStrategyCode(v)).toBe(code);
  });
  it('paylaşıma kapalı strateji bulunamaz', async () => {
    await expect(inShop(() => service().s.sharedPreview('FS-ABCDEFGH'))).rejects.toThrow('paylaşılan bir strateji yok');
  });
  it('ön izlemede yalnız stratejinin kendisi vardır', async () => {
    const other = { ...row, shopId: CUSTOMER, sharedAt: new Date() } as PriceStrategy;
    const v = await inShop(() => service({ found: other }).s.sharedPreview('fs-abcdefgh'));
    expect(Object.keys(v).sort()).toEqual(['code', 'constants', 'description', 'inputs', 'name', 'own', 'steps']);
    expect(v.own).toBe(false);
  });
});

describe('strateji sınırı', () => {
  const limits = (used: number, plan: number | null | undefined, special?: Record<string, number | null>) => {
    const query = jest.fn(async (sql: string) => {
      if (sql.includes('FROM plans')) return plan === undefined ? [] : [{ max_price_strategies: plan }];
      if (sql.includes('price_strategies t')) return [{ n: String(used) }];
      if (sql.includes('parent_shop_id FROM shops')) return [{ id: SHOP, name: 'A', plan: 'p', limits: special ?? null, parent_shop_id: null }];
      return [{ n: '0' }];
    });
    const m = { query } as unknown as EntityManager;
    return () => new LimitsService(m as unknown as DataSource).assertStrategySlot(m, SHOP);
  };
  it('işletmeye özel > paket > 1', async () => {
    await expect(limits(0, undefined)()).resolves.toBeUndefined();
    await expect(limits(1, undefined)()).rejects.toBeInstanceOf(LimitReachedException);
    await expect(limits(1, 3)()).resolves.toBeUndefined();
    await expect(limits(2, 3, { priceStrategies: 2 })()).rejects.toThrow('2/2');
    await expect(limits(9, 1, { priceStrategies: null })()).resolves.toBeUndefined();
  });
  it('sınır sonradan düştüyse yalnız yenisi engellenir', async () => {
    await expect(limits(5, 1)()).rejects.toThrow('Var olan stratejileriniz çalışmaya devam eder');
  });
});
