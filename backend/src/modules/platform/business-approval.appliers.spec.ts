import { ChangeRequestAppliers } from '../change-requests/change-request-appliers';
import { BusinessApprovalAppliers } from './business-approval.appliers';

describe('BusinessApprovalAppliers: çakışma', () => {
  function build(phone: string, taxNo: string) {
    const appliers = new ChangeRequestAppliers();
    const settings = { getBusiness: async () => ({ name: 'Ad', address: '', phone, taxNo }) };
    new BusinessApprovalAppliers(appliers, {} as never, settings as never).onModuleInit();
    const cr = {
      shopId: '11111111-1111-4111-8111-111111111111',
      proposed: { document: { businessTaxNo: '111' } },
      snapshot: { document: { businessName: 'Ad', businessAddress: '', businessPhone: '', businessTaxNo: '' } },
    };
    return appliers.get('business_info')!.conflicts!(cr as never);
  }

  it('talepte olmayan alanın değişmesi çakışma sayılmaz', async () => {
    expect(await build('0212', '')).toEqual([]);
  });

  it('istenen alan değiştiyse ekrandaki adıyla bildirilir', async () => {
    expect(await build('', '999')).toEqual(['"Vergi no" alanı değişmiş']);
  });
});
