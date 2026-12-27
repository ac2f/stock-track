import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ConflictException, HttpException, NotFoundException } from '@nestjs/common';
import { ShopContext } from '../../common/shop/shop-context';
import { ShowcaseQuoteRequestDto } from './dto/showcase.dto';
import { ShowcaseRequestService, showcasePick } from './showcase-request.service';

const SHOP = '11111111-1111-4111-8111-111111111111';
const TYPE = '22222222-2222-4222-8222-222222222222';
const harf = {
  id: TYPE, name: 'Kutu harf', group: 'Harf', unit: 'piece', measureLabel: 'Harf yüksekliği (cm)',
  tiers: [
    { name: '0-15', minMeasure: null, maxMeasure: 15, unit: 'piece', price: 20, currency: 'TRY' },
    { name: '15-30', minMeasure: 15, maxMeasure: 30, unit: 'piece', price: 25, currency: 'TRY' },
  ],
};
const body = { serviceTypeId: TYPE, measure: 20, quantity: 12, name: ' Ayşe ', phone: '0532 111 22 33', note: 'Montaj olsun', accepted: true };
const dto = (over: object = {}) => plainToInstance(ShowcaseQuoteRequestDto, { ...body, ...over }, { enableImplicitConversion: true });

describe('vitrinden teklif isteği', () => {
  function build(o: { accepts?: boolean; samePhone?: number; stored?: string; phoneDay?: number; shopDay?: number } = {}) {
    const saved: Record<string, unknown>[] = [];
    const manager = {
      query: jest.fn(async (sql: string) =>
        /contact_phone/.test(sql)
          ? [
              ...Array.from({ length: o.samePhone ?? 0 }, () => ({ phone: o.stored ?? '+90 532 111 22 33', here: true, open: true, day: false })),
              ...Array.from({ length: o.phoneDay ?? 0 }, () => ({ phone: '05321112233', here: false, open: false, day: true })),
              ...Array.from({ length: o.shopDay ?? 0 }, () => ({ phone: '0533 999 88 77', here: true, open: false, day: true })),
            ]
          : []),
      create: (_e: unknown, d: Record<string, unknown>) => d,
      save: jest.fn(async (d: Record<string, unknown>) => (saved.push({ ...d, ctx: ShopContext.requireShopId() }), { ...d, id: 'r1' })),
    };
    const pub = { requestTarget: jest.fn(async () => ({ shopId: SHOP, accepts: o.accepts ?? true })), priceList: jest.fn(async () => [harf]) };
    const ds = { transaction: (fn: (m: unknown) => unknown) => fn(manager) };
    const emit = jest.fn();
    return { svc: new ShowcaseRequestService(ds as never, pub as never, { emit } as never), saved, manager, emit };
  }

  it('istek işletmeye talep olarak düşer; tutarı sunucu hesaplar', async () => {
    const { svc, saved } = build();
    await expect(svc.create('reklam', dto())).resolves.toEqual({ ok: true });
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      ctx: SHOP, source: 'showcase', accountId: null, title: 'Kutu harf', quantity: 12, contactName: 'Ayşe', contactPhone: '0532 111 22 33',
      contactEmail: '', status: 'new',
      showcasePick: { typeId: TYPE, measure: 20, quantity: 12, unit: 'piece', estimate: 300, currency: 'TRY' },
    });
    expect(saved[0].description).toBe('Harf yüksekliği (cm): 20\nMiktar: 12 adet\nNot: Montaj olsun');
  });

  it('istek kaydedilince işletmeye haber gider; kişinin adı ve numarası yazılmaz', async () => {
    const { svc, emit, saved } = build();
    await svc.create('reklam', dto());
    expect(emit).toHaveBeenCalledTimes(1);
    const [name, e] = emit.mock.calls[0];
    expect(name).toBe('customer-portal.activity');
    expect(e).toMatchObject({ shopId: SHOP, subject: 'Vitrinden teklif isteği', relatedId: 'r1' });
    expect(e.body).toMatch(/^Kutu harf, 12 adet \(tahmini .*300.*\)\. Gelen talepler ekranından açın\.$/);
    expect(JSON.stringify(e)).not.toMatch(/Ayşe|0532|Montaj/);
    expect(saved).toHaveLength(1);
  });

  it('reddedilen istekte haber gitmez', async () => {
    const { svc, emit } = build({ samePhone: 3 });
    await svc.create('r', dto()).catch(() => undefined);
    expect(emit).not.toHaveBeenCalled();
  });

  it('düğmeyi açmamış işletmeye istek gönderilemez', async () => {
    const { svc, saved } = build({ accepts: false });
    await expect(svc.create('reklam', dto())).rejects.toBeInstanceOf(NotFoundException);
    expect(saved).toEqual([]);
  });

  it('vitrinde olmayan hizmet seçilemez', async () => {
    const { svc, saved } = build();
    await expect(svc.create('reklam', dto({ serviceTypeId: SHOP }))).rejects.toThrow('Hizmet');
    expect(saved).toEqual([]);
  });

  it('aynı numara ve aynı işletme için istek sayısı sınırlıdır', async () => {
    await expect(build({ samePhone: 3 }).svc.create('r', dto())).rejects.toBeInstanceOf(ConflictException);
    for (const o of [{ phoneDay: 10 }, { shopDay: 100 }]) {
      const err = await build(o).svc.create('r', dto()).catch((e: HttpException) => e);
      expect((err as HttpException).getStatus()).toBe(429);
    }
  });

  it('yanına dahili ya da ikinci numara yazılan telefon da aynı numara sayılır', async () => {
    for (const phone of ['0532 111 22 33 / 0533 444 55 66', '0532 111 22 33 (12)', '+90 532 111 22 33'])
      await expect(build({ samePhone: 3, stored: phone }).svc.create('r', dto({ phone }))).rejects.toBeInstanceOf(ConflictException);
    await expect(build({ samePhone: 3, stored: '0533 444 55 66' }).svc.create('r', dto())).resolves.toEqual({ ok: true });
  });

  it('fiyatı olmayan ölçüde istek yine gider, tutar boş kalır; m² küsuratlı olabilir', () => {
    expect(showcasePick(harf, 90, 2)).toMatchObject({ estimate: null, unit: 'piece' });
    expect(showcasePick(harf, undefined, 2)).toMatchObject({ measure: null, estimate: null });
    const folyo = { ...harf, unit: 'area', measureLabel: null, tiers: [{ ...harf.tiers[0], unit: 'area', price: 100.1 }] };
    expect(showcasePick(folyo, 5, 2.5)).toMatchObject({ measure: null, unit: 'area', estimate: 250.25 });
  });

  it('form denetimi: onay, ad, alan kodlu telefon ve miktar zorunlu', () => {
    const bad = (over: object) => validateSync(dto(over)).map((e) => e.property);
    expect(bad({})).toEqual([]);
    expect(bad({ accepted: 'false' })).toEqual(['accepted']);
    expect(bad({ accepted: undefined })).toEqual(['accepted']);
    expect(bad({ name: ' ' })).toEqual(['name']);
    expect(bad({ phone: '111 22 33' })).toEqual(['phone']);
    expect(bad({ phone: 'abc' })).toEqual(['phone']);
    expect(bad({ quantity: 0 })).toEqual(['quantity']);
    expect(bad({ quantity: 1e9 })).toEqual(['quantity']);
    expect(bad({ note: 'x'.repeat(1001) })).toEqual(['note']);
  });
});
