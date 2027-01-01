import { describe, expect, it } from 'vitest';
import { telHref, waLink, waPhone } from './phone';
import { formatPhone } from './textFormat';

describe('telefon bağlantıları', () => {
  it.each([
    ['0532 111 22 33', '905321112233'],
    ['5321112233', '905321112233'],
    ['+90 532 111 22 33', '905321112233'],
    ['905321112233', '905321112233'],
    ['0212 555 44 33', '902125554433'],
    ['+49 30 123456', '4930123456'],
    ['0049 30 123456', '4930123456'],
    ['+65 6123 4567', '6561234567'],
    ['0532 111 22 33 (Ali)', '905321112233'],
    ['0532 111 22 33 / 0533 444 55 66', '905321112233'],
    ['0212 555 44 33 dahili 12', '902125554433'],
  ])('wa.me: %s', (raw, want) => {
    expect(waPhone(raw)).toBe(want);
    // Biçimlemeden önce ve sonra aynı kişiye gider.
    expect(waPhone(formatPhone(raw))).toBe(want);
  });
  it('kullanılamayan numarada numarasız açılır', () => {
    for (const v of [null, undefined, '', 'yok', '123', '444 1 234']) expect(waPhone(v)).toBe('');
    expect(waLink(null, 'a b')).toBe('https://wa.me/?text=a%20b');
    expect(waLink('0532 111 22 33')).toBe('https://wa.me/905321112233');
  });
  it('arama bağlantısı', () => {
    expect(telHref('0532 111 22 33')).toBe('tel:05321112233');
    expect(telHref('+49 30 123456')).toBe('tel:+4930123456');
    expect(telHref('0212 555 44 33 dahili 12')).toBe('tel:02125554433');
    expect(telHref('444 1 234')).toBe('tel:4441234');
  });
});
