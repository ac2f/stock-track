import { ConflictException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { PriceRule } from './entities/price-rule.entity';
import { ExcludedRef, ruleLabel, RuleExclusions } from './price-rule-match.util';

/** Fiyat çatısının kapsam sütunu ↔ "hariç" listesi. */
const SCOPE = { brands: 'brandId', colors: 'colorId', thicknesses: 'thicknessId', sizes: 'sizeId' } as const;

/**
 * Fiyat çatısının kapsamında ya da "hariç" listesinde duran katalog kaydı silinemez: silinince çatı hiçbir kaleme
 * uymuyor (ama "Tüm Pleksi" gibi görünüyordu) ve bir daha düzenlenemiyordu.
 */
export async function assertNotInPriceRule(m: EntityManager, kind: keyof RuleExclusions | 'category', id: string): Promise<void> {
  const rule = (await m.find(PriceRule)).find((r) =>
    kind === 'category' ? r.categoryId === id : r[SCOPE[kind]] === id || r.exclusions?.[kind]?.some((x) => x.id === id),
  );
  if (rule) {
    throw new ConflictException(`Bu kayıt bir fiyat çatısında kullanılıyor: ${ruleLabel(rule)}. Önce o çatıyı düzenleyin ya da silin.`);
  }
}

/**
 * "Hariç" listesi kaydın adını da saklar (kopya kayıtlara karşı eşleşme ve etiket için). Ad değişince o da yenilenir:
 * yoksa etikette eski ad kalıyor, sonradan eski adla açılan başka bir kayıt da çatının dışında kalıyordu.
 */
export async function refreshExclusions(m: EntityManager, kind: keyof RuleExclusions, ref: ExcludedRef): Promise<void> {
  for (const rule of await m.find(PriceRule)) {
    const list = rule.exclusions?.[kind];
    if (!list?.some((x) => x.id === ref.id && (x.key !== ref.key || x.label !== ref.label))) continue;
    await m.update(PriceRule, rule.id, { exclusions: { ...rule.exclusions, [kind]: list.map((x) => (x.id === ref.id ? ref : x)) } });
  }
}
