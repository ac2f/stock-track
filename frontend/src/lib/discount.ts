/** Cariye indirim hesabı (ekstrede "İndirim yap"). Kuruş üzerinden hesaplanır; sonuç borcu asla artırmaz. */
export type DiscountMode = 'amount' | 'percent' | 'target';

const kurus = (n: number) => Math.round(n * 100);

export interface RoundingOption {
  label: string;
  /** İndirimden sonra kalan borç. */
  target: number;
  discount: number;
}

const STEPS: [string, number][] = [
  ['Kuruşu sil', 1],
  ["10'a indir", 10],
  ["50'ye indir", 50],
  ["100'e indir", 100],
];

/** Küsurat düğmeleri: hep aşağı iner; aynı sonucu veren ya da borcun tamamını silen düğme çıkmaz. */
export function roundingOptions(balance: number): RoundingOption[] {
  const debt = kurus(balance);
  const out: RoundingOption[] = [];
  for (const [label, step] of STEPS) {
    const target = Math.floor(debt / (step * 100)) * step;
    if (target <= 0 || kurus(target) >= debt || out.some((o) => o.target === target)) continue;
    out.push({ label, target, discount: (debt - kurus(target)) / 100 });
  }
  return out;
}

/** Yazılacak indirim; geçersizse nedeni. Boş girişte ikisi de yoktur. */
export function discountOf(mode: DiscountMode, text: string, balance: number): { discount?: number; error?: string } {
  if (text.trim() === '') return {};
  const value = Number(text);
  if (!Number.isFinite(value) || value < 0) return { error: 'Geçerli bir sayı yazın.' };
  const debt = kurus(balance);
  if (mode === 'percent' && value > 100) return { error: 'Yüzde 100’den büyük olamaz.' };
  if (mode === 'target' && kurus(value) >= debt) return { error: 'Yeni borç bugünkü borçtan küçük olmalı.' };
  const cut = mode === 'amount' ? kurus(value) : mode === 'percent' ? Math.round((debt * value) / 100) : debt - kurus(value);
  if (cut > debt) return { error: 'İndirim borçtan fazla olamaz.' };
  if (cut <= 0) return {};
  return { discount: cut / 100 };
}
