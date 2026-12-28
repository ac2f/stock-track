import { describe, expect, it } from 'vitest';
import type { QuoteItem, QuoteItemInput } from '../types';
import { inputValueText, isEdited, storedStrategy, strategyBlock, strategyInput, strategyKey, unitPriceForTotal } from './lineStrategy';
import { quoteLinePreview } from './quoteCalc';

const line = { lineKind: 'processing', billingUnit: 'area', quantity: 1, unitPrice: 0, widthMm: 2000, heightMm: 2000 } as QuoteItemInput;
const saved = {
  id: 'i1',
  strategy: { strategyId: 's1', code: 'FS-A', name: 'A', revision: 1, price: 2470, edited: false, calculatedAt: '', steps: [], inputs: [{ key: 'metre', name: 'metre', unit: 'm', value: 100, source: 'manual' }, { key: 'm2', name: 'm²', unit: 'm²', value: 4, source: 'system' }] },
} as unknown as QuoteItem;

describe('teklif kaleminde strateji', () => {
  it('hesaplanan tutar birim fiyata bölünür, satır tutarı aynen çıkar', () => {
    for (const [it, mins, total] of [
      [line, {}, 2470],
      [{ ...line, widthMm: 333, heightMm: 717 }, {}, 1490],
      [{ ...line, widthMm: 300, heightMm: 300 }, { minArea: 1 }, 350],
      [{ ...line, billingUnit: 'time', durationMinutes: 28.57 }, { minMinutes: 30 }, 2470],
    ] as const) {
      const unit = unitPriceForTotal(quoteLinePreview(it as QuoteItemInput, undefined, mins), total)!;
      expect(quoteLinePreview({ ...it, unitPrice: unit } as QuoteItemInput, undefined, mins).lineTotal).toBe(total);
    }
    expect(unitPriceForTotal({ measure: null }, 100)).toBeNull();
  });
  it('kayıtlı hesap değişmeden taşınır; ölçü ya da müşteri değişirse yeniden hesap istenir', () => {
    const pricing = storedStrategy(saved, line, 'c1');
    expect(strategyInput(pricing)).toEqual({ keepItemId: 'i1', code: 'FS-A', price: 2470 });
    expect(pricing?.values).toEqual({ metre: 100 });
    expect(strategyBlock({ ...line, pricing }, 'c1')).toBe('none');
    expect(strategyBlock({ ...line, widthMm: 1000, pricing }, 'c1')).toBe('stale');
    expect(strategyBlock({ ...line, pricing }, 'c2')).toBe('stale');
    expect(strategyBlock({ ...line, pricing: { ...pricing!, price: undefined } }, 'c1')).toBe('uncalculated');
    expect(strategyBlock(line, 'c1')).toBe('none');
  });
  it('fiyat ve not değişikliği yeniden hesap istemez, fiyat elle değişmiş sayılır', () => {
    expect(strategyKey({ ...line, unitPrice: 5, description: 'x' }, 'c')).toBe(strategyKey(line, 'c'));
    expect(isEdited(2470, 2470)).toBe(false);
    expect(isEdited(2470, 2400)).toBe(true);
    expect(isEdited(undefined, 5)).toBe(false);
  });
  it('değer yazısı', () => {
    expect(inputValueText({ value: 28.57, unit: 'dk' })).toBe('28,57 dk');
    expect(inputValueText({ value: true, unit: null })).toBe('Evet');
  });
});
