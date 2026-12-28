import { describe, expect, it } from 'vitest';
import type { PriceStrategy } from '../api/priceStrategies.api';
import { constantRow, draftToBody, emptyStrategy, insertAt, moveRow, newConstant, strategyToDraft } from './strategyDraft';

describe('strateji düzenleyicisi', () => {
  it('kayıtlı strateji açılıp kaydedilince aynı kalır', () => {
    const definition = {
      days: 30,
      constants: [{ name: 'Saat ücreti', value: 1.15, unit: 'TL', note: null }],
      inputs: [
        { name: 'Zorluk', type: 'select' as const, unit: null, options: ['kolay, düz', 'zor'], default: 'zor', required: false },
        { name: 'Acil', type: 'bool' as const, unit: null, default: false, required: false },
        { name: 'Prova', type: 'number' as const, unit: 'adet', default: null, required: true },
      ],
      steps: [{ name: 'Fiyat', formula: 'Saat ücreti * 2' }],
    };
    expect(draftToBody(strategyToDraft({ name: 'A', description: null, definition } as unknown as PriceStrategy))).toEqual({ name: 'A', description: null, definition });
  });
  it('boş sabit satırı gönderilmez; değersiz sabit 0 olmaz; hata doğru satırda görünür', () => {
    const d = { ...emptyStrategy(), constants: [newConstant(), { ...newConstant(), name: 'Oran' }] };
    expect(draftToBody(d).definition.constants).toEqual([{ name: 'Oran', value: null, unit: null, note: null }]);
    expect(constantRow(d, 0)).toBe(1);
  });
  it('sıra değiştirme ve imlece ekleme', () => {
    expect(moveRow([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
    expect(moveRow([1, 2], 0, -1)).toEqual([1, 2]);
    expect(insertAt('2 *', 'Yük', 3)).toEqual({ text: '2 * Yük', caret: 7 });
    expect(insertAt('ln()', 'x', 3)).toEqual({ text: 'ln(x)', caret: 4 });
  });
});
