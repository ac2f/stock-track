import type { EntityManager } from 'typeorm';
import { QuoteStatus } from '../../common/enums/quote-status.enum';
import { ShopContext } from '../../common/shop/shop-context';
import { lineMaterialName } from '../materials/line-name';
import { Quote } from './entities/quote.entity';
import type { QuoteItem } from './entities/quote-item.entity';
import { QuoteVersion } from './entities/quote-version.entity';

const FIELDS = [
  'buyerCustomerId', 'ownerCustomerId', 'machineId', 'currency', 'subtotal', 'total', 'discountAmount', 'discountLabel', 'discountOff',
  'minimumOff', 'note', 'validUntil', 'quoteDate', 'vatMode', 'netTotal', 'vatTotal', 'withholdingTotal', 'paymentTermDays', 'dueDate', 'totalOnly',
] as const;

export interface QuoteSnapshot {
  version: number;
  sent: boolean;
  sentAt: Date | null;
  acceptedAt: Date | null;
  fields: Record<string, unknown>;
  items: Record<string, unknown>[];
}

/**
 * Güncel hâl müşteriye gitti mi? `sentAt` özellikten önce gönderilen teklifte boştur: gönderilmiş durumda duran ya da
 * müşterinin yanıtladığı teklif de gitmiş sayılır.
 */
function wasSent(q: Quote): boolean {
  return !!q.sentAt || q.status === QuoteStatus.SENT || !!q.customerDecision;
}

/** Teklifin şu anki içeriği; değişiklikten ÖNCE alınır (kayıt nesnesi sonra yerinde değişir). */
export function snapshotQuote(q: Quote): QuoteSnapshot {
  const row = q as unknown as Record<string, unknown>;
  return {
    version: q.version ?? 1,
    sent: wasSent(q),
    sentAt: q.sentAt ?? q.sharedAt ?? null,
    acceptedAt: q.acceptedAt ?? null,
    fields: Object.fromEntries(FIELDS.map((k) => [k, row[k] ?? null])),
    items: (q.items ?? []).map((it) => plainItem(it)),
  };
}

function plainItem(it: QuoteItem): Record<string, unknown> {
  // İlişki nesneleri (plaka, tür) saklanmaz: ad o günkü hâliyle, kimlikler kopyalama için kalır.
  const { plate: _plate, template: _template, quote: _quote, ...rest } = { ...it } as unknown as Record<string, unknown>;
  return { ...rest, displayName: lineMaterialName(it, '') || null };
}

const num = (v: unknown) => (v == null ? null : Number(v));

/** Müşterinin gördüğü içerik: yalnız bu değişince yeni hâl açılır (makine, komisyon gibi iç bilgi açmaz). */
export function sameForCustomer(a: QuoteSnapshot, b: QuoteSnapshot): boolean {
  const key = (s: QuoteSnapshot) =>
    JSON.stringify([
      s.fields.buyerCustomerId, s.fields.currency, num(s.fields.total), num(s.fields.discountAmount) || 0, num(s.fields.vatTotal) || 0,
      s.fields.note || null, s.fields.validUntil ? new Date(s.fields.validUntil as string).toISOString() : null,
      !!s.fields.totalOnly,
      s.items.map((i) => [
        i.lineKind, i.displayName, i.description || null, num(i.quantity), i.billingUnit ?? null, num(i.widthMm), num(i.heightMm),
        num(i.lengthMeters), num(i.durationMinutes), s.fields.totalOnly ? null : num(i.unitPrice), s.fields.totalOnly ? null : num(i.lineTotal),
        (i.strategy as { code?: string } | null | undefined)?.code ?? null,
      ]),
    ]);
  return key(a) === key(b);
}

/**
 * Teklif değiştirildikten sonra, aynı işlem içinde: müşteriye gitmiş hâl değiştiyse eskisini saklar ve güncel hâlin
 * numarasını artırır. Yanıtlar verildikleri hâlle birlikte taşınır. Taslak denemeleri saklanmaz.
 */
export async function keepVersion(manager: EntityManager, quoteId: string, before: QuoteSnapshot, userId?: string): Promise<boolean> {
  if (!before.sent) return false;
  const now = await manager.findOne(Quote, { where: { id: quoteId }, withDeleted: true });
  if (!now || sameForCustomer(before, snapshotQuote(now))) return false;
  const at = ShopContext.now();
  await manager.insert(QuoteVersion, {
    quoteId,
    version: before.version,
    total: Number(before.fields.total) || 0,
    sentAt: before.sentAt,
    replacedAt: at,
    replacedById: userId ?? null,
    acceptedAt: before.acceptedAt,
    // (işlem sırasında gelen yanıt da eski hâle verilmiştir: değer kayıttan okunur)
    answers: now.customerAnswers ?? [],
    fields: before.fields as never,
    items: before.items as never,
  });
  // Bağlantıdaki müşteri yeni hâli hemen görür; taslağa alınmış ya da reddedilmiş teklifte yeniden gönderilince dolar.
  const visible = now.status !== QuoteStatus.DRAFT && now.status !== QuoteStatus.REJECTED;
  await manager.update(Quote, quoteId, { version: before.version + 1, customerAnswers: null, sentAt: visible ? at : null });
  return true;
}
