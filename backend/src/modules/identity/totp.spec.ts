import { base32Decode, base32Encode, generateRecoveryCodes, generateSecret, hotp, looksLikeRecoveryCode, normalizeRecoveryCode, otpauthUri, totpStep, verifyTotp } from './totp';

describe('base32 (RFC 4648 sınama vektörleri)', () => {
  const vectors: [string, string][] = [
    ['', ''],
    ['f', 'MY'],
    ['fo', 'MZXQ'],
    ['foo', 'MZXW6'],
    ['foob', 'MZXW6YQ'],
    ['fooba', 'MZXW6YTB'],
    ['foobar', 'MZXW6YTBOI'],
  ];
  it.each(vectors)('"%s" ↔ %s', (plain, enc) => {
    expect(base32Encode(Buffer.from(plain))).toBe(enc);
    expect(base32Decode(enc).toString()).toBe(plain);
  });
  it('küçük harf, boşluk ve dolgu kabul edilir; geçersiz karakter reddedilir', () => {
    expect(base32Decode('mzxw 6ytb oi======').toString()).toBe('foobar');
    expect(() => base32Decode('MZXW1')).toThrow();
  });
});

describe('HOTP (RFC 4226 Ek D)', () => {
  const secret = Buffer.from('12345678901234567890');
  const expected = ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489'];
  it.each(expected.map((c, i) => [i, c]))('sayaç %i → %s', (i, code) => {
    expect(hotp(secret, i as number)).toBe(code);
  });
});

describe('TOTP (RFC 6238 Ek B)', () => {
  const sha1 = Buffer.from('12345678901234567890');
  const sha256 = Buffer.from('12345678901234567890123456789012');
  const sha512 = Buffer.from('1234567890123456789012345678901234567890123456789012345678901234');
  const rows: [number, string, string, string][] = [
    [59, '94287082', '46119246', '90693936'],
    [1111111109, '07081804', '68084774', '25091201'],
    [1111111111, '14050471', '67062674', '99943326'],
    [1234567890, '89005924', '91819424', '93441116'],
    [2000000000, '69279037', '90698825', '38618901'],
    [20000000000, '65353130', '77737706', '47863826'],
  ];
  it.each(rows)('T=%i (8 hane; SHA1/256/512)', (t, c1, c256, c512) => {
    const counter = Math.floor(t / 30);
    expect(hotp(sha1, counter, 8, 'sha1')).toBe(c1);
    expect(hotp(sha256, counter, 8, 'sha256')).toBe(c256);
    expect(hotp(sha512, counter, 8, 'sha512')).toBe(c512);
  });

  it('6 haneli kod: T=59 → 287082 (RFC 4226 sayaç 1 ile aynı)', () => {
    expect(verifyTotp(sha1, '287082', 59_000)).toBe(1);
  });

  it('zaman kayması ±1 adım kabul, ±2 adım ret', () => {
    const t = 1_700_000_000_000;
    const step = totpStep(t);
    const code = (s: number) => hotp(sha1, s);
    expect(verifyTotp(sha1, code(step), t)).toBe(step);
    expect(verifyTotp(sha1, code(step - 1), t)).toBe(step - 1);
    expect(verifyTotp(sha1, code(step + 1), t)).toBe(step + 1);
    expect(verifyTotp(sha1, code(step - 2), t)).toBeNull();
    expect(verifyTotp(sha1, code(step + 2), t)).toBeNull();
  });

  it('biçimi bozuk kod reddedilir', () => {
    for (const bad of ['', '12345', '1234567', 'abcdef', '12 345', '１２３４５６']) expect(verifyTotp(sha1, bad, 59_000)).toBeNull();
  });
});

describe('gizli anahtar, otpauth adresi, kurtarma kodları', () => {
  it('anahtar 160 bit (32 base32 karakter) ve her seferinde farklı', () => {
    const a = generateSecret();
    expect(a).toMatch(/^[A-Z2-7]{32}$/);
    expect(generateSecret()).not.toBe(a);
    expect(base32Decode(a)).toHaveLength(20);
  });

  it('otpauth:// adresi biçimi', () => {
    const uri = otpauthUri('JBSWY3DPEHPK3PXP', 'ali@firma.com', 'StockTrack');
    expect(uri).toBe('otpauth://totp/StockTrack:ali%40firma.com?secret=JBSWY3DPEHPK3PXP&issuer=StockTrack&algorithm=SHA1&digits=6&period=30');
  });

  it('10 benzersiz kurtarma kodu, xxxxx-xxxxx biçiminde; normalleştirme ve tanıma', () => {
    const codes = generateRecoveryCodes(10);
    expect(new Set(codes).size).toBe(10);
    for (const c of codes) {
      expect(c).toMatch(/^[a-z2-9]{5}-[a-z2-9]{5}$/);
      expect(looksLikeRecoveryCode(c)).toBe(true);
      expect(looksLikeRecoveryCode(c.toUpperCase().replace('-', ' '))).toBe(true);
      expect(normalizeRecoveryCode(` ${c.toUpperCase()} `)).toBe(c.replace('-', ''));
    }
    expect(looksLikeRecoveryCode('123456')).toBe(false);
  });
});
