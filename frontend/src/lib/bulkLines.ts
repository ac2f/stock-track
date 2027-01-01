import type { MeasurementType, QuoteItemInput } from '../types';

/** Toplu uygulanacak değerler; boş bırakılan alan kalemlerde olduğu gibi kalır. */
export interface BulkValues {
  widthMm: string;
  heightMm: string;
  quantity: string;
  consume: '' | 'whole' | 'cut';
  unit: '' | MeasurementType;
  priceMode: 'set' | 'percent' | 'add';
  price: string;
  note: string;
  date: string;
}

export const EMPTY_BULK: BulkValues = { widthMm: '', heightMm: '', quantity: '', consume: '', unit: '', priceMode: 'set', price: '', note: '', date: '' };

export type BulkField = 'size' | 'quantity' | 'consume' | 'unit';

type Line = QuoteItemInput & { adhoc?: boolean };

/** Kalemin malzemesi: stoktaki (ya da onayda girecek) malzemenin birimi. */
export interface BulkContext {
  materialUnit?: string;
  totalOnly?: boolean;
  /** Birim fiyat yuvarlama (teklifin biriminde). */
  round: (n: number) => number;
}

const filled = (v: string) => v.trim() !== '' && Number.isFinite(Number(v));
const unitOf = (it: Line, c: BulkContext): string => it.billingUnit ?? c.materialUnit ?? (it.adhoc ? 'area' : 'piece');

/** Alan bu kalemde var mı? Formdaki alanlarla aynı kural: olmayan alana değer yazılmaz. */
export function bulkFits(field: BulkField, it: Line, c: BulkContext): boolean {
  const unit = unitOf(it, c);
  const sheet = !it.adhoc && c.materialUnit === 'area';
  switch (field) {
    case 'unit':
      return it.lineKind !== 'service';
    case 'size':
      if (it.lineKind === 'service') return false;
      if (it.lineKind === 'processing') return unit === 'area' || unit === 'time';
      return sheet || unit === 'area';
    case 'quantity':
      // Metreyle satışta ve ölçülü hizmette miktar adet değildir; stoktaki tabakanın m² satışında adet yoktur.
      if (it.lineKind === 'service') return unit === 'piece';
      if (it.lineKind === 'sale') return unit !== 'length' && !(unit === 'area' && !it.adhoc);
      return true;
    case 'consume':
      return it.lineKind !== 'service' && sheet;
  }
}

/** Yeni birim fiyat: sabit, yüzde ya da tutar eklenmiş; eksiye düşmez. */
export function bulkPrice(old: number, v: Pick<BulkValues, 'price' | 'priceMode'>, round: (n: number) => number): number {
  const n = Number(v.price);
  if (!filled(v.price)) return old;
  const next = v.priceMode === 'set' ? n : v.priceMode === 'percent' ? old * (1 + n / 100) : old + n;
  return Math.max(0, round(next));
}

export function applyBulk<T extends Line>(it: T, v: BulkValues, c: BulkContext): T {
  const out: T = { ...it };
  if (v.unit && bulkFits('unit', it, c) && !(it.lineKind === 'sale' && v.unit === 'time')) {
    out.billingUnit = v.unit;
    if (v.unit === 'area' && it.lineKind === 'sale' && !it.adhoc && c.materialUnit === 'area') out.quantity = 1;
  }
  if (bulkFits('size', out, c)) {
    if (Number(v.widthMm) > 0) out.widthMm = Number(v.widthMm);
    if (Number(v.heightMm) > 0) out.heightMm = Number(v.heightMm);
  }
  if (Number(v.quantity) > 0 && bulkFits('quantity', out, c)) out.quantity = Number(v.quantity);
  if (v.consume && bulkFits('consume', out, c)) out.consumeWhole = v.consume === 'whole';
  if (!c.totalOnly) out.unitPrice = bulkPrice(Number(it.unitPrice) || 0, v, c.round);
  if (v.note.trim()) out.description = v.note.trim();
  if (v.date) out.itemDate = v.date;
  return out;
}

/** Değeri yazılmış ama seçili kalemlerin bir kısmında bulunmayan alanlar: uygulamadan önce söylenir. */
export function bulkSkipped(lines: { it: Line; c: BulkContext }[], v: BulkValues): { field: BulkField; count: number }[] {
  const wanted: BulkField[] = [];
  if (Number(v.widthMm) > 0 || Number(v.heightMm) > 0) wanted.push('size');
  if (Number(v.quantity) > 0) wanted.push('quantity');
  if (v.consume) wanted.push('consume');
  return wanted
    .map((field) => ({
      field,
      count: lines.filter(({ it, c }) => !bulkFits(field, applyBulk(it, { ...EMPTY_BULK, unit: v.unit }, c), c)).length,
    }))
    .filter((x) => x.count > 0);
}

export function bulkEmpty(v: BulkValues, totalOnly = false): boolean {
  return !(
    Number(v.widthMm) > 0 ||
    Number(v.heightMm) > 0 ||
    Number(v.quantity) > 0 ||
    v.consume ||
    v.unit ||
    (!totalOnly && filled(v.price)) ||
    v.note.trim() ||
    v.date
  );
}

/** Seçili kalemlerin ortak değeri; farklıysa 'mixed', hiçbirinde yoksa null. */
export function commonOf(values: (number | null | undefined)[]): number | 'mixed' | null {
  const all = values.filter((v): v is number => v != null);
  if (!all.length) return null;
  return all.every((v) => v === all[0]) ? all[0] : 'mixed';
}
