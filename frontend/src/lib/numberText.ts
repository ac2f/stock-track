/**
 * Türkçe sayı yazımı. "1.250" bin iki yüz elli, "12,5" on iki buçuktur; "12.5" de on iki buçuk sayılır (noktadan sonra
 * tam üç basamak yoksa nokta ondalıktır). Tarayıcının kendi sayı kutusu dile göre değişir: "1.250"yi 1,25 okuyor,
 * İngilizce Chrome virgülü yutup "12,5"i 125 yapıyordu.
 */
export function normalizeNumber(raw: string): string | null {
  let t = raw.replace(/[\s\u00a0]/g, '');
  const neg = t.startsWith('-');
  if (neg) t = t.slice(1);
  if (!t) return '';
  if (!/^[\d.,]+$/.test(t)) return null;
  const comma = t.lastIndexOf(',');
  const dot = t.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) {
    // İkisi de varsa sondaki ondalık, öteki binlik ayırıcıdır ("1.250,50" ve "1,250.50").
    const [dec, group] = comma > dot ? [',', '.'] : ['.', ','];
    if (t.indexOf(dec) !== t.lastIndexOf(dec)) return null;
    t = t.split(group).join('').replace(dec, '.');
  } else if (/^[1-9]\d{0,2}([.,])\d{3}(\1\d{3})*\1\d{0,3}$/.test(t)) {
    // Aynı ayırıcı birden çok: binliktir. Son öbek üç basamak değilse ("1.250.000" yazılırken "1.250.0") ondalık sayılır.
    const parts = t.split(/[.,]/);
    const last = parts.pop()!;
    t = parts.join('') + (last.length === 3 ? last : `.${last}`);
  } else if (comma >= 0) {
    if (t.indexOf(',') !== comma) return null;
    t = t.replace(',', '.');
  } else if (/^[1-9]\d{0,2}\.\d{3}$/.test(t)) {
    t = t.replace('.', '');
  } else if (t.indexOf('.') !== dot) return null;
  if (t === '.') return '';
  if (t.startsWith('.')) t = `0${t}`;
  if (t.endsWith('.')) t = t.slice(0, -1);
  return neg ? `-${t}` : t;
}

/** Yazılan sayı; boş ya da geçersizse null. */
export function parseNumber(raw: string): number | null {
  const n = normalizeNumber(raw);
  return n ? Number(n) : null;
}

/** Sayının kutuda görünen hali: ondalık virgülle, binlik ayırıcısız (12.5 → "12,5"). */
export function numberText(value: string | number | readonly string[] | null | undefined): string {
  if (value === null || value === undefined || value === '') return '';
  const s = String(value);
  if (!/^-?\d+(\.\d+)?$/.test(s)) return /^-?[\d.]+e-?\d+$/i.test(s) ? Number(s).toFixed(10).replace(/\.?0+$/, '').replace('.', ',') : '';
  return s.replace('.', ',');
}

/** Kutunun sınırları (tarayıcının `min`, `max`, `step` denetiminin karşılığı); uygunsa boş metin. */
export function numberProblem(value: string, limits: { min?: string | number; max?: string | number; step?: string | number }): string {
  if (value === '') return '';
  const n = Number(value);
  const min = limits.min === undefined || limits.min === '' ? null : Number(limits.min);
  const max = limits.max === undefined || limits.max === '' ? null : Number(limits.max);
  if (min !== null && n < min) return `En az ${numberText(min)} olmalı.`;
  if (max !== null && n > max) return `En çok ${numberText(max)} olmalı.`;
  if (limits.step === 'any') return '';
  const step = Number(limits.step ?? 1) || 1;
  const k = (n - (min ?? 0)) / step;
  if (Math.abs(k - Math.round(k)) > 1e-6) return step === 1 ? 'Tam sayı yazın.' : `${numberText(step)} aralıklarla yazın.`;
  return '';
}

/** Türkçe binlik ayırıcıyla yazılmış hali ("1250,5" → "1.250,5"); nokta ondalık olarak yazılıyorsa dokunulmaz. */
export function groupText(text: string): string {
  if (text.includes('.') && !GROUPED.test(text)) return text;
  const m = /^(-?)([1-9]\d*)(,\d*)?$/.exec(text.replace(/\./g, ''));
  return m ? m[1] + m[2].replace(/\B(?=(\d{3})+$)/g, '.') + (m[3] ?? '') : text;
}
const GROUPED = /^-?[1-9]\d{0,2}(\.\d{3})+(,\d*)?$/;

/**
 * Binlik ayırıcılı kutuda yapılan düzenleme. Kutuda "1.250" dururken sona 0 yazılınca metin "1.2500" olur: noktalar
 * bizim koyduğumuz ayırıcılardır, 1,25 değil 12.500 kastedilmiştir. Yalnız yeni yazılan parçanın noktası yorumlanır.
 */
export function editGrouped(before: string, after: string): string {
  if (!GROUPED.test(before)) return groupText(after);
  let a = 0;
  while (a < before.length && a < after.length && before[a] === after[a]) a++;
  let z = 0;
  while (z < before.length - a && z < after.length - a && before[before.length - 1 - z] === after[after.length - 1 - z]) z++;
  const head = after.slice(0, a).replace(/\./g, '');
  const tail = after.slice(after.length - z).replace(/\./g, '');
  let typed = after.slice(a, after.length - z);
  // Sona yazılan nokta binlik de olabilir (1.250.000) ondalık da (1250.50): ardından gelen basamaklar belirler.
  if (typed === '.') {
    if (!tail && !head.includes(',')) return after;
    typed = '';
  }
  if (!head && !tail) return groupText(typed);
  return groupText(typed.length > 1 && /[.,]/.test(typed) ? (normalizeNumber(head + typed + tail) ?? after).replace('.', ',') : head + typed + tail);
}
