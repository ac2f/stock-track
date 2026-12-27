/**
 * CSV hücresi (noktalı virgül ayraçlı, Excel uyumlu). İki koruma:
 *  - ayraç/tırnak/satır sonu içeren hücre çift tırnağa alınır;
 *  - formül başlatan hücreler (= + - @ sekme, satır başı) başına `'` konur (CSV/formül enjeksiyonu).
 * Sayının ondalığı virgülle yazılır: Türkçe Excel "12.5"i 12 Mayıs tarihi sanıyor, toplama girmiyordu.
 */
export function csvCell(v: string | number | null | undefined): string {
  if (v == null) return '';
  let s = typeof v === 'number' ? String(v).replace('.', ',') : v;
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Satırları UTF-8 BOM'lu (Excel Türkçe karakteri doğru açsın), CRLF ayraçlı CSV'ye çevirir. */
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  return '\uFEFF' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n');
}
