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
});
