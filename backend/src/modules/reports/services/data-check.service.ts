import { CURRENCIES, LEDGER_CURRENCY } from '../../../common/money/currency';
import { isCleanPhone, isValidIban, isValidTaxNumber } from '../../../common/utils/text-format.util';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ShopContext } from '../../../common/shop/shop-context';
import { eraseCustomerTraces } from '../../customers/services/customer-traces';
import { PlatesService } from '../../materials/services/plates.service';

/** Bir listede en çok bu kadar satır gider; toplam sayı ayrıca verilir. */
const MAX_ROWS = 200;

export interface DataCheck {
  /** Bağlı olduğu tahsilat/gider silinmiş ama "eşleşti" görünen banka hareketleri. */
  bank: { id: string; day: string; amount: number; currency: string; description: string }[];
  /** Saklı bakiyesi cari hareketlerinin toplamından farklı müşteriler. */
  balances: { customerId: string; name: string; currency: string; stored: number; ledger: number }[];
  /** Depolardaki toplamı kalemin stok miktarından fazla olan işletme malları. */
  warehouse: { plateId: string; name: string; inWarehouses: number; inStock: number }[];
  /** Türü silindiği için adı eksik görünen, stokta duran kalemler. */
  nameless: { plateId: string; name: string; sku: string | null; quantity: number }[];
  /** Rulo/şerit işinde metre yerine adet düşmüş işler: stokta `missing` metre fazla görünür. */
  metres: { jobId: string; title: string | null; customer: string | null; plateName: string; day: string; consumed: number; needed: number; missing: number }[];
  /** Biçimlenemeyen telefon, IBAN ve vergi no: olduğu gibi durur, kişi düzeltir. */
  formats: { kind: 'customer' | 'supplier' | 'bank' | 'business'; id: string; name: string; field: string; value: string }[];
  /** Bilgileri silinmiş müşterilerden geriye kalan kişisel bilgi içeren kayıt sayıları. */
  traces: { notices: number; addresses: number; proofs: number; answers: number; notifications: number };
}

/** Bilgileri silinmiş (anonim) müşteriler; `$1` dükkân. */
const ERASED = `(SELECT id FROM customers WHERE shop_id = $1 AND anonymized_at IS NOT NULL)`;
const LINKED = `(job_id IN (SELECT id FROM processing_jobs WHERE shop_id = $1 AND customer_id IN ${ERASED})
      OR quote_id IN (SELECT id FROM quotes WHERE shop_id = $1 AND buyer_customer_id IN ${ERASED}))`;
/** Tamamen silinmiş müşterinin satırı yoktur: bildirimi sahipsiz kalmıştır. */
const NOTICES = `shop_id = $1 AND customer_id IS NOT NULL AND (subject IS NOT NULL OR body IS NOT NULL OR recipient_masked IS NOT NULL)
      AND (customer_id IN ${ERASED} OR NOT EXISTS (SELECT 1 FROM customers c WHERE c.id = customer_id))`;
/** Ad yazan bildirimler (tahsilat, borç hatırlatma); sonradan silinenlerde ad zaten "Silinmiş müşteri" olmuştur. */
const NOTIFICATIONS = `shop_id = $1 AND body <> $2 AND strpos(body, 'Silinmiş müşteri') = 0
      AND ((related_type = 'customer' AND related_id IN (SELECT id::text FROM customers WHERE shop_id = $1 AND anonymized_at IS NOT NULL))
        OR (related_type = 'payment' AND related_id IN (SELECT id::text FROM payments WHERE shop_id = $1 AND customer_id IN ${ERASED})))`;
const ERASED_BODY = 'Bilgileri silinmiş bir müşteriye ait bildirim.';

/**
 * Eski sürümlerin hatalarından kalmış olabilecek tutarsızlıklar (Raporlar › Veri kontrolü). Yalnız listeler; iki işlem
 * kişinin düğmesiyle yapılır: banka hareketini yeniden açmak ve silinmiş müşterilerin kalan bilgilerini temizlemek.
 */
@Injectable()
export class DataCheckService {
  constructor(
    private readonly ds: DataSource,
    private readonly plates: PlatesService,
  ) {}

  async check(): Promise<DataCheck> {
    const shop = ShopContext.requireShopId();
    const [bank, balances, warehouse, nameless, metres, traces, formats] = await Promise.all([
      this.orphanBank(shop),
      this.ds.query(
        // Her birimin bakiyesi kendi hareketlerinin toplamıdır.
        `SELECT c.id, c.name, u.cur AS currency, b.v AS stored, l.sum AS ledger
           FROM customers c
           CROSS JOIN (VALUES ${CURRENCIES.map((x) => `('${x}')`).join(', ')}) AS u(cur)
           CROSS JOIN LATERAL (SELECT CASE WHEN u.cur = '${LEDGER_CURRENCY}' THEN c.current_balance ELSE COALESCE((c.other_balances ->> u.cur)::numeric, 0) END AS v) b
           LEFT JOIN LATERAL (SELECT COALESCE(SUM(CASE WHEN e.entry_type = 'debit' THEN e.amount ELSE -e.amount END), 0) AS sum
                                FROM customer_ledger_entries e WHERE e.customer_id = c.id AND e.currency = u.cur AND e.deleted_at IS NULL) l ON TRUE
          WHERE c.shop_id = $1 AND c.deleted_at IS NULL AND abs(b.v - l.sum) >= 0.01
          ORDER BY abs(b.v - l.sum) DESC LIMIT ${MAX_ROWS}`,
        [shop],
      ),
      this.ds.query(
        `SELECT p.id, SUM(s.quantity) AS levels, p.quantity_in_stock AS stock
           FROM material_plates p
           JOIN stock_levels s ON s.plate_id = p.id AND s.owner_customer_id IS NULL AND s.deleted_at IS NULL
          WHERE p.shop_id = $1 AND p.deleted_at IS NULL
          GROUP BY p.id HAVING SUM(s.quantity) > p.quantity_in_stock + 0.004 ORDER BY p.id LIMIT ${MAX_ROWS}`,
        [shop],
      ),
      this.ds.query(
        `SELECT p.id, p.sku, p.quantity_in_stock AS qty
           FROM material_plates p LEFT JOIN material_templates t ON t.id = p.template_id
          WHERE p.shop_id = $1 AND p.deleted_at IS NULL AND (t.id IS NULL OR t.deleted_at IS NOT NULL)
          ORDER BY p.sku LIMIT ${MAX_ROWS}`,
        [shop],
      ),
      this.ds.query(
        `SELECT j.id, j.title, c.name AS customer, j.plate_id, to_char(j.processed_at AT TIME ZONE 'Europe/Istanbul', 'YYYY-MM-DD') AS day,
                j.consumed_quantity AS consumed, round(j.length_m * j.quantity, 2) AS needed
           FROM processing_jobs j
           JOIN material_plates p ON p.id = j.plate_id AND p.measurement_type = 'length'
           LEFT JOIN customers c ON c.id = j.customer_id
          WHERE j.shop_id = $1 AND j.deleted_at IS NULL AND j.stock_consumed AND j.length_m > 0
            AND j.consumed_quantity = j.quantity AND round(j.length_m * j.quantity, 2) > j.consumed_quantity
          ORDER BY j.processed_at DESC LIMIT ${MAX_ROWS}`,
        [shop],
      ),
      this.traces(shop),
      this.formats(shop),
    ]);
    const ids: string[] = [...warehouse, ...nameless].map((r: { id: string }) => r.id);
    const named = await this.plates.findMany([...ids, ...metres.map((m: { plate_id: string }) => m.plate_id)], true);
    const nameOf = (id: string) => named.get(id)?.name || 'Adsız kalem';
    return {
      bank,
      balances: balances.map((r: Record<string, string>) => ({ customerId: r.id, name: r.name, currency: r.currency, stored: Number(r.stored), ledger: Number(r.ledger) })),
      warehouse: warehouse.map((r: Record<string, string>) => ({ plateId: r.id, name: nameOf(r.id), inWarehouses: Number(r.levels), inStock: Number(r.stock) })),
      nameless: nameless.map((r: Record<string, string>) => ({ plateId: r.id, name: nameOf(r.id), sku: r.sku, quantity: Number(r.qty) })),
      metres: metres.map((r: Record<string, string>) => ({
        jobId: r.id,
        title: r.title,
        customer: r.customer,
        plateName: nameOf(r.plate_id),
        day: r.day,
        consumed: Number(r.consumed),
        needed: Number(r.needed),
        missing: Math.round((Number(r.needed) - Number(r.consumed)) * 100) / 100,
      })),
      traces,
      formats,
    };
  }

  private async formats(shop: string): Promise<DataCheck['formats']> {
    const rows: { kind: DataCheck['formats'][number]['kind']; id: string; name: string; text: 'phone' | 'iban' | 'tax'; value: string }[] = await this.ds.query(
      `SELECT * FROM (
         SELECT 'customer' AS kind, c.id, c.name, x.text, x.value FROM customers c, LATERAL (VALUES ('phone', c.phone), ('tax', c.tax_number)) x(text, value)
          WHERE c.shop_id = $1 AND c.deleted_at IS NULL
         UNION ALL
         SELECT 'supplier', s.id, s.name, x.text, x.value FROM suppliers s, LATERAL (VALUES ('phone', s.phone), ('tax', s.tax_number)) x(text, value)
          WHERE s.shop_id = $1 AND s.deleted_at IS NULL
         UNION ALL
         SELECT 'bank', b.id, b.bank_name, 'iban', b.iban FROM bank_accounts b WHERE b.shop_id = $1 AND b.deleted_at IS NULL
         UNION ALL
         SELECT 'business', a.id, 'İşletme bilgileri', x.text, x.value
           FROM app_settings a, LATERAL (VALUES ('phone', a.business_phone), ('tax', a.business_tax_no)) x(text, value)
          WHERE a.shop_id = $1 AND a.deleted_at IS NULL
       ) r WHERE btrim(coalesce(r.value, '')) <> '' ORDER BY r.name, r.id`,
      [shop],
    );
    const clean = { phone: isCleanPhone, iban: isValidIban, tax: isValidTaxNumber };
    const label = { phone: 'Telefon', iban: 'IBAN', tax: 'Vergi no' };
    return rows
      .filter((r) => !clean[r.text](r.value))
      .slice(0, MAX_ROWS)
      .map((r) => ({ kind: r.kind, id: r.id, name: r.name, field: label[r.text], value: r.value }));
  }

  /** Listede görülen hareketleri yeniden "eşleşmedi" yapar; bu arada başka kayda bağlananlara dokunulmaz. */
  async releaseBank(ids: string[]): Promise<{ released: number }> {
    const shop = ShopContext.requireShopId();
    const rows: unknown[] = await this.ds.transaction(async (m) => {
      const [updated] = await m.query(
        `UPDATE bank_transactions b SET status = 'unmatched', match_type = NULL, match_id = NULL, matched_by_id = NULL, matched_at = NULL, updated_at = now()
          WHERE b.id = ANY($2::uuid[]) AND ${this.orphan('b')} RETURNING b.id`,
        [shop, ids],
      );
      return updated;
    });
    return { released: rows.length };
  }

  /** Silinmiş müşterilerden kalan kişisel bilgileri temizler (geri alınamaz). Tutarlar, tarihler ve kayıtlar kalır. */
  async eraseTraces(): Promise<DataCheck['traces']> {
    const shop = ShopContext.requireShopId();
    await this.ds.transaction(async (m) => {
      const erased: { id: string }[] = await m.query(ERASED.slice(1, -1), [shop]);
      // Eski ad artık bilinmiyor: bildirimdeki ad aranamaz, metnin tamamı değiştirilir.
      for (const { id } of erased) await eraseCustomerTraces(m, id, { name: '' }, '');
      await m.query(
        `UPDATE customer_notice_log SET subject = NULL, body = NULL, vars = '{}'::jsonb, recipient_masked = NULL, updated_at = now() WHERE ${NOTICES}`,
        [shop],
      );
      await m.query(`UPDATE notifications SET body = $2, updated_at = now() WHERE ${NOTIFICATIONS}`, [shop, ERASED_BODY]);
    });
    return this.traces(shop);
  }

  private orphan(b: string): string {
    return `${b}.shop_id = $1 AND ${b}.deleted_at IS NULL AND ${b}.status = 'matched' AND ${b}.match_id IS NOT NULL
      AND ((${b}.match_type = 'payment' AND NOT EXISTS (SELECT 1 FROM payments x WHERE x.id = ${b}.match_id AND x.deleted_at IS NULL))
        OR (${b}.match_type = 'expense' AND NOT EXISTS (SELECT 1 FROM expenses x WHERE x.id = ${b}.match_id AND x.deleted_at IS NULL)))`;
  }

  private async orphanBank(shop: string): Promise<DataCheck['bank']> {
    const rows: Record<string, string>[] = await this.ds.query(
      `SELECT b.id, b.transaction_date::text AS day, b.amount, b.currency, b.description
         FROM bank_transactions b WHERE ${this.orphan('b')} ORDER BY b.transaction_date DESC LIMIT ${MAX_ROWS}`,
      [shop],
    );
    return rows.map((r) => ({ id: r.id, day: r.day, amount: Number(r.amount), currency: r.currency, description: r.description }));
  }

  private async traces(shop: string): Promise<DataCheck['traces']> {
    const count = async (sql: string, params: unknown[] = [shop]) => Number((await this.ds.query(sql, params))[0].n);
    const [notices, addresses, proofs, answers, notifications] = await Promise.all([
      count(`SELECT COUNT(*) AS n FROM customer_notice_log WHERE ${NOTICES}`),
      count(`SELECT COUNT(*) AS n FROM field_appointments WHERE shop_id = $1 AND address IS NOT NULL AND ${LINKED}`),
      count(`SELECT COUNT(*) AS n FROM field_proofs WHERE shop_id = $1 AND (responded_by IS NOT NULL OR response_ip IS NOT NULL) AND ${LINKED}`),
      count(`SELECT COUNT(*) AS n FROM quotes WHERE shop_id = $1 AND buyer_customer_id IN ${ERASED} AND (customer_decision_note IS NOT NULL
               OR (jsonb_typeof(customer_answers) = 'array' AND EXISTS (SELECT 1 FROM jsonb_array_elements(customer_answers) a
                     WHERE a->>'note' IS NOT NULL OR a->>'name' IS NOT NULL)))`),
      count(`SELECT COUNT(*) AS n FROM notifications WHERE ${NOTIFICATIONS}`, [shop, ERASED_BODY]),
    ]);
    return { notices, addresses, proofs, answers, notifications };
  }
}
