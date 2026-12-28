import type { StrategyDefinition, UsedInput } from './strategy-definition';

/** Teklif kalemindeki kopya: stratejinin o anki hâli, girdiler ve sonuç. Strateji değişse ya da silinse de değişmez. */
export interface StoredStrategy {
  strategyId: string;
  code: string;
  name: string;
  revision: number;
  definition: StrategyDefinition;
  inputs: UsedInput[];
  steps: { name: string; value: number }[];
  price: number;
  calculatedAt: string;
}

/**
 * Ekrana giden özet: formül ve sabitler teklif yanıtında gönderilmez (stratejiyi görme yetkisi ayrıdır). `edited`:
 * kalemin tutarı hesaplanandan farklı (elle değiştirildi).
 */
export function strategyView(s: StoredStrategy | null | undefined, lineTotal: number | string | null | undefined) {
  if (!s) return null;
  const { definition: _definition, ...rest } = s;
  return { ...rest, edited: Math.abs(Number(lineTotal) - Number(s.price)) >= 0.005 };
}
