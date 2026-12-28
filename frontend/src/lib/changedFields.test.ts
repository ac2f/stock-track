import { describe, expect, it } from 'vitest';
import { changedFields } from './changedFields';

describe('changedFields', () => {
  const base = { phone: '0374 111', legalName: null as string | null, labelIds: ['a'], share: false };

  it('yalnız değişen alan gider: dokunulmayan telefon onay bekleyen değişikliği geri almaz', () => {
    expect(changedFields(base, { ...base, legalName: 'Komşu Ltd' })).toEqual({ legalName: 'Komşu Ltd' });
  });

  it('boşaltılan alan ve değişen liste gider; boş metin ile null, baştaki boşluk fark sayılmaz', () => {
    expect(changedFields(base, { phone: '', legalName: ' ', labelIds: ['a', 'b'], share: true })).toEqual({ phone: '', labelIds: ['a', 'b'], share: true });
    expect(changedFields(base, { ...base, phone: '0374 111 ' })).toEqual({});
  });

  it('birlikte anlamlı alanlardan biri değişirse grubun hepsi, değişmezse hiçbiri gider', () => {
    const pay = { amount: 100, vatRate: 20, note: null as string | null };
    expect(changedFields(pay, { ...pay, amount: 120 }, [['amount', 'vatRate']])).toEqual({ amount: 120, vatRate: 20 });
    expect(changedFields(pay, { ...pay, note: 'x' }, [['amount', 'vatRate']])).toEqual({ note: 'x' });
  });
});
