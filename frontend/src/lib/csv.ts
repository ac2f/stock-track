/**
 * Excel'de açılan CSV (noktalı virgül ayraçlı, UTF-8 BOM'lu). Sayının ondalığı virgülle yazılır: Türkçe Excel "12.5"i
 * tarih sanır. Formül başlatan metnin (= + - @) başına ' konur.
 */
export function toCsv(rows: (string | number)[][]): string {
  const cell = (v: string | number) => {
    const s = typeof v === 'number' ? String(v).replace('.', ',') : /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return `"${s.replace(/"/g, '""')}"`;
  };
  return '\uFEFF' + rows.map((r) => r.map(cell).join(';')).join('\r\n');
}
