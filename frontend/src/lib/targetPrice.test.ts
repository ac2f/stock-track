import { describe, expect, it } from 'vitest';
import { solveTargetPrice, type TargetLine } from './targetPrice';

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const sum = (lines: TargetLine[]) => (prices: number[]) => r2(prices.reduce((s, p, i) => s + r2(p * lines[i].measure), 0));
const line = (unitPrice: number, measure: number, locked = false): TargetLine => ({ unitPrice, measure, locked });

describe('solveTargetPrice', () => {
  it('kilitli kalem değişmez, diğerleri aynı katsayıyla iner (örnek teklif)', () => {
    const lines = [line(2400, 1.8, true), line(850, 2.4), line(900, 1)];
    const r = solveTargetPrice(lines, 6500, sum(lines));
    if (!r.ok) throw new Error(r.reason);
    expect(r.total).toBe(6500);
    expect(r.difference).toBe(0);
    expect(r.prices[0]).toBe(2400);
    // Oran korunur: 850/900.
    expect(r.prices[1] / r.prices[2]).toBeCloseTo(850 / 900, 3);
    expect(r.prices[1]).toBeCloseTo(630.3, 0);
  });

  it('fiyat yükseltir', () => {
    const lines = [line(100, 1), line(200, 1)];
    const r = solveTargetPrice(lines, 900, sum(lines));
    expect(r).toMatchObject({ ok: true, prices: [300, 600], total: 900, difference: 0 });
  });

  it('kilitli kalemler hedefi aşıyorsa ya da dolduruyorsa uygulanmaz', () => {
    const lines = [line(1000, 2, true), line(50, 1)];
    expect(solveTargetPrice(lines, 1500, sum(lines))).toEqual({ ok: false, reason: 'locked-exceed', lockedTotal: 2000 });
    expect(solveTargetPrice(lines, 2000, sum(lines)).ok).toBe(false);
  });

  it('ücretsiz (0) kalem ücretsiz kalır', () => {
    const lines = [line(0, 3), line(100, 5)];
    expect(solveTargetPrice(lines, 750, sum(lines))).toMatchObject({ ok: true, prices: [0, 150] });
  });

  it('serbest kalemlerin hepsi 0 ise tutar eşit bölünür', () => {
    const lines = [line(0, 2), line(0, 5), line(100, 1, true)];
    expect(solveTargetPrice(lines, 1100, sum(lines))).toMatchObject({ ok: true, prices: [250, 100, 100] });
  });

  it('hepsi kilitliyse, ölçü yoksa ya da hedef boşsa nedenini söyler', () => {
    const locked = [line(10, 1, true)];
    expect(solveTargetPrice(locked, 50, sum(locked))).toMatchObject({ ok: false, reason: 'no-free-line' });
    const empty = [line(10, 0)];
    expect(solveTargetPrice(empty, 50, sum(empty))).toMatchObject({ ok: false, reason: 'no-measure' });
    expect(solveTargetPrice(empty, 0, sum(empty))).toMatchObject({ ok: false, reason: 'no-target' });
  });

  it('indirimli toplamda da hedefi tutturur (yüzde indirim fiyatla birlikte değişir)', () => {
    const lines = [line(120, 4), line(80, 7), line(300, 1.25, true)];
    const total = (p: number[]) => {
      const t = p.map((x, i) => r2(x * lines[i].measure));
      return r2(t[0] + t[1] + t[2] - r2((t[0] + t[1]) * 0.1));
    };
    const r = solveTargetPrice(lines, 1234.56, total);
    if (!r.ok) throw new Error(r.reason);
    expect(Math.abs(r.difference)).toBeLessThanOrEqual(0.01);
    expect(r.total).toBe(total(r.prices));
  });

  it('kuruşu tutmayan durumda farkı bildirir (büyük adet: 1 kuruş = 10 TL)', () => {
    const lines = [line(1, 1000)];
    const r = solveTargetPrice(lines, 1234, sum(lines));
    expect(r).toMatchObject({ ok: true, prices: [1.23], total: 1230, difference: -4 });
  });

  it('rastgele tekliflerde fark en küçük adımdan büyük olmaz ve kilitliler değişmez', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let t = 0; t < 300; t++) {
      const lines = Array.from({ length: 1 + Math.floor(rnd() * 8) }, () =>
        line(r2(5 + rnd() * 3000), Math.round((0.05 + rnd() * 20) * 10000) / 10000, rnd() < 0.3),
      );
      lines[0].locked = false;
      const before = sum(lines)(lines.map((l) => l.unitPrice));
      const locked = r2(lines.reduce((s, l) => s + (l.locked ? r2(l.unitPrice * l.measure) : 0), 0));
      const target = r2(locked + (before - locked) * (0.5 + rnd()));
      if (target <= locked) continue;
      const r = solveTargetPrice(lines, target, sum(lines));
      if (!r.ok) throw new Error(r.reason);
      const step = Math.min(...lines.filter((l) => !l.locked).map((l) => l.measure * 0.01));
      expect(Math.abs(r.difference)).toBeLessThanOrEqual(Math.max(0.01, r2(step)));
      lines.forEach((l, i) => l.locked && expect(r.prices[i]).toBe(l.unitPrice));
    }
  });
});
