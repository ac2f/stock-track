import { HttpException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { QuoteStatus } from '../../common/enums/quote-status.enum';
import { limitReachedMessage, USAGE_KIND_CODE, USAGE_KINDS } from '../../common/licensing/limits';
import { ACTIVE_CUSTOMER_SQL, PENDING_QUOTE_SQL, PENDING_QUOTE_STATUSES, STOCK_ITEM_SQL } from '../../common/licensing/usage-sql';
import { ShopContext } from '../../common/shop/shop-context';
import { LimitsService, UsageLimitException } from './limits.service';

const ROOT = '33333333-3333-4333-8333-333333333333';
const USER = '44444444-4444-4444-8444-444444444444';

/** Veritabanı yerine desen eşleyen sahte sorgu (kilit çağrıları kaydedilir). */
function fake(opts: { used: Partial<Record<'material_plates' | 'quotes' | 'customers', number>>; plan?: Record<string, number | null>; override?: object; role?: string }) {
  const calls: string[] = [];
  const q = {
    calls,
    query: jest.fn(async (sql: string) => {
      calls.push(sql.replace(/\s+/g, ' ').trim());
      if (/FROM users WHERE id/.test(sql)) return [{ role: opts.role ?? 'employee' }];
      if (/FOR UPDATE/.test(sql)) return [];
      if (/FROM shops WHERE id = \$1 AND deleted_at IS NULL/.test(sql)) {
        return [{ id: ROOT, name: 'Test', plan: 'standard', limits: opts.override ?? {}, parent_shop_id: null }];
      }
      if (/FROM plans/.test(sql)) {
        return [{ max_branches: 1, max_employees: 1, max_devices: 2, max_stock_items: 50, max_pending_quotes: 2, max_customers: 50, ...opts.plan }];
      }
      const t = /FROM (material_plates|quotes|customers) t/.exec(sql);
      if (t) return [{ n: String(opts.used[t[1] as 'quotes'] ?? 0) }];
      throw new Error(`beklenmeyen sorgu: ${sql}`);
    }),
  };
  return q;
}

const service = (q: ReturnType<typeof fake>, replica = false) =>
  new LimitsService(q as never, { get: () => ({ role: replica ? 'replica' : 'primary' }) } as unknown as ConfigService);

async function codeOf(p: Promise<unknown>): Promise<{ code?: string; status: number; message?: string } | null> {
  try {
    await p;
    return null;
  } catch (e) {
    expect(e).toBeInstanceOf(UsageLimitException);
    const ex = e as HttpException;
    const body = ex.getResponse() as { code?: string; message?: string };
    return { code: body.code, status: ex.getStatus(), message: body.message };
  }
}

it('limit iletileri yalnız programda bulunan çözümü önerir (stok ve caride "pasife al" yok, silme var)', () => {
  for (const k of ['stockItems', 'customers'] as const) {
    const t = limitReachedMessage(k, 5, 5);
    expect(t).not.toContain('pasif');
    expect(t).toContain('silin');
  }
});

describe('kullanım limiti kancası (LimitsService.assertCanAdd)', () => {
  it('sayım tanımları tek yerde: bekleyen teklif yalnız taslak/gönderilmiş, cari anonimleşmişi saymaz', () => {
    expect([...PENDING_QUOTE_STATUSES]).toEqual([QuoteStatus.DRAFT, QuoteStatus.SENT]);
    expect(PENDING_QUOTE_SQL.where).toContain(`'draft'`);
    expect(PENDING_QUOTE_SQL.where).toContain(`'sent'`);
    for (const s of ['accepted', 'rejected', 'expired', 'converted']) expect(PENDING_QUOTE_SQL.where).not.toContain(`'${s}'`);
    expect(PENDING_QUOTE_SQL.where).toContain('valid_until');
    expect(ACTIVE_CUSTOMER_SQL.where).toContain('anonymized_at IS NULL');
    expect(ACTIVE_CUSTOMER_SQL.where).toContain('deleted_at IS NULL');
    expect(STOCK_ITEM_SQL.where).toContain('is_active');
    expect(STOCK_ITEM_SQL.where).toContain('deleted_at IS NULL');
  });

  it('varsayılan 50 stok: 49 varken 1 eklenir, 50 iken STOCK_LIMIT 409', async () => {
    await expect(service(fake({ used: { material_plates: 49 } })).assertCanAdd(ROOT, 'stock')).resolves.toBeUndefined();
    const r = await codeOf(service(fake({ used: { material_plates: 50 } })).assertCanAdd(ROOT, 'stock'));
    expect(r).toMatchObject({ code: 'STOCK_LIMIT', status: 409 });
    expect(r?.message).toContain('50/50');
  });

  it('toplu ekleme: kalan haktan fazlası reddedilir (mevcut sayı + eklenecek)', async () => {
    const s = service(fake({ used: { material_plates: 48 } }));
    await expect(s.assertCanAdd(ROOT, 'stock', 2)).resolves.toBeUndefined();
    expect(await codeOf(s.assertCanAdd(ROOT, 'stock', 3))).toMatchObject({ code: 'STOCK_LIMIT' });
  });

  it('bekleyen teklif varsayılan 2, cari 50; kodlar QUOTE_LIMIT / CUSTOMER_LIMIT', async () => {
    expect(await codeOf(service(fake({ used: { quotes: 2 } })).assertCanAdd(ROOT, 'quote'))).toMatchObject({ code: 'QUOTE_LIMIT', status: 409 });
    await expect(service(fake({ used: { quotes: 1 } })).assertCanAdd(ROOT, 'quote')).resolves.toBeUndefined();
    expect(await codeOf(service(fake({ used: { customers: 50 } })).assertCanAdd(ROOT, 'customer'))).toMatchObject({ code: 'CUSTOMER_LIMIT' });
    expect(Object.values(USAGE_KIND_CODE).sort()).toEqual(['CUSTOMER_LIMIT', 'QUOTE_LIMIT', 'STOCK_LIMIT']);
    expect(USAGE_KINDS).toHaveLength(3);
  });

  it('işletmeye özel değer paketi ezer; null sınırsızdır; limit zaten aşılmışsa yalnız yeni ekleme reddedilir', async () => {
    await expect(service(fake({ used: { material_plates: 500 }, override: { stockItems: null } })).assertCanAdd(ROOT, 'stock', 10)).resolves.toBeUndefined();
    await expect(service(fake({ used: { customers: 80 }, override: { customers: 100 } })).assertCanAdd(ROOT, 'customer')).resolves.toBeUndefined();
    // Paket 50, kullanım 70 (yükseltme öncesinden kalan): yeni ekleme reddedilir, hata fırlatan tek şey ekleme kancasıdır.
    expect(await codeOf(service(fake({ used: { material_plates: 70 } })).assertCanAdd(ROOT, 'stock'))).toMatchObject({ code: 'STOCK_LIMIT' });
  });

  it('işlem (manager) verilirse ana dükkân FOR UPDATE kilitlenir ve sayım kilitten SONRA yapılır; verilmezse kilit yok', async () => {
    const m = fake({ used: { material_plates: 1 } });
    await service(fake({ used: {} })).assertCanAdd(ROOT, 'stock', 1, m as never);
    const lockAt = m.calls.findIndex((c) => /FOR UPDATE/.test(c));
    const countAt = m.calls.findIndex((c) => /FROM material_plates t/.test(c));
    expect(lockAt).toBeGreaterThanOrEqual(0);
    expect(countAt).toBeGreaterThan(lockAt);
    const noTx = fake({ used: { material_plates: 1 } });
    await service(noTx).assertCanAdd(ROOT, 'stock');
    expect(noTx.calls.some((c) => /FOR UPDATE/.test(c))).toBe(false);
  });

  it('sistem sahibi (owner) muaftır; replikada (yerel sunucu) denetlenmez', async () => {
    const full = { used: { material_plates: 50, quotes: 2, customers: 50 } };
    await ShopContext.run({ userId: USER }, async () => {
      await expect(service(fake({ ...full, role: 'owner' })).assertCanAdd(ROOT, 'stock', 5)).resolves.toBeUndefined();
      expect(await codeOf(service(fake({ ...full, role: 'employee' })).assertCanAdd(ROOT, 'stock'))).toMatchObject({ code: 'STOCK_LIMIT' });
    });
    await expect(service(fake({ ...full, role: 'owner' })).assertCanAdd(ROOT, 'quote', 1, undefined, USER)).resolves.toBeUndefined();
    const rep = fake(full);
    await expect(service(rep, true).assertCanAdd(ROOT, 'stock')).resolves.toBeUndefined();
    expect(rep.query).not.toHaveBeenCalled();
  });

  it('sıfır/negatif adet kontrol edilmez', async () => {
    const q = fake({ used: { material_plates: 50 } });
    await expect(service(q).assertCanAdd(ROOT, 'stock', 0)).resolves.toBeUndefined();
    expect(q.query).not.toHaveBeenCalled();
  });
});
