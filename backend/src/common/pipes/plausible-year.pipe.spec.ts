import { PlausibleYearPipe } from './plausible-year.pipe';

describe('PlausibleYearPipe', () => {
  const pipe = new PlausibleYearPipe();
  const body = (v: unknown) => () => pipe.transform(v, { type: 'body' });

  it.each([
    { saleDate: '0026-12-28' },
    { startsAt: '0202-01-01T10:00:00.000Z' },
    { validUntil: '9999-12-31' },
    { items: [{ itemDate: '0026-01-01' }] },
  ])('%j reddedilir', (v) => expect(body(v)).toThrow('Tarihin yılı hatalı'));

  it('olağan tarihler, boş değerler ve tarih olmayan alanlar geçer', () => {
    const v = { saleDate: '2026-12-28', paidOn: null, dueDate: '', note: '0026-12-28', receivedDate: '1998-05-01', n: 3 };
    expect(pipe.transform(v, { type: 'body' })).toBe(v);
  });

  it('takvimde olmayan gün ve olmuş işe ileri tarih reddedilir; yarın sınırı saat farkına pay bırakır', () => {
    expect(body({ startsAt: '2027-02-31T10:00:00Z' })).toThrow('böyle bir gün yok');
    expect(body({ startsAt: '2028-02-29T10:00:00Z' })).not.toThrow();
    const gun = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    expect(body({ quoteDate: gun(2) })).toThrow('İleri tarih girilemez');
    expect(body({ items: [{ itemDate: gun(30) }] })).toThrow('İleri tarih girilemez');
    expect(body({ quoteDate: gun(0), validUntil: gun(30), promisedDate: gun(5) })).not.toThrow();
  });

  it('sorgu süzgeçlerine dokunmaz', () => {
    expect(() => pipe.transform({ from: '0001-01-01' }, { type: 'query' })).not.toThrow();
  });
});
