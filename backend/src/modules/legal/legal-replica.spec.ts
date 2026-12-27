import { LegalService } from './legal.service';
import { LEGAL_TEMPLATES } from './legal-templates';

/**
 * Yasal metin şablonları yalnız merkezde eklenir. Yerel sunucu da eklerse aynı tür ve sürüm iki kimlikle olur, merkezden
 * ilk yükleme "duplicate key (kind, version)" hatasıyla durur ve yeni kurulan yerel sunucu hiç açılmaz.
 */
describe('yasal metin şablonları ve yerel sunucu', () => {
  const role = process.env.SYNC_ROLE;
  afterEach(() => {
    if (role === undefined) delete process.env.SYNC_ROLE;
    else process.env.SYNC_ROLE = role;
  });

  function build() {
    const docs = { count: jest.fn(async () => 0), save: jest.fn(async (x) => x), create: jest.fn((x) => x) };
    const ds = { query: jest.fn(async () => []) };
    return { docs, ds, service: new LegalService(docs as never, {} as never, ds as never, {} as never) };
  }

  it('merkezde eksik türler taslak olarak eklenir', async () => {
    process.env.SYNC_ROLE = 'primary';
    const { docs, service } = build();
    await service.onModuleInit();
    expect(docs.save).toHaveBeenCalledTimes(LEGAL_TEMPLATES.length);
  });

  it('yerel sunucuda şablon eklenmez, önceden yerelde eklenen silinir', async () => {
    process.env.SYNC_ROLE = 'replica';
    const { docs, ds, service } = build();
    await service.onModuleInit();
    expect(docs.save).not.toHaveBeenCalled();
    expect(String((ds.query.mock.calls as unknown[][])[0][0])).toMatch(/DELETE FROM legal_documents[\s\S]*sync_changes/);
  });
});
