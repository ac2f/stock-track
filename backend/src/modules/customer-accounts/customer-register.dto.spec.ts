import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import * as dtos from './dto/customer-account.dto';

/** Müşteri hesabı kaydı: açık rıza şart değil, yalnız aydınlatma metnini okuduğunu onaylar. */
describe('müşteri hesabı kaydı onayları', () => {
  const Dto = dtos.RegisterCustomerDto;
  const base = {
    email: 'a@b.com',
    password: 'Parola1234!',
    fullName: 'Ali Veli',
    accountType: 'individual',
    phone: '05321234567',
    province: 'İstanbul',
    district: 'Kadıköy',
    acceptKvkk: true,
  };
  const errorsOf = async (o: object) => (await validate(plainToInstance(Dto, o))).flatMap((e) => e.property);

  it('malzemeyi gösterme izni yalnız gerçek evet/hayır alır: metin ("false") açık sayılmaz', async () => {
    const errs = async (o: object) => (await validate(plainToInstance(dtos.LinkMaterialsDto, o, { enableImplicitConversion: true }))).length;
    expect(await errs({ show: 'false' })).toBe(1);
    expect(await errs({})).toBe(1);
    expect(await errs({ show: false })).toBe(0);
    expect(await errs({ show: true })).toBe(0);
  });

  it('açık rıza (acceptConsent) gönderilmeden kayıt geçer', async () => {
    const errs = await errorsOf(base);
    expect(errs).not.toContain('acceptConsent');
    expect(errs).not.toContain('acceptKvkk');
  });

  it('aydınlatma onayı olmadan geçmez', async () => {
    expect(await errorsOf({ ...base, acceptKvkk: false })).toContain('acceptKvkk');
  });

  it('eski istemcinin gönderdiği acceptConsent=false kaydı engellemez', async () => {
    expect(await errorsOf({ ...base, acceptConsent: false })).not.toContain('acceptConsent');
  });
});
