import { InputFormatPipe } from './input-format.pipe';

class Body {}
class PushDto {}
const run = (v: unknown, metatype: new () => unknown = Body) => new InputFormatPipe().transform(v, { type: 'body', metatype });

describe('giriş biçimleme', () => {
  it('iç içe alanları biçimler, öteki alanlara dokunmaz', () => {
    expect(run({ name: ' Ali  Can ', phone: '5321234567', note: 'a  b', newUser: { email: 'A@B.CO' }, attributes: { phone: '5321234567' } })).toEqual({
      name: 'Ali Can', phone: '0532 123 45 67', note: 'a  b', newUser: { email: 'a@b.co' }, attributes: { phone: '5321234567' },
    });
  });
  it('hatalı değeri reddeder; boş ve null geçer', () => {
    expect(() => run({ iban: 'TR00' })).toThrow('IBAN hatalı');
    expect(() => run({ taxNumber: '12' })).toThrow('Vergi no');
    expect(() => run({ iban: '', phone: null, taxNumber: undefined, contactShow: { phone: true } })).not.toThrow();
  });
  it('yerel sunucunun kayıtlarını değiştirmez', () => {
    expect(run({ items: [{ phone: '5321234567' }] }, PushDto)).toEqual({ items: [{ phone: '5321234567' }] });
  });
});
