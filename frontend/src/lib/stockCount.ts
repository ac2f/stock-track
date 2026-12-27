import type { CountLine } from '../api/stock.api';
import { normalizeNumber } from './numberText';

/**
 * Sayım girişi metnini sayıya çevirir: "12", "12,5", "12.5" → sayı; boş → null (giriş yok);
 * geçersiz ya da negatif → undefined (kaydedilmez, alan kırmızı gösterilir).
 */
export function parseCountInput(raw: string): number | null | undefined {
  const s = normalizeNumber(raw);
  if (raw.trim() === '') return null;
  if (s === null || !/^\d+(\.\d{1,2})?$/.test(s)) return undefined;
  const n = Number(s);
  return n > 1_000_000_000 ? undefined : n;
}

/** Giriş kaydedilebilir mi? Tabaka satırı tek tabakadır: 0 ya da 1 (eskiden çok adetle kalmışsa o adede kadar). */
export function countInputValid(line: Pick<CountLine, 'sheet' | 'expectedQty'>, raw: string): boolean {
  const v = parseCountInput(raw);
  if (v === undefined) return false;
  return v === null || !line.sheet || (Number.isInteger(v) && v <= Math.max(1, line.expectedQty));
}

export type CountFilter = 'all' | 'todo' | 'diff';

/** Satır filtresi: tümü / henüz sayılmamış / farklı çıkan. */
export function filterLines(lines: CountLine[], filter: CountFilter, search: string): CountLine[] {
  const q = search.trim().toLowerCase();
  return lines.filter((l) => {
    if (filter === 'todo' && l.countedQty != null) return false;
    if (filter === 'diff' && !(l.countedQty != null && l.countedQty !== l.expectedQty)) return false;
    if (q && !`${l.plateName ?? ''} ${l.sku ?? ''}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

export interface CountTotals {
  total: number;
  counted: number;
  diffLines: number;
  /** Sayılan satırlardaki toplam eksik (−) ve fazla (+) miktar. */
  shortage: number;
  surplus: number;
}

export function countTotals(lines: CountLine[]): CountTotals {
  let counted = 0;
  let diffLines = 0;
  let shortage = 0;
  let surplus = 0;
  for (const l of lines) {
    if (l.countedQty == null) continue;
    counted++;
    const d = l.countedQty - l.expectedQty;
    if (d !== 0) diffLines++;
    if (d < 0) shortage += d;
    else surplus += d;
  }
  return { total: lines.length, counted, diffLines, shortage: Math.round(shortage * 100) / 100, surplus: Math.round(surplus * 100) / 100 };
}

/** Dosya uzantısı/boyutu: içe aktarmada yüklemeden önce kullanıcıya erken hata. */
export function checkImportFile(file: { name: string; size: number }): string | null {
  const n = file.name.toLowerCase();
  if (!n.endsWith('.xlsx') && !n.endsWith('.csv')) {
    return 'Yalnız .xlsx ve .csv dosyaları yüklenebilir (makrolu .xlsm ve eski .xls desteklenmez).';
  }
  if (file.size > 5 * 1024 * 1024) return 'Dosya en çok 5 MB olabilir.';
  if (file.size === 0) return 'Dosya boş.';
  return null;
}
