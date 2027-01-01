import { formatNumber } from './format';
import type { MeasurementType } from '../types';

/** Teklif kalemleri ekranda türe (satış, işleme, hizmet), tür içinde aynı malzemeye göre toplanır. Kayıtlı sıra değişmez. */
export type LineKind = 'sale' | 'processing' | 'service';

export const LINE_KINDS: readonly LineKind[] = ['sale', 'processing', 'service'];
export const KIND_LABEL: Record<LineKind, string> = { sale: 'Satış', processing: 'İşleme', service: 'Hizmet' };

export interface LineSection {
  kind: LineKind;
  /** Bölümün kalemleri (kayıttaki sıra numaraları). */
  indexes: number[];
  groups: { key: string; indexes: number[] }[];
}

/** Bölümler sabit sırada; malzemeler ve kalemler teklifteki sıralarıyla. Boş bölüm yazılmaz. */
export function groupLines(lines: readonly { kind: LineKind; key: string }[]): LineSection[] {
  return LINE_KINDS.flatMap((kind) => {
    const groups = new Map<string, number[]>();
    lines.forEach((l, i) => {
      if (l.kind === kind) groups.set(l.key, [...(groups.get(l.key) ?? []), i]);
    });
    if (!groups.size) return [];
    const list = [...groups].map(([key, indexes]) => ({ key, indexes }));
    return [{ kind, indexes: list.flatMap((g) => g.indexes), groups: list }];
  });
}

/** Grup içinde sürüklenince bütün teklifin yeni sırası: grubun kalemleri kendi yerlerini paylaşır, diğerleri kıpırdamaz. */
export function reorderWithin(total: number, next: readonly number[]): number[] {
  const slots = [...next].sort((a, b) => a - b);
  const order = Array.from({ length: total }, (_, i) => i);
  slots.forEach((slot, n) => {
    order[slot] = next[n];
  });
  return order;
}

/** Ebatsız malzeme adı: "Pleksi 2.80x1350.00x2000.00" → "Pleksi 2.80", "Levha 150×120 mm" → "Levha". */
export function bareMaterialName(name: string): string {
  const bare = name
    .replace(/x[\d.]+x[\d.]+$/, '')
    .replace(/\s*\(?\d+(?:[.,]\d+)?\s*[×x]\s*\d+(?:[.,]\d+)?(?:\s*mm)?\)?$/, '')
    .trim();
  return bare || name;
}

interface Measured {
  lineKind: LineKind;
  quantity?: number | string | null;
  widthMm?: number | string | null;
  heightMm?: number | string | null;
  lengthMeters?: number | string | null;
}

/** Kalemin ölçüsü ("1.000 × 500 mm", "2,5 m") ve adedi ayrı ayrı; ölçü yoksa boş. */
export function lineSizeParts(it: Measured, unit: MeasurementType): { size: string; count: string } {
  const q = Number(it.quantity) || 0;
  const count = `${formatNumber(q)} adet`;
  if (it.lineKind === 'service') {
    const u = { area: 'm²', length: 'm', time: 'saat' }[unit as 'area' | 'length' | 'time'];
    return { size: '', count: u ? `${formatNumber(q)} ${u}` : count };
  }
  if (unit === 'length') {
    const m = Number(it.lengthMeters) || (it.lineKind === 'sale' ? q : 0);
    return { size: m ? `${formatNumber(m)} m` : '', count: it.lineKind === 'processing' ? count : '' };
  }
  const w = Number(it.widthMm) || 0;
  const h = Number(it.heightMm) || 0;
  return { size: w && h ? `${formatNumber(w)} × ${formatNumber(h)} mm` : '', count };
}
