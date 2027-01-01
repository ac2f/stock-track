import { normalizePhone } from './phone.util';
import { formatText, isCleanPhone, isValidIban, TextKind, textProblem } from './text-format.util';

// frontend/src/lib/textFormat.test.ts aynı tabloyu dener.
const CASES: [TextKind, string, string][] = [
  ['phone', '05321234567', '0532 123 45 67'],
  ['phone', '+90 (532) 123-45-67', '0532 123 45 67'],
  ['phone', '0090 532 1234567', '0532 123 45 67'],
  ['phone', '905321234567', '0532 123 45 67'],
  ['phone', '5321234567', '0532 123 45 67'],
  ['phone', '0212.555.44.33', '0212 555 44 33'],
  ['phone', '+4930123456', '+49 30123456'],
  ['phone', '0049 30 123456', '+49 30 123456'],
  ['phone', '+994 50 123 45 67', '+994 50 123 45 67'],
  ['phone', '0532 123 45 67 / 0533 111 22 33', '0532 123 45 67 / 0533 111 22 33'],
  ['phone', '0212 555 44 33 dahili 12', '0212 555 44 33 dahili 12'],
  ['phone', '444 1 234', '444 1 234'],
  ['phone', 'abcdef', 'abcdef'],
  ['phone', '+90 532 12', '+90 532 12'],
  ['email', ' Ali@Ornek.COM ', 'ali@ornek.com'],
  ['iban', 'tr330006100519786457841326', 'TR33 0006 1005 1978 6457 8413 26'],
  ['tax', '123 456 78 90', '1234567890'],
  ['tax', 'xyz', 'xyz'],
  ['plate', '34abc123', '34 ABC 123'],
  ['plate', '06 ti 1234', '06 TI 1234'],
  ['plate', 'Forklift  2', 'Forklift 2'],
  ['website', 'www.ornek.com', 'https://www.ornek.com'],
  ['website', 'http://ornek.com', 'http://ornek.com'],
  ['name', '  Ali   Öztürk ', 'Ali Öztürk'],
  ['lines', ' Cadde  1 \r\n  Kat 2 ', 'Cadde 1\nKat 2'],
];

describe('metin biçimleri', () => {
  it.each(CASES)('%s: "%s" → "%s", ikinci kez değişmez', (kind, raw, want) => {
    expect(formatText(kind, raw)).toBe(want);
    expect(formatText(kind, want)).toBe(want);
  });

  it('telefonun eşleşme anahtarı biçimlemeyle değişmez', () => {
    for (const [kind, raw] of CASES) if (kind === 'phone') expect(normalizePhone(formatText('phone', raw))).toBe(normalizePhone(raw));
  });

  it('hatalı IBAN, vergi no ve rakamsız telefon söylenir', () => {
    expect(isValidIban('TR33 0006 1005 1978 6457 8413 26')).toBe(true);
    expect(isValidIban('DE89 3704 0044 0532 0130 00')).toBe(true);
    expect(textProblem('iban', 'TR33 0006 1005 1978 6457 8413 27')).toContain('IBAN hatalı');
    expect(textProblem('tax', '123')).toContain('10');
    expect(textProblem('phone', 'abcdef')).toContain('rakam');
    expect(textProblem('iban', '')).toBeNull();
    expect(isCleanPhone('0532 123 45 67')).toBe(true);
    expect(isCleanPhone('0532 123 45 67 / 0533 111 22 33')).toBe(false);
  });
});
