import type { ManualInputType, PriceStrategy, StrategyDefinition, StrategyInputBody } from '../api/priceStrategies.api';

/** Düzenleyicinin durumu: sayılar yazıldığı gibi metin durur; `id` yalnız satır anahtarıdır. */
export interface ConstantDraft { id: number; name: string; value: string; unit: string; note: string }
export interface InputDraft { id: number; name: string; type: ManualInputType; unit: string; options: string; default: string; required: boolean }
export interface StepDraft { id: number; name: string; formula: string }
export interface StrategyDraft {
  name: string;
  description: string;
  days: string;
  constants: ConstantDraft[];
  inputs: InputDraft[];
  steps: StepDraft[];
}

let seq = 0;
export const newConstant = (): ConstantDraft => ({ id: ++seq, name: '', value: '', unit: '', note: '' });
export const newInput = (): InputDraft => ({ id: ++seq, name: '', type: 'number', unit: '', options: '', default: '', required: true });
export const newStep = (name = ''): StepDraft => ({ id: ++seq, name, formula: '' });

export function emptyStrategy(): StrategyDraft {
  return { name: '', description: '', days: '90', constants: [newConstant()], inputs: [], steps: [newStep('Fiyat')] };
}

export function strategyToDraft(s: PriceStrategy): StrategyDraft {
  const d = s.definition;
  return {
    name: s.name,
    description: s.description ?? '',
    days: String(d.days),
    constants: d.constants.map((c) => ({ id: ++seq, name: c.name, value: c.value == null ? '' : String(c.value), unit: c.unit ?? '', note: c.note ?? '' })),
    inputs: d.inputs.map((i) => ({
      id: ++seq,
      name: i.name,
      type: i.type,
      unit: i.unit ?? '',
      options: (i.options ?? []).join('\n'),
      default: i.default == null ? '' : typeof i.default === 'boolean' ? (i.default ? '1' : '0') : String(i.default),
      required: i.required,
    })),
    steps: d.steps.map((x) => ({ id: ++seq, name: x.name, formula: x.formula })),
  };
}

const numberOrNull = (t: string) => (t.trim() === '' || !Number.isFinite(Number(t)) ? null : Number(t));
/** Seçenekler satır satır yazılır (seçenek adında virgül olabilir). */
export const optionList = (t: string) => t.split('\n').map((x) => x.trim()).filter(Boolean);

export function draftToDefinition(d: StrategyDraft): StrategyDefinition {
  return {
    days: Number(d.days) || 0,
    constants: d.constants.filter((c) => c.name.trim() || c.value.trim()).map((c) => ({ name: c.name.trim(), value: numberOrNull(c.value), unit: c.unit.trim() || null, note: c.note.trim() || null })),
    inputs: d.inputs.map((i) => ({
      name: i.name.trim(),
      type: i.type,
      unit: i.unit.trim() || null,
      ...(i.type === 'select' ? { options: optionList(i.options) } : {}),
      default: i.default === '' ? null : i.type === 'number' ? numberOrNull(i.default) : i.type === 'bool' ? i.default === '1' : i.default,
      required: i.required,
    })),
    steps: d.steps.map((s) => ({ name: s.name.trim(), formula: s.formula.trim() })),
  };
}

export function draftToBody(d: StrategyDraft): StrategyInputBody {
  return { name: d.name.trim(), description: d.description.trim() || null, definition: draftToDefinition(d) };
}

/** Sunucunun sıra numarası, ekranda boş bırakılıp atlanan sabit satırlarına göre düzeltilir. */
export function constantRow(d: StrategyDraft, index: number): number {
  const rows = d.constants.flatMap((c, i) => (c.name.trim() || c.value.trim() ? [i] : []));
  return rows[index] ?? index;
}

export function moveRow<T>(list: T[], from: number, by: -1 | 1): T[] {
  const to = from + by;
  if (to < 0 || to >= list.length) return list;
  const n = [...list];
  [n[from], n[to]] = [n[to], n[from]];
  return n;
}

/** Yazıya imlecin yerinde ekler; bitişik sözcüğe yapışmasın diye araya boşluk koyar. */
export function insertAt(text: string, piece: string, at: number): { text: string; caret: number } {
  const before = text.slice(0, at);
  const after = text.slice(at);
  const lead = before && !/[\s(]$/.test(before) ? ' ' : '';
  const next = `${before}${lead}${piece}`;
  return { text: next + after, caret: next.length };
}
