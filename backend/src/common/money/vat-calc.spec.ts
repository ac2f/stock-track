import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import {
  allocateKurus,
  computeVatDocument,
  isValidVatRate,
  mulDivRound,
  priceWithoutVat,
  priceWithVat,
  roundKurus,
  toKurus,
  VatMode,
} from './vat-calc';
import { resolveDocumentVat } from './vat-doc';

interface Case {
  name: string;
  mode: VatMode;
  discount: number;
  lines: { amount: number; vatRate?: number; withholdingTenths?: number; discountable?: boolean }[];
  expect: Record<string, number | { discount: number; net: number; vat: number; withholding: number }[]>;
}

const root = join(__dirname, '..', '..', '..', '..');
const cases: Case[] = JSON.parse(
  readFileSync(join(root, 'shared', 'fiscal', 'vat-cases.json'), 'utf8'),
).cases;

describe('KDV hesap çekirdeği (vat-calc)', () => {
  describe.each(cases)('ortak örnek: $name', (c) => {
    it('belge ve kalem toplamları elle hesaplanan değerlerle aynı', () => {
      const r = computeVatDocument(c.mode, c.lines, c.discount);
      const e = c.expect;
      expect(r.subtotal).toBe(e.subtotal);
      expect(r.discount).toBe(e.discount);
      expect(r.netTotal).toBe(e.netTotal);
      expect(r.vatTotal).toBe(e.vatTotal);
      expect(r.withholdingTotal).toBe(e.withholdingTotal);
      expect(r.grandTotal).toBe(e.grandTotal);
      expect(r.payableTotal).toBe(e.payableTotal);
      (e.lines as { discount: number; net: number; vat: number; withholding: number }[]).forEach((l, i) => {
        expect(r.lines[i].discount).toBe(l.discount);
        expect(r.lines[i].net).toBe(l.net);
        expect(r.lines[i].vat).toBe(l.vat);
        expect(r.lines[i].withholding).toBe(l.withholding);
      });
    });

    it('belge toplamı yuvarlanmış kalem değerlerinin toplamıdır (kuruşu kuruşuna)', () => {
      const r = computeVatDocument(c.mode, c.lines, c.discount);
      const k = (n: number) => Math.round(n * 100);
      expect(k(r.netTotal)).toBe(r.lines.reduce((s, l) => s + k(l.net), 0));
      expect(k(r.vatTotal)).toBe(r.lines.reduce((s, l) => s + k(l.vat), 0));
      expect(k(r.withholdingTotal)).toBe(r.lines.reduce((s, l) => s + k(l.withholding), 0));
      expect(k(r.grandTotal)).toBe(k(r.netTotal) + k(r.vatTotal));
      expect(r.breakdown.reduce((s, b) => s + k(b.vat), 0)).toBe(k(r.vatTotal));
    });
  });

  it('KDV dahilde matrah + KDV = brüt (kuruş kaybı yok), her tutar ve oranda', () => {
    for (const rate of [1, 10, 18, 20]) {
      for (let cents = 1; cents <= 3000; cents += 7) {
        const r = computeVatDocument('included', [{ amount: cents / 100, vatRate: rate }]);
        expect(Math.round(r.netTotal * 100) + Math.round(r.vatTotal * 100)).toBe(cents);
      }
    }
  });

  it('iskonto paylaşımı toplamı kuruşu kuruşuna tutturur', () => {
    const shares = allocateKurus(1000, [333, 333, 334]);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(1000);
    expect(allocateKurus(0, [1, 2])).toEqual([0, 0]);
    expect(allocateKurus(5, [0, 0])).toEqual([0, 0]);
  });

  it('yarım kuruş sıfırdan uzağa yuvarlanır (negatifte de)', () => {
    expect(roundKurus(1.005)).toBe(1.01);
    expect(roundKurus(-1.005)).toBe(-1.01);
    expect(toKurus(0.1 + 0.2)).toBe(30);
    expect(mulDivRound(1, 1, 2)).toBe(1);
    expect(mulDivRound(-1, 1, 2)).toBe(-1);
    expect(mulDivRound(1, 1, 3)).toBe(0);
  });

  it('KDV hariç ↔ dahil fiyat dönüşümü', () => {
    expect(priceWithVat(100, 20)).toBe(120);
    expect(priceWithoutVat(120, 20)).toBe(100);
    expect(priceWithoutVat(100, 20)).toBe(83.33);
  });

  it('geçersiz oran ve tevkifat reddedilir', () => {
    expect(isValidVatRate(20)).toBe(true);
    expect(isValidVatRate(20.005)).toBe(false);
    expect(isValidVatRate(101)).toBe(false);
    expect(() => computeVatDocument('excluded', [{ amount: 1, vatRate: -1 }])).toThrow(/KDV oranı/);
    expect(() =>
      computeVatDocument('excluded', [{ amount: 1, vatRate: 20, withholdingTenths: 11 }]),
    ).toThrow(/tevkifat/);
  });

  it("'none' kipi eski davranıştır: KDV/tevkifat yok, oran verilse de yok sayılır", () => {
    const r = computeVatDocument('none', [{ amount: 99.99, vatRate: 20, withholdingTenths: 5 }, { amount: 10 }]);
    expect(r.vatTotal).toBe(0);
    expect(r.withholdingTotal).toBe(0);
    expect(r.grandTotal).toBe(109.99);
  });

  describe('resolveDocumentVat (geriye uyum kapısı)', () => {
    const lines = [{ amount: 100, vatRate: 20 }];
    it('KDV kapalıysa null döner (çağıran eski hesabı kullanır)', () => {
      expect(resolveDocumentVat({ enabled: false, defaultRate: 20, priceMode: 'excluded' }, 'included', lines)).toBeNull();
    });
    it("vatMode 'none' ise açık olsa da null", () => {
      expect(resolveDocumentVat({ enabled: true, defaultRate: 20, priceMode: 'excluded' }, 'none', lines)).toBeNull();
    });
    it('açıkken verilmeyen kipi ve oranı ayardan alır', () => {
      const r = resolveDocumentVat({ enabled: true, defaultRate: 10, priceMode: 'included' }, undefined, [{ amount: 110 }]);
      expect(r?.mode).toBe('included');
      expect(r?.netTotal).toBe(100);
      expect(r?.vatTotal).toBe(10);
    });
  });

  it('ön yüzdeki vatCalc.ts bu dosyayla BİREBİR aynıdır', () => {
    const front = join(root, 'frontend', 'src', 'lib', 'vatCalc.ts');
    if (!existsSync(front)) return;
    expect(readFileSync(front, 'utf8')).toBe(readFileSync(join(__dirname, 'vat-calc.ts'), 'utf8'));
  });
});
