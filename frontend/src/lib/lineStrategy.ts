import type { AskedInput, StrategyLine, StrategyValues } from '../api/priceStrategies.api';
import type { QuoteItem, QuoteItemInput, QuoteStrategyInput, StrategyUsedInput } from '../types';
import type { LinePreview } from './quoteCalc';

/** Teklif formunda kalemin fiyat stratejisi (yalnız arayüz durumu; gönderilen hâli `strategyInput`). */
export interface LineStrategy {
  strategyId: string;
  code: string;
  name: string;
  /** Elle girilen değerler (girdi anahtarı → değer). */
  values: StrategyValues;
  /** Sistemde bulunamadığı için sorulanlar (ör. kesim metresi). */
  asks: AskedInput[];
  /** Son hesap; henüz hesaplanmadıysa yok. */
  price?: number;
  inputs?: StrategyUsedInput[];
  steps?: { name: string; value: number }[];
  /** Hesabın yapıldığı ölçü ve müşteri: değişirse yeniden hesap istenir. */
  key?: string;
  /** Kayıtlı teklif kaleminin hesabı değişmeden taşınıyor. */
  keepItemId?: string;
}

type Line = QuoteItemInput & { material?: { templateId: string } };

/** Hesaba giren ölçüler (sunucuya gönderilen). */
export function strategyLine(it: Line): StrategyLine {
  const n = (v: unknown) => (Number(v) > 0 ? Number(v) : undefined);
  return {
    billingUnit: it.billingUnit,
    quantity: n(it.quantity),
    widthMm: n(it.widthMm),
    heightMm: n(it.heightMm),
    lengthMeters: n(it.lengthMeters),
    durationMinutes: n(it.durationMinutes),
    plateId: it.plateId || undefined,
    templateId: it.plateId ? undefined : it.material?.templateId,
  };
}

/** Hesaplanan tutar teklifin birimindedir: birim değişince de yeniden hesap gerekir. */
export function strategyKey(it: Line, customerId: string, currency = 'TRY'): string {
  return JSON.stringify([customerId, strategyLine(it), currency]);
}

/** Kayıtlı kalemin stratejisi forma: yeniden hesaplanmadıkça eski hesap olduğu gibi kalır. */
export function storedStrategy(it: Pick<QuoteItem, 'id' | 'strategy'>, form: Line, customerId: string, currency = 'TRY'): LineStrategy | undefined {
  const s = it.strategy;
  if (!s) return undefined;
  const typed = s.inputs.filter((x) => x.source === 'manual');
  return {
    strategyId: s.strategyId,
    code: s.code,
    name: s.name,
    values: Object.fromEntries(typed.map((x) => [x.key, x.value])),
    asks: [],
    price: Number(s.price),
    inputs: s.inputs,
    steps: s.steps,
    key: strategyKey(form, customerId, currency),
    keepItemId: it.id,
  };
}

/** Kalemin gönderilecek strateji bilgisi. */
export function strategyInput(s: LineStrategy | undefined): QuoteStrategyInput | undefined {
  if (s?.price === undefined) return undefined;
  return s.keepItemId ? { keepItemId: s.keepItemId, code: s.code, price: s.price } : { strategyId: s.strategyId, values: s.values, price: s.price };
}

/** Kaydı durduran sebep: seçilmiş ama hesaplanmamış ya da hesaptan sonra ölçüsü değişmiş kalem. */
export function strategyBlock(it: Line & { pricing?: LineStrategy }, customerId: string, currency = 'TRY'): 'none' | 'uncalculated' | 'stale' {
  if (!it.pricing) return 'none';
  if (it.pricing.price === undefined) return 'uncalculated';
  return it.pricing.key === strategyKey(it, customerId, currency) ? 'none' : 'stale';
}

/** Hesaplanan fiyat kalemin TUTARIDIR: birim fiyat faturalanan ölçüye bölünür. Ölçü yoksa null (önce ölçü yazılmalı). */
export function unitPriceForTotal(p: Pick<LinePreview, 'measure' | 'billedMeasure'>, total: number): number | null {
  const m = Number(p.billedMeasure ?? p.measure);
  return m > 0 ? total / m : null;
}

export function isEdited(price: number | undefined, lineTotal: number): boolean {
  return price !== undefined && Math.abs(lineTotal - price) >= 0.005;
}

const nf = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 4 });

export function inputValueText(i: Pick<StrategyUsedInput, 'value' | 'unit'>): string {
  const v = typeof i.value === 'boolean' ? (i.value ? 'Evet' : 'Hayır') : typeof i.value === 'number' ? nf.format(i.value) : i.value;
  return i.unit ? `${v} ${i.unit}` : v;
}
