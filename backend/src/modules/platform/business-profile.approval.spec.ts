import { ForbiddenException } from '@nestjs/common';
import { BusinessProfileService } from './business-profile.service';

const SHOP = '11111111-1111-4111-8111-111111111111';
const shop = { id: SHOP, name: 'Eski Ad', legalName: null, phone: '111', province: 'Ankara', district: 'Çankaya' };

function build() {
  const submit = jest.fn(() => Promise.resolve({ request: null, created: true }));
  const requests = { submit, pendingForShop: jest.fn(() => Promise.resolve([])) };
  const geo = {
    canonicalProvince: (p: string) => p,
    canonicalDistrict: (_p: string, d: string) => d,
  };
  const svc = new BusinessProfileService(
    { findOne: () => Promise.resolve({ ...shop }) } as never,
    {} as never,
    geo as never,
    {} as never,
    requests as never,
  );
  const update = jest.spyOn(svc, 'update').mockResolvedValue({ id: SHOP } as never);
  jest.spyOn(svc, 'get').mockResolvedValue({ id: SHOP } as never);
  return { svc, submit, update };
}
const actor = { id: 'u1', name: 'Ali' };

describe('BusinessProfileService.updateWithApproval', () => {
  it('kimlik/iletişim alanları onaya gider, anında UYGULANMAZ', async () => {
    const { svc, submit, update } = build();
    await svc.updateWithApproval(SHOP, { name: 'Yeni Ad', phone: '222' }, actor, { canManage: true, isOwner: false });
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'business_info',
        proposed: { profile: { name: 'Yeni Ad', phone: '222' } },
        snapshot: { profile: { name: 'Eski Ad', phone: '111' } },
      }),
    );
    expect(update).not.toHaveBeenCalled();
  });

  it('tercihler (paylaşım/rehber) anında uygulanır, talep açılmaz', async () => {
    const { svc, submit, update } = build();
    await svc.updateWithApproval(SHOP, { directoryVisible: true } as never, actor, { canManage: true, isOwner: false });
    expect(submit).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith(SHOP, { directoryVisible: true }, true);
  });

  it('karışık istekte alanlar ayrılır: kimlik onaya, tercih anında', async () => {
    const { svc, submit, update } = build();
    await svc.updateWithApproval(SHOP, { name: 'X Ad', directoryVisible: false } as never, actor, { canManage: false, isOwner: false });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith(SHOP, { directoryVisible: false }, false);
  });

  it('sistem sahibi her şeyi anında değiştirir', async () => {
    const { svc, submit, update } = build();
    await svc.updateWithApproval(SHOP, { name: 'Yeni' }, actor, { canManage: true, isOwner: true });
    expect(submit).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith(SHOP, { name: 'Yeni' }, true);
  });

  it('yalnız il değişen onaylı talepte adı aynı kalan ilçe silinmez; yeni ilde olmayan ilçe taşınmaz', async () => {
    const { svc, update } = build();
    await svc.applyApproved(SHOP, { province: 'Düzce' });
    expect(update).toHaveBeenLastCalledWith(SHOP, { province: 'Düzce', district: 'Çankaya' }, true);
    (svc as unknown as { geo: { canonicalDistrict: () => null } }).geo.canonicalDistrict = () => null;
    await svc.applyApproved(SHOP, { province: 'Düzce' });
    expect(update).toHaveBeenLastCalledWith(SHOP, { province: 'Düzce' }, true);
  });

  it('il/ilçe talep anında çözülür', async () => {
    const { svc, submit } = build();
    await svc.updateWithApproval(SHOP, { province: 'İzmir', district: 'Bornova' }, actor, { canManage: true, isOwner: false });
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({ proposed: { profile: { province: 'İzmir', district: 'Bornova' } } }),
    );
  });

  it('katalog kipini yönetici olmayan değiştiremez (anında yoldaki denetim korunur)', async () => {
    const { svc, update } = build();
    update.mockRestore();
    jest.spyOn(svc, 'get').mockResolvedValue({ id: SHOP } as never);
    await expect(
      svc.updateWithApproval(SHOP, { catalogMode: 'detailed' } as never, actor, { canManage: false, isOwner: false }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
