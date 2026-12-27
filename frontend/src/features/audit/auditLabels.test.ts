import { describe, expect, it } from 'vitest';
import { actionLabel, entityCode, entityLabel, ENTITY_LABELS } from './auditLabels';

describe('hareket geçmişi sözleri', () => {
  it('kayıt ve işlem Türkçe yazılır', () => {
    expect(entityLabel('processing')).toBe('İş kuyruğu');
    expect(actionLabel('status.update', 'processing')).toBe('Durum değiştirme');
    expect(actionLabel('ledger-entry', 'customers')).toBe('Elle borç/alacak');
  });

  it('teklif kabulü "Metin kabulü" diye yazılmaz', () => {
    expect(actionLabel('accept', 'quotes')).toBe('Kabul etme');
    expect(actionLabel('accept', 'legal_documents')).toBe('Metin kabulü');
  });

  it('süzgeç Türkçe sözü de eski kısa adı da anlar', () => {
    expect(entityCode('müşteri')).toBe('customers');
    expect(entityCode(' İŞ KUYRUĞU ')).toBe('processing');
    expect(entityCode('customers')).toBe('customers');
  });

  it('her söz tek bir kayda gider', () => {
    expect(new Set(ENTITY_LABELS).size).toBe(ENTITY_LABELS.length);
  });

  it('bilinmeyen ad gizlenmez', () => {
    expect(entityLabel('yeni-uc')).toBe('yeni-uc');
    expect(actionLabel('x.y', 'z')).toBe('x.y');
  });
});
