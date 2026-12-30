import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { ShopAccessService } from '../shops/shop-access.service';
import { RegisterBusinessDto } from './dto/platform.dto';
import { draftHolder } from './owners.service';
import { opensDirectly } from './registration.service';

describe('işletme sahibi', () => {
  const admin = { id: 'u1', email: 'Ali@x.com' };
  it('taslak sahip: kayıtla gelen yöneticinin, ilk ve yöneticisiz işletme sistem sahibinin', () => {
    expect(draftHolder({ id: 's', email: 'ali@x.com', isFirst: true, admin }, 'p')).toBe('u1');
    expect(draftHolder({ id: 's', email: null, isFirst: true, admin }, 'p')).toBe('p');
    expect(draftHolder({ id: 's', email: null, isFirst: false, admin }, 'p')).toBe('u1');
    expect(draftHolder({ id: 's', email: null, isFirst: false, admin: null }, 'p')).toBe('p');
    expect(draftHolder({ id: 's', email: null, isFirst: false, admin: null }, null)).toBeNull();
  });

  it('yeni işletme yalnız sahip onaylı, işletmeleri düzgün ve hakkı varsa hemen açılır', () => {
    const ok = { status: 'active' as const, subscriptionUntil: null, isActive: true };
    expect(opensDirectly('approved', [ok], 1)).toBe(true);
    expect(opensDirectly('approved', [ok, ok], 1)).toBe(false);
    expect(opensDirectly('approved', [ok, ok, ok], null)).toBe(true);
    expect(opensDirectly('draft', [ok], null)).toBe(false);
    expect(opensDirectly('approved', [], null)).toBe(false);
    expect(opensDirectly('approved', [ok, { ...ok, subscriptionUntil: '2020-01-01' }], null)).toBe(false);
    expect(opensDirectly('approved', [ok, { ...ok, status: 'suspended' }], null)).toBe(false);
  });

  it('firma kaydında ünvan zorunlu; kimlik/vergi numarası alanı yoktur', async () => {
    const base = { businessName: 'AB', ownerName: 'Ali Can', email: 'a@b.co', phone: '05551112233', password: 'Deneme1234x', province: 'Bursa', district: 'Nilüfer', labelIds: ['11111111-1111-4111-8111-111111111111'], acceptTerms: true };
    const errs = async (x: object) => (await validate(plainToInstance(RegisterBusinessDto, { ...base, ...x }), { whitelist: true, forbidNonWhitelisted: true })).map((e) => e.property);
    expect(await errs({})).toEqual([]);
    expect(await errs({ ownerKind: 'company' })).toEqual(['companyName']);
    expect(await errs({ ownerKind: 'company', companyName: 'AB Ltd.' })).toEqual([]);
    expect(await errs({ nationalId: '1' })).toEqual(['nationalId']);
  });

  it('sistem sahibinde başkasının işletmesi ayrılır; sahibi yazılmamış olan kendisinindir', async () => {
    const shop = (id: string) => ({ id, name: id, isActive: true, status: 'active', features: {}, createdAt: new Date() });
    const query = jest.fn(async (sql: string) =>
      sql.includes('business_owners')
        ? [{ id: 'a', own: true, orphan: false, member: false }, { id: 'b', own: null, orphan: true, member: false }, { id: 'c', own: null, orphan: false, member: false }, { id: 'd', own: false, orphan: false, member: true }]
        : [{ advanced_finance: false }],
    );
    const svc = new ShopAccessService({ find: async () => ['a', 'b', 'c', 'd'].map(shop), manager: { query } } as never, {} as never, { wrap: (_s: string, _g: string, _k: string, _t: number, f: () => unknown) => f() } as never);
    expect((await svc.listFor({ id: 'p', role: 'owner' })).map((s) => s.relation)).toEqual(['own', 'own', 'platform', 'member']);
  });
});
