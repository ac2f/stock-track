import { maskDetailText } from './doc-detail';

describe('belge detayı: kayıtlı açıklama', () => {
  const sale =
    'Satış (Teklif TKF-1 → satış): Pleksi 1500×1200 mm 1,8 m² × 2.400 TRY/m² · piyasadan %5 uygun — acil; Dekota 3 mm 2 m² (asgari) × 10,5 TRY/m²; LED 3 adet × 250 TRY; Şerit 25 m × 4 TRY/m';

  it('ölçü: yalnız birim fiyat gider', () => {
    expect(maskDetailText(sale, 'measure')).toBe(
      'Satış (Teklif TKF-1 → satış): Pleksi 1500×1200 mm 1,8 m² · piyasadan %5 uygun — acil; Dekota 3 mm 2 m² (asgari); LED 3 adet; Şerit 25 m',
    );
  });

  it('yalnız toplam: ölçü de gider, ebat, kalınlık ve adet kalır', () => {
    expect(maskDetailText(sale, 'total')).toBe(
      'Satış (Teklif TKF-1 → satış): Pleksi 1500×1200 mm · piyasadan %5 uygun — acil; Dekota 3 mm; LED 3 adet; Şerit',
    );
  });

  it('tam detayda metin aynıdır', () => {
    expect(maskDetailText(sale, 'full')).toBe(sale);
  });
});
