import { describe, expect, it } from 'vitest';
import { LIMIT_KEYS, LIMIT_LABELS, USAGE_KIND_KEY, usageNoticeState, usageText } from './licensing.api';

describe('limit gösterimi', () => {
  it('kullanım/limit biçimi: "1/2", sınırsızda "1/∞"', () => {
    expect(usageText(1, 2)).toBe('1/2');
    expect(usageText(0, 0)).toBe('0/0');
    expect(usageText(3, null)).toBe('3/∞');
  });

  it('dokuz limit türünün Türkçe adı var; kullanım limitleri stok/teklif/cari', () => {
    expect(LIMIT_LABELS).toEqual({
      branches: 'Şube',
      employees: 'Çalışan',
      devices: 'Cihaz',
      stockItems: 'Stok',
      pendingQuotes: 'Bekleyen teklif',
      customers: 'Cari',
      showcaseFeatured: 'Vitrin öne çıkarma',
      notificationsPerDay: 'Günlük bildirim',
      priceStrategies: 'Fiyat stratejisi',
    });
    expect(LIMIT_KEYS).toHaveLength(9);
    expect(USAGE_KIND_KEY).toEqual({ stock: 'stockItems', quote: 'pendingQuotes', customer: 'customers' });
  });

  it('ekleme ekranı bildirimi: sınırsız/bol hakta gizli, azalınca uyarı, dolunca engel', () => {
    expect(usageNoticeState(undefined)).toBe('hidden');
    expect(usageNoticeState({ limit: null, used: 900, remaining: null })).toBe('hidden');
    expect(usageNoticeState({ limit: 50, used: 12, remaining: 38 })).toBe('hidden');
    expect(usageNoticeState({ limit: 50, used: 47, remaining: 3 })).toBe('low');
    expect(usageNoticeState({ limit: 2, used: 2, remaining: 0 })).toBe('full');
    // Sistem sahibi muaftır: sunucu engellemediği için "yeni kayıt eklenemez" yazılmaz.
    expect(usageNoticeState({ limit: 2, used: 8, remaining: 0 }, true)).toBe('hidden');
    // Limit zaten aşılmışsa (kalan 0) yine "dolu" sayılır: yeni ekleme engellenir.
    expect(usageNoticeState({ limit: 50, used: 70, remaining: 0 })).toBe('full');
  });
});
