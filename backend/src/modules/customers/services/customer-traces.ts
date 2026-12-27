import { EntityManager } from 'typeorm';

/** Carinin işlerine ve tekliflerine bağlı kayıtlar ($1 = cari). */
const LINKED = `(job_id IN (SELECT id FROM processing_jobs WHERE customer_id = $1)
      OR quote_id IN (SELECT id FROM quotes WHERE buyer_customer_id = $1))`;

/**
 * Silinen/anonimleşen carinin kişisel bilgilerinin başka tablolardaki kopyalarını temizler: müşteriye giden bildirim
 * metinleri, randevu adresleri, prova onayındaki ad ve IP, uygulama içi bildirimlerdeki ad. Kayıtların kendisi
 * (ne zaman, hangi iş, hangi tutar) kalır. Bekleyen bildirim artık gönderilmez.
 */
export async function eraseCustomerTraces(
  manager: EntityManager,
  id: string,
  old: { name: string; companyName?: string | null },
  anonymized: string,
): Promise<void> {
  await manager.query(
    `UPDATE customer_notice_log
        SET subject = NULL, body = NULL, vars = '{}'::jsonb, recipient_masked = NULL, next_attempt_at = NULL,
            error = CASE WHEN status IN ('pending', 'retry') THEN 'Müşteri silindi.' ELSE error END,
            status = CASE WHEN status IN ('pending', 'retry') THEN 'failed' ELSE status END, updated_at = now()
      WHERE customer_id = $1`,
    [id],
  );
  await manager.query(
    `UPDATE field_appointments SET address = NULL, updated_at = now() WHERE address IS NOT NULL AND ${LINKED}`,
    [id],
  );
  await manager.query(
    `UPDATE field_proofs SET responded_by = NULL, response_ip = NULL, updated_at = now()
      WHERE (responded_by IS NOT NULL OR response_ip IS NOT NULL) AND ${LINKED}`,
    [id],
  );
  // Ad yalnız bu cariye ait bildirimlerde değiştirilir ("Ali" bütün metinlerde aranırsa "Aliye" de bozulurdu).
  for (const text of [old.name, old.companyName]) {
    if (!text?.trim()) continue;
    await manager.query(
      `UPDATE notifications SET body = replace(body, $2, $3), subject = replace(subject, $2, $3), updated_at = now()
        WHERE (strpos(body, $2) > 0 OR strpos(subject, $2) > 0)
          AND ((related_type = 'customer' AND related_id = $1::text)
            OR (related_type = 'payment' AND related_id IN (SELECT id::text FROM payments WHERE customer_id = $1::uuid))
            OR (related_type = 'sale' AND related_id IN
                 (SELECT id::text FROM sales WHERE buyer_customer_id = $1::uuid OR owner_customer_id = $1::uuid)))`,
      [id, text, anonymized],
    );
  }
}
