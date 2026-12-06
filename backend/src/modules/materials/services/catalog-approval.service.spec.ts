import { UserRole } from '../../../common/enums/user-role.enum';
import { ShopContext } from '../../../common/shop/shop-context';
import { CatalogApprovalGate } from './catalog-approval.service';

const SHOP = '11111111-1111-4111-8111-111111111111';
const USER = '22222222-2222-4222-8222-222222222222';

function gate(mode: string, role: string) {
  const ds = {
    query: jest.fn((sql: string) => Promise.resolve(sql.includes('FROM shops') ? [{ catalog_mode: mode }] : [{ role }])),
  };
  return new CatalogApprovalGate(ds as never, {} as never);
}
const inCtx = <T>(fn: () => T) => ShopContext.run({ shopId: SHOP, userId: USER }, fn);

describe('CatalogApprovalGate.required (kip ve rol farkı)', () => {
  it('basit kipte onay gerekmez', async () => {
    await expect(inCtx(() => gate('simple', UserRole.EMPLOYEE).required())).resolves.toBe(false);
  });
  it('ayrıntılı kipte işletme kullanıcısı için gerekir', async () => {
    await expect(inCtx(() => gate('detailed', UserRole.EMPLOYEE).required())).resolves.toBe(true);
  });
  it('ayrıntılı kipte sistem sahibi muaftır', async () => {
    await expect(inCtx(() => gate('detailed', UserRole.OWNER).required())).resolves.toBe(false);
  });
  it('bilinmeyen kip basit sayılır', async () => {
    await expect(inCtx(() => gate('???', UserRole.EMPLOYEE).required())).resolves.toBe(false);
  });
  it('onayda uygulama (bypass) denetimi atlar', async () => {
    const g = gate('detailed', UserRole.EMPLOYEE);
    await expect(inCtx(() => CatalogApprovalGate.bypass(() => g.required()))).resolves.toBe(false);
  });
  it('dükkân bağlamı yoksa gerekmez', async () => {
    await expect(gate('detailed', UserRole.EMPLOYEE).required()).resolves.toBe(false);
  });
});
