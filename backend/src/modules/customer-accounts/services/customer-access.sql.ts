/**
 * Müşteri hesabının hangi işletme verisini görebileceği — TEK yerde tanımlı SQL koşulları.
 * Müşteri tarafı sorguları dükkân bağlamı olmadan (ham SQL) çalışır; her koşul `shop_id`'yi açıkça bağlar.
 *
 * Kural (docs/MUSTERI-HESABI.md › Gizlilik):
 *  1. İşletme açık olmalı: silinmemiş, etkin, 'active' ve sistem sahibi "müşteri talepleri" özelliğini
 *     kapatmamış. Kapanan işletmenin hiçbir verisi panelde görünmez.
 *  2. Teklif: müşterinin KENDİ talebinden açılmış ya da 'active' bağlı müşteri kaydına yazılmış, ve
 *     müşteriye gönderilmiş (taslak asla görünmez).
 *  3. Cari/ekstre ve bağlı kayıttaki siparişler: yalnız 'active' bağla.
 */

/** `s` takma adlı shops satırı müşteri paneline açık mı? */
export function shopOpenSql(alias = 's'): string {
  return `${alias}.deleted_at IS NULL AND ${alias}.is_active AND ${alias}.status = 'active'
    AND COALESCE((${alias}.features ->> 'customerRequests')::boolean, true)`;
}

/** Müşteriye gösterilebilen teklif durumları (taslak hiçbir zaman). */
export const CUSTOMER_VISIBLE_QUOTE_STATUSES = ['sent', 'accepted', 'rejected', 'expired', 'converted'] as const;

/**
 * `q` takma adlı teklif bu hesaba ait mi? (`acc` parametresi: müşteri hesabı kimliğinin yeri, ör. "$1")
 * Durum ve işletme koşulu ayrıca eklenir.
 */
export function quoteBelongsSql(acc: string, q = 'q'): string {
  return `(
    EXISTS (SELECT 1 FROM quote_requests r
             WHERE r.quote_id = ${q}.id AND r.shop_id = ${q}.shop_id AND r.account_id = ${acc} AND r.deleted_at IS NULL
               AND r.customer_id IS NOT DISTINCT FROM ${q}.buyer_customer_id)
    OR EXISTS (SELECT 1 FROM customer_account_links l
             WHERE l.account_id = ${acc} AND l.status = 'active' AND l.deleted_at IS NULL
               AND l.shop_id = ${q}.shop_id AND l.customer_id = ${q}.buyer_customer_id)
  )`;
}

/** Müşteriye görünür teklif (ait + gönderilmiş + işletme açık). `q` ve `s` takma adları beklenir. */
export function visibleQuoteSql(acc: string, q = 'q', s = 's'): string {
  const statuses = CUSTOMER_VISIBLE_QUOTE_STATUSES.map((x) => `'${x}'`).join(', ');
  return `${q}.deleted_at IS NULL AND ${q}.status::text IN (${statuses}) AND ${shopOpenSql(s)} AND ${quoteBelongsSql(acc, q)}`;
}

/** `customer_id` / `shop_id` sütunlu kayıt (iş, satış) 'active' bağlı müşteri kaydına mı ait? */
export function linkedRecordSql(acc: string, customerCol: string, shopCol: string): string {
  return `EXISTS (SELECT 1 FROM customer_account_links l
                   WHERE l.account_id = ${acc} AND l.status = 'active' AND l.deleted_at IS NULL
                     AND l.shop_id = ${shopCol} AND l.customer_id = ${customerCol})`;
}

/**
 * Teklif kimliği hesabın kendi talebinden açılmış bir teklif mi? İşletme teklifi başka bir müşteriye çevirdiyse
 * artık değildir (`quoteBelongsSql` ile aynı kural): o müşterinin işi ve satışı talep sahibine görünmesin.
 */
export function requestQuoteSql(acc: string, quoteCol: string, shopCol: string): string {
  return `EXISTS (SELECT 1 FROM quote_requests r
                   JOIN quotes rq ON rq.id = r.quote_id AND r.customer_id IS NOT DISTINCT FROM rq.buyer_customer_id
                   WHERE r.account_id = ${acc} AND r.deleted_at IS NULL
                     AND r.quote_id = ${quoteCol} AND r.shop_id = ${shopCol})`;
}
