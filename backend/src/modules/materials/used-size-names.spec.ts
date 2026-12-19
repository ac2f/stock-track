import { usedPlateName, usedTemplateName } from './plate-name.util';
import { isAutoTemplateName, replaceName } from './used-size-names-migration';
import { lineMaterialName } from './line-name';
import { sheetSvg } from '../documents/services/sheet-svg';
import type { MaterialTemplate } from './entities/material-template.entity';

const plate = {
  brand: 'Akpolimer',
  color: 'Şeffaf',
  colorCode: null,
  thicknessMm: '3.00',
  sizeId: 's1',
  measurementType: 'area',
  template: { defaultSizeId: 's1', defaultSize: { widthMm: '1500.00', heightMm: '3000.00' }, category: { name: 'Pleksi' } },
};

describe('usedPlateName', () => {
  it('kullanılan ebatla ad üretir (stoktaki tabaka ebadı değil)', () => {
    expect(usedPlateName(plate, { widthMm: 1500, heightMm: 1200 })).toBe('Pleksi Akpolimer[Şeffaf] 3.00x1500.00x1200.00');
  });
  it('tabaka dışı birimde stoktaki adı verir', () => {
    expect(usedPlateName(plate, { widthMm: 1500, heightMm: 1200, unit: 'piece' })).toBe('Pleksi Akpolimer[Şeffaf] 3.00x1500.00x3000.00');
  });
  it('basit katalogda tür adı + ebat', () => {
    expect(usedPlateName(plate, { widthMm: 1500, heightMm: 1200 }, true)).toBe('Pleksi 1500×1200 mm');
  });
});

describe('usedTemplateName / lineMaterialName', () => {
  const t = {
    name: 'Pleksi Akpolimer 3 mm 1220×2440',
    category: { name: 'Pleksi' },
    defaultBrand: { name: 'Akpolimer' },
    defaultThickness: { valueMm: '3.00' },
    defaultSize: { widthMm: '1220.00', heightMm: '2440.00' },
  } as unknown as MaterialTemplate;
  it('stoksuz kalemde ad türden, kalemin ebadıyla', () => {
    expect(usedTemplateName(t, { widthMm: 1000, heightMm: 500 })).toBe('Pleksi Akpolimer 3 mm 1000×500');
    expect(lineMaterialName({ template: t, nameAuto: true, itemName: 'eski', widthMm: 1000, heightMm: 500, billingUnit: 'area' })).toBe(
      'Pleksi Akpolimer 3 mm 1000×500',
    );
  });
  it('serbest ad yazıldığı gibi kalır', () => {
    expect(lineMaterialName({ template: t, nameAuto: false, itemName: 'Özel levha' })).toBe('Özel levha');
  });
  it('eski otomatik adları tanır, elle yazılanı tanımaz', () => {
    expect(isAutoTemplateName('Pleksi Akpolimer 3 mm 1220×2440', t)).toBe(true);
    expect(isAutoTemplateName('Pleksi Akpolimer 3 mm 1220×2440 (1000×500 mm)', t, '1000.00', '500.00')).toBe(true);
    expect(isAutoTemplateName('Müşterinin pleksisi', t)).toBe(false);
  });
});

describe('replaceName (eski cari açıklamaları)', () => {
  it('stoktaki adı kullanılan ebatlı adla değiştirir, gerisi aynen kalır', () => {
    const d = 'Pleksi Akpolimer[Şeffaf] 3.00x1500.00x3000.00 1,8 m² × 100 TRY/m² — not';
    expect(replaceName(d, ['Pleksi Akpolimer[Şeffaf] 3.00x1500.00x3000.00'], 'Pleksi Akpolimer[Şeffaf] 3.00x1500.00x1200.00')).toBe(
      'Pleksi Akpolimer[Şeffaf] 3.00x1500.00x1200.00 1,8 m² × 100 TRY/m² — not',
    );
  });
  it('tekrar çalışınca değiştirmez; bulunamazsa açıklamaya dokunmaz', () => {
    const next = 'Pleksi X[Y] 3.00x150.00x120.00 1 m²';
    expect(replaceName(next, ['Pleksi X[Y] 3.00'], 'Pleksi X[Y] 3.00x150.00x120.00')).toBe(next);
    expect(replaceName('Manuel', ['Pleksi'], 'Pleksi 1×1 mm')).toBe('Manuel');
  });
  it('işleme başlığındaki tür adını atlar', () => {
    expect(replaceName('İşleme (Pleksi): Pleksi 1,8 m²', ['Pleksi'], 'Pleksi 150×120 mm')).toBe('İşleme (Pleksi): Pleksi 150×120 mm 1,8 m²');
  });
});

describe('sheetSvg', () => {
  it('kullanılan parçaları çizer; ebat eksikse boş', () => {
    expect((sheetSvg(1500, 3000, 1500, 1200, 2).match(/fill="#3b82f6"/g) ?? []).length).toBe(2);
    expect(sheetSvg(0, 3000, 1500, 1200)).toBe('');
  });
});
