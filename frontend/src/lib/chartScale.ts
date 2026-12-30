/** Değerleri kapsayan, yuvarlak aralıklı eksen çizgileri (0 her zaman içindedir). */
export function niceTicks(values: number[], count = 4): number[] {
  const lo = Math.min(0, ...values);
  const hi = Math.max(0, ...values);
  if (hi === lo) return [0, 1];
  const raw = (hi - lo) / count;
  const base = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * base >= raw) ?? 10) * base;
  const first = Math.floor(lo / step);
  const last = Math.ceil(hi / step);
  return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step);
}

/** Eksen yazısı: 12500 → "12,5 B", 2000000 → "2 Mn". */
export function compactMoney(n: number): string {
  const f = (v: number) => v.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
  const a = Math.abs(n);
  return a >= 1_000_000 ? `${f(n / 1_000_000)} Mn` : a >= 1000 ? `${f(n / 1000)} B` : f(n);
}

/** Üst üste binen uç etiketlerini en az `gap` kadar ayırır, [min, max] içinde tutar; sıra korunur. */
export function spreadLabels(ys: number[], gap: number, min: number, max: number): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  order.forEach((o, k) => (o.y = Math.max(o.y, k ? order[k - 1].y + gap : min)));
  for (let k = order.length - 1; k >= 0; k--) order[k].y = Math.min(order[k].y, k === order.length - 1 ? max : order[k + 1].y - gap);
  const out = [...ys];
  order.forEach((o) => (out[o.i] = o.y));
  return out;
}
