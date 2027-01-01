import { MaterialTemplatesController } from '../controllers/material-templates.controller';

const T = { id: 't', name: 'Pleksi 3 mm' };
function setup(required: boolean, request: unknown) {
  const diff = { template: T, values: { isActive: false }, before: { isActive: true } };
  const templates = { update: jest.fn(async () => T), updateDiff: jest.fn(async () => diff), readable: jest.fn(async (x: unknown) => x) };
  const approval = { required: async () => required, submitTemplateUpdate: jest.fn(async () => request) };
  const res = { status: jest.fn() };
  const ctl = new MaterialTemplatesController(templates as never, {} as never, approval as never);
  return { templates, approval, res, run: () => ctl.update('t', { isActive: false }, res as never) };
}

describe('ürün türü düzenleme onayı', () => {
  it('onay gerekiyorsa tür değişmez, 202 ve talep döner', async () => {
    const s = setup(true, { title: 'x' });
    await expect(s.run()).resolves.toMatchObject({ pendingApproval: true });
    expect(s.res.status).toHaveBeenCalledWith(202);
    expect(s.templates.update).not.toHaveBeenCalled();
  });
  it('değişen alan yoksa talep açılmaz', async () => {
    const s = setup(true, null);
    await expect(s.run()).resolves.toBe(T);
    expect(s.res.status).not.toHaveBeenCalled();
    expect(s.templates.update).not.toHaveBeenCalled();
  });
  it('onay gerekmiyorsa hemen yazılır', async () => {
    const s = setup(false, null);
    await s.run();
    expect(s.templates.update).toHaveBeenCalled();
    expect(s.approval.submitTemplateUpdate).not.toHaveBeenCalled();
  });
});
