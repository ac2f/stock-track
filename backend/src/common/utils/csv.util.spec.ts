import { csvCell, toCsv } from './csv.util';

describe('csv.util', () => {
  it('ayraç, tırnak ve satır sonu içeren hücreyi tırnağa alır', () => {
    expect(csvCell('a;b')).toBe('"a;b"');
    expect(csvCell('o "x"')).toBe('"o ""x"""');
    expect(csvCell('a\nb')).toBe('"a\nb"');
  });

  it('formül başlatan metni (= + - @) etkisizleştirir', () => {
    expect(csvCell('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`);
    expect(csvCell('+90 532')).toBe("'+90 532");
    expect(csvCell('-1+1')).toBe("'-1+1");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
  });

  it('sayıyı Türkçe ondalıkla yazar, boşu boş bırakır', () => {
    expect(csvCell(-5)).toBe('-5');
    expect(csvCell(-12.5)).toBe('-12,5');
    expect(csvCell(null)).toBe('');
  });

  it('BOM ve CRLF ile birleştirir', () => {
    expect(toCsv([['a', 1], ['b', 2]])).toBe('\uFEFFa;1\r\nb;2');
  });
});
