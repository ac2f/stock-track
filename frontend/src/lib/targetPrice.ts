/**
 * Nihai fiyat: teklifin KDV hariç toplamı istenen tutar olacak biçimde kilitli olmayan kalemlerin
 * birim fiyatlarını AYNI KATSAYIYLA değiştirir (kalemlerin birbirine oranı korunur).
 *
 * Birim fiyatlar iki hanelidir ve satır tutarı ölçüyle çarpılıp yuvarlanır; bu yüzden hedefe her zaman kuruşu
 * kuruşuna varılamaz. Önce katsayı bulunur, sonra kalan kuruşlar birim fiyatlarda en küçük oynamalarla kapatılır;
 * kapanmayan fark `difference` ile bildirilir. Toplamı çağıran hesaplar (asgari ölçü, kombinasyon indirimi, KDV
 * biçimi orada uygulanır), böylece ekrandaki ve kayıttaki tutarla birebir aynı kural çalışır.
 */
export interface TargetLine {
  unitPrice: number;
  /** Fiyatın çarpıldığı ölçü (m², metre, adet, saat); 0 ise kalemin tutarı yoktur. */
  measure: number;
  locked: boolean;
}

export type TargetResult =
  | { ok: true; prices: number[]; total: number; difference: number }
  | { ok: false; reason: 'no-target' | 'no-free-line' | 'no-measure' | 'locked-exceed'; lockedTotal: number };

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Veritabanındaki birim fiyat alanının üst sınırı (numeric 14,2). */
const MAX_PRICE = 999_999_999_999;

export function solveTargetPrice(
  lines: TargetLine[],
  target: number,
  totalOf: (prices: number[]) => number,
): TargetResult {
  const current = lines.map((l) => Number(l.unitPrice) || 0);
  const free = lines.map((_, i) => i).filter((i) => !lines[i].locked);
  const withFree = (at: (i: number) => number) =>
    round2(totalOf(current.map((p, i) => (lines[i].locked ? p : at(i)))));
  const lockedTotal = withFree(() => 0);

  if (!(target > 0)) return { ok: false, reason: 'no-target', lockedTotal };
  if (!free.length) return { ok: false, reason: 'no-free-line', lockedTotal };
  if (target <= lockedTotal) return { ok: false, reason: 'locked-exceed', lockedTotal };

  // 0 fiyatlı kalem ücretsizdir ve öyle kalır; serbest kalemlerin hepsi 0 ise tutar eşit bölünür.
  const measurable = free.filter((i) => lines[i].measure > 0);
  const priced = measurable.filter((i) => current[i] > 0);
  const moving = priced.length ? priced : measurable;
  if (!moving.length) return { ok: false, reason: 'no-measure', lockedTotal };
  const base = new Map(moving.map((i) => [i, priced.length ? current[i] : 1 / lines[i].measure]));

  const at = (k: number) =>
    current.map((p, i) => {
      const b = base.get(i);
      return b === undefined ? p : Math.min(MAX_PRICE, Math.max(0.01, round2(b * k)));
    });
  const total = (prices: number[]) => round2(totalOf(prices));

  let lo = 0;
  let hi = 1;
  for (let n = 0; n < 60 && total(at(hi)) < target; n++) {
    lo = hi;
    hi *= 2;
  }
  for (let n = 0; n < 80; n++) {
    const mid = (lo + hi) / 2;
    if (total(at(mid)) < target) lo = mid;
    else hi = mid;
  }
  let prices = at(hi);
  let diff = round2(target - total(prices));
  const low = at(lo);
  if (Math.abs(target - total(low)) < Math.abs(diff)) {
    prices = low;
    diff = round2(target - total(low));
  }

  // Kalan kuruşlar: fiyatın en çok %1'i (en az 3 kuruş) oynanır; kalem oranları gözle görülür bozulmaz.
  const start = prices;
  const nudge = (from: number[], i: number, step: number): number[] | null => {
    const p = round2(from[i] + step / 100);
    const cap = Math.max(0.03, start[i] / 100);
    if (step === 0 || p < 0.01 || p > MAX_PRICE || Math.abs(p - start[i]) > cap + 1e-9) return null;
    const next = from.slice();
    next[i] = p;
    return next;
  };
  /** Tek kalemde kalan farkı kapatmaya en yakın oynamalar. */
  const closers = (from: number[], gap: number, i: number) => {
    const need = Math.round((gap / lines[i].measure) * 100);
    return [need - 1, need, need + 1].map((step) => nudge(from, i, step));
  };
  const keepBest = (cands: (number[] | null)[]) => {
    let found = false;
    for (const c of cands) {
      if (!c || diff === 0) continue;
      const d = round2(target - total(c));
      if (Math.abs(d) < Math.abs(diff)) {
        prices = c;
        diff = d;
        found = true;
      }
    }
    return found;
  };
  while (diff !== 0 && keepBest(moving.flatMap((i) => closers(prices, diff, i))));
  // Tek kalem yetmediyse iki kalem birlikte: birinde birkaç kuruş, kalanı diğerinde.
  if (diff !== 0) {
    const from = prices;
    const few = moving.slice(0, 8);
    for (const i of few) {
      for (let step = -5; step <= 5 && diff !== 0; step++) {
        const first = nudge(from, i, step);
        if (!first) continue;
        const gap = round2(target - total(first));
        keepBest(few.filter((j) => j !== i).flatMap((j) => closers(first, gap, j)));
      }
    }
  }
  return { ok: true, prices, total: total(prices), difference: round2(total(prices) - target) };
}
