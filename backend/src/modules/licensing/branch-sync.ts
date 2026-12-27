import type { EntityManager } from 'typeorm';
import type { ShopFeature } from '../../common/shop/shop-features';

/** Ana işletmeden şubelere geçen kiralama alanları; verilmeyen alana dokunulmaz. */
export interface BranchPatch {
  subscriptionUntil?: string | null;
  plan?: string;
  /** Yalnız verilen özellikler değişir. */
  features?: Partial<Record<ShopFeature, boolean>>;
  /** Yalnız ana işletmenin önceki durumundaki şubeler değişir (ayrıca askıya alınan şube öyle kalır). */
  status?: { from: string; to: string };
}

/**
 * Şube, ana işletmenin kiralamasıyla çalışır (docs/LISANSLAMA.md): ana işletmenin süresi, paketi, özellikleri ya
 * da durumu değişince şubelere AYNI işlemde yazılır. Yazılmazsa süresi uzatılan işletmenin şubeleri eski bitişte
 * kilitli kalır, askıya alınan işletme de şubesinden çalışmayı sürdürür.
 */
export async function syncBranches(m: Pick<EntityManager, 'query'>, rootId: string, patch: BranchPatch): Promise<void> {
  const params: unknown[] = [rootId];
  const add = (v: unknown) => `$${params.push(v)}`;
  const set: string[] = [];
  if (patch.subscriptionUntil !== undefined) set.push(`subscription_until = ${add(patch.subscriptionUntil)}::date`);
  if (patch.plan !== undefined) set.push(`plan = ${add(patch.plan)}`);
  if (patch.features && Object.keys(patch.features).length) {
    set.push(`features = COALESCE(features, '{}'::jsonb) || ${add(JSON.stringify(patch.features))}::jsonb`);
  }
  if (patch.status && patch.status.from !== patch.status.to) {
    set.push(`status = CASE WHEN status = ${add(patch.status.from)} THEN ${add(patch.status.to)} ELSE status END`);
  }
  if (!set.length) return;
  await m.query(`UPDATE shops SET ${set.join(', ')}, updated_at = now() WHERE parent_shop_id = $1 AND deleted_at IS NULL`, params);
}
