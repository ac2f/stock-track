import { describe, expect, it } from 'vitest';
import { usedPlateName, usedTemplateName } from './plateLabel';
import { layoutPieces } from '../components/SheetDiagram';

describe('usedPlateName', () => {
  const area = { measurementType: 'area' as const };
  it('stoktaki ebadı kullanılan ebatla değiştirir', () => {
    expect(usedPlateName({ ...area, name: 'Pleksi Akpolimer[Şeffaf] 3.00x1500.00x3000.00' }, 1500, 1200)).toBe(
      'Pleksi Akpolimer[Şeffaf] 3.00x1500.00x1200.00',
    );
  });
  it('ebatsız ada kullanılan ebadı ekler', () => {
    expect(usedPlateName({ ...area, name: 'Pleksi Akpolimer[Şeffaf] 3.00' }, 150, 120)).toBe('Pleksi Akpolimer[Şeffaf] 3.00x150.00x120.00');
  });
  it('basit katalog adına "150×120 mm" ekler', () => {
    expect(usedPlateName({ ...area, name: 'Pleksi' }, 150, 120)).toBe('Pleksi 150×120 mm');
  });
  it('tabaka dışı birimde adı değiştirmez', () => {
    expect(usedPlateName({ ...area, name: 'Pleksi X[Y] 3.00x1500.00x3000.00' }, 150, 120, 'piece')).toBe('Pleksi X[Y] 3.00x1500.00x3000.00');
  });
});

describe('usedTemplateName', () => {
  it('türün varsayılan ebadını kalemin ebadıyla değiştirir', () => {
    expect(usedTemplateName({ name: 'Pleksi Akpolimer Beyaz 3 mm 1220×2440', defaultSize: { widthMm: 1220, heightMm: 2440 } }, 1000, 500)).toBe(
      'Pleksi Akpolimer Beyaz 3 mm 1000×500',
    );
  });
  it('ebatsız türe ebadı ekler', () => {
    expect(usedTemplateName({ name: 'Pleksi Beyaz 3 mm' }, 1000, 500)).toBe('Pleksi Beyaz 3 mm 1000×500');
  });
});

describe('layoutPieces', () => {
  it('150×120 parçayı 150×300 tabakaya yerleştirir', () => {
    expect(layoutPieces(150, 300, 150, 120, 1)).toEqual({ pieces: [{ x: 0, y: 0, w: 150, h: 120 }], overflow: 0 });
  });
  it('sığmayan parçaları sayar', () => {
    const r = layoutPieces(150, 300, 150, 120, 3);
    expect(r.pieces).toHaveLength(2);
    expect(r.overflow).toBe(1);
  });
});
