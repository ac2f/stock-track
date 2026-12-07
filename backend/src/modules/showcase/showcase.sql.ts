import { BAYES_PRIOR_MEAN, BAYES_PRIOR_WEIGHT } from './showcase.util';

/**
 * Vitrin sorgularının ortak SQL parçaları (ham SQL: dükkân süzgeci uygulanmaz, her sorgu kendi koşulunu yazar).
 * Takma adlar: `s` = shops, `p` = shop_profiles.
 */

/**
 * Herkese açık görünen işletme: etkin ve onaylı hesap, kiralaması bitmemiş, profili açık ve sistem sahibi yayından
 * kaldırmamış. Bu koşul sağlanmayan işletmenin hiçbir verisi (profil, fotoğraf, logo, yorum, öne çıkarma) dışarı verilmez.
 */
export const PUBLIC_SHOP_SQL = `s.deleted_at IS NULL AND s.is_active AND s.status = 'active'
  AND (s.subscription_until IS NULL OR s.subscription_until >= CURRENT_DATE)
  AND p.is_public AND NOT p.moderation_hidden`;

/** Etkin (süresi dolmamış, kaldırılmamış) öne çıkarma öğesi koşulu (`i` takma adı). */
export const ACTIVE_ITEM_SQL = `i.deleted_at IS NULL AND i.is_active AND (i.ends_at IS NULL OR i.ends_at > now())`;

/** Yorum özeti alt sorgusu (`r` takma adıyla birleştirilir): yayındaki (gizlenmemiş, silinmemiş) yorumlar; işletme yorum almıyorsa (`p.reviews_enabled` kapalı) boş. */
export const RATING_JOIN_SQL = `LEFT JOIN (
    SELECT shop_id, COUNT(*) AS n, AVG(rating)::float8 AS avg FROM shop_reviews
     WHERE deleted_at IS NULL AND status = 'visible' GROUP BY shop_id
  ) r ON r.shop_id = s.id AND p.reviews_enabled`;

/** Bayes puanı (bayesScore ile aynı formül); önsel değerler sabit sayıdır, kullanıcı girdisi değildir. */
export const BAYES_SQL = `((COALESCE(r.n, 0) * COALESCE(r.avg, 0) + ${BAYES_PRIOR_WEIGHT} * ${BAYES_PRIOR_MEAN}) / (COALESCE(r.n, 0) + ${BAYES_PRIOR_WEIGHT}))`;

/** Yazar → işletme arasında gerçek bir teklif/satış kaydı var mı: müşteri hesabı için (`$1` hesap, `$2` işletme). */
export const VERIFIED_ACCOUNT_SQL = `SELECT 1 WHERE
  EXISTS (SELECT 1 FROM quote_requests r WHERE r.account_id = $1 AND r.shop_id = $2 AND r.deleted_at IS NULL AND r.quote_id IS NOT NULL)
  OR EXISTS (
    SELECT 1 FROM customer_account_links l
     WHERE l.account_id = $1 AND l.shop_id = $2 AND l.status = 'active' AND l.deleted_at IS NULL AND l.customer_id IS NOT NULL
       AND (EXISTS (SELECT 1 FROM quotes q WHERE q.shop_id = $2 AND q.buyer_customer_id = l.customer_id AND q.deleted_at IS NULL
                      AND q.status::text IN ('sent', 'accepted', 'converted'))
         OR EXISTS (SELECT 1 FROM sales sa WHERE sa.shop_id = $2 AND sa.buyer_customer_id = l.customer_id AND sa.deleted_at IS NULL)))`;

/** İşletme ↔ işletme: tamamlanmış dükkânlar arası satış/alım (`$1` yazar dükkân, `$2` hedef dükkân; iki yönde). */
export const VERIFIED_SHOP_SQL = `SELECT 1 FROM shop_transfers t
  WHERE t.deleted_at IS NULL AND t.status = 'completed'
    AND ((t.from_shop_id = $1 AND t.to_shop_id = $2) OR (t.from_shop_id = $2 AND t.to_shop_id = $1))`;

/** Sorgu çalıştırabilen her şey (veri kaynağı ya da işlem yöneticisi). */
type Runner = { query(sql: string, params?: unknown[]): Promise<unknown> };

/**
 * `UPDATE/DELETE ... RETURNING` sonucunu satır dizisine çevirir. TypeORM'un postgres sürücüsü bu deyimlerde
 * `[satırlar, etkilenenSayısı]` ikilisi döndürür (SELECT/INSERT'te düz satır dizisi); ham sonuç doğrudan okunursa
 * `rows.length` hep 2 çıkar ve "kayıt yok" kontrolleri sessizce geçer.
 */
export function returnedRows<T = Record<string, unknown>>(res: unknown): T[] {
  if (Array.isArray(res) && res.length === 2 && Array.isArray(res[0]) && typeof res[1] === 'number') return res[0] as T[];
  return (res as T[]) ?? [];
}

export async function updateReturning<T = Record<string, unknown>>(runner: Runner, sql: string, params: unknown[] = []): Promise<T[]> {
  return returnedRows<T>(await runner.query(sql, params));
}
