import { ConflictException } from '@nestjs/common';
import { createHash } from 'crypto';

/** Müşterinin karar verirken baktığı alanlar (bağlantı sayfası ve müşteri paneli). */
export interface QuoteRevisionInput {
  currency: string;
  total: number;
  discountAmount: number;
  validUntil: Date | string | null;
  note: string | null;
  items: {
    name: string;
    description: string | null;
    quantity: number;
    unit: string | null;
    widthMm: number | null;
    heightMm: number | null;
    unitPrice: number;
    lineTotal: number;
  }[];
}

/**
 * Teklifin müşteriye görünen hâlinin parmak izi. Müşteri yanıtında gördüğü izi geri gönderir: işletme teklifi o
 * bakarken değiştirdiyse yanıt, görmediği fiyata sayılmaz. (`updated_at` kullanılamaz: görüntülenme ve hatırlatma
 * kaydı da onu değiştirir.)
 */
export function quoteRevision(q: QuoteRevisionInput): string {
  const data = [
    q.currency,
    q.total,
    q.discountAmount,
    q.validUntil ? new Date(q.validUntil).toISOString() : null,
    q.note,
    q.items.map((i) => [i.name, i.description, i.quantity, i.unit, i.widthMm, i.heightMm, i.unitPrice, i.lineTotal]),
  ];
  return createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0, 32);
}

/** Eski sayfa iz göndermez: o zaman denetlenmez. */
export function assertSeenRevision(seen: string | null | undefined, current: string): void {
  if (seen && seen !== current) {
    throw new ConflictException('İşletme bu teklifi siz bakarken güncelledi. Yeni hâlini inceleyip yeniden yanıtlayın.');
  }
}

/**
 * İşletme ekranı: teklif, ekranda görüldüğünden beri düzenlendi mi? Düzenleme bütün kalemleri yeniden yazdığı için
 * görülen kalemin kimliği yeter (`updated_at` görüntülenme ve hatırlatmada da değişir). Verilmezse denetlenmez.
 */
export function assertSeenItem(quote: { items?: { id: string }[] }, seenItemId?: string): void {
  if (!seenItemId || (quote.items ?? []).some((i) => i.id === seenItemId)) return;
  throw new ConflictException({
    code: 'QUOTE_CHANGED',
    message: 'Bu teklif siz bakarken başka biri tarafından düzenlendi. Hiçbir şey kaydedilmedi; yeni hâlini inceleyin.',
  });
}
