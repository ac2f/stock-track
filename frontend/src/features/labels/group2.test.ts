import { describe, expect, it } from 'vitest';
import { inAppPath } from '../../components/QrScanButton';
import { missingText, parseLabelIds, plateLabelPath } from './PlateLabelsPage';
import { sheetActions } from '../processing/JobSheetPage';
import { orderText } from '../purchases/ReorderPanel';
import { offcutLabel } from '../quotes/OffcutHint';

const ID = '123e4567-e89b-12d3-a456-426614174000';

describe('QR etiket / iş föyü yardımcıları', () => {
  it('inAppPath yalnız aynı kökenli bağlantıyı açar', () => {
    expect(inAppPath('https://app.example.com/is/1?x=1', 'https://app.example.com')).toBe('/is/1?x=1');
    expect(inAppPath('https://evil.example.org/is/1', 'https://app.example.com')).toBeNull();
    expect(inAppPath('/plates', 'https://app.example.com')).toBe('/plates');
  });

  it('merkezde basılan etiket yerel sunucuda da açılır; barkod gibi düz metin adres sayılmaz', () => {
    const local = 'http://192.168.1.10:8080';
    expect(inAppPath(`https://app.example.com/is/${ID}`, local)).toBe(`/is/${ID}`);
    expect(inAppPath('https://app.example.com/plates?search=PLK-1', local)).toBe('/plates?search=PLK-1');
    expect(inAppPath('https://app.example.com/settings', local)).toBeNull();
    for (const raw of ['8690526085241', 'WIFI:S:dukkan;;', 'javascript:alert(1)', 'plates']) expect(inAppPath(raw, local)).toBeNull();
  });

  it('etiket QR yolu stok kodunu (yoksa adı) arar', () => {
    expect(plateLabelPath({ sku: 'PLK-000012', name: 'x' })).toBe('/plates?search=PLK-000012');
    expect(plateLabelPath({ sku: undefined, name: 'Pleksi 3 mm' })).toBe('/plates?search=Pleksi%203%20mm');
  });

  it('kimlik listesi süzülür ve tekrarsızdır', () => {
    expect(parseLabelIds(`${ID},bad,${ID}`)).toEqual([ID]);
    expect(parseLabelIds(null)).toEqual([]);
  });

  it('föy düğmeleri duruma göre', () => {
    expect(sheetActions('pending')).toEqual({ start: true, finish: true });
    expect(sheetActions('in_progress')).toEqual({ start: false, finish: true });
    expect(sheetActions('completed')).toEqual({ start: false, finish: false });
  });

  it('yazdırılamayan seçim söylenir', () => {
    expect(missingText(`${ID},${ID}`, 1, 'iş föyü')).toBeNull();
    const many = Array.from({ length: 70 }, (_, i) => ID.slice(0, -2) + String(i).padStart(2, '0')).join(',');
    expect(missingText(many, 60, 'iş föyü')).toContain('70');
    expect(missingText(ID, 0, 'iş föyü')).toContain('açılamadı');
  });
});

describe('satın alma önerisi / artık', () => {
  it('sipariş metni tedarikçiye hitap eder ve miktarları listeler', () => {
    const t = orderText({
      supplier: { id: 's', name: 'Akrilik A.Ş.', phone: null },
      estimatedTotal: 0,
      lines: [
        { plateId: 'p', name: 'Pleksi', sku: 'PLK-1', quantityInStock: 1, reorderLevel: 3, suggestedQty: 5, lastUnitPrice: null, lastPurchaseDate: null },
      ],
    });
    expect(t).toContain('Merhaba Akrilik A.Ş.,');
    expect(t).toContain('• Pleksi (PLK-1) — 5 adet');
  });

  it('artık etiketi ebat ve fire yüzdesini gösterir', () => {
    expect(
      offcutLabel({ id: 'x', name: 'Pleksi', widthMm: 600, heightMm: 500, businessQty: 1, customerQty: 0, wasteRatio: 0.1667 }),
    ).toBe('Pleksi — 600×500 mm · fire %17');
  });
});
