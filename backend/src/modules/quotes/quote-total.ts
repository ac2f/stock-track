import { EntityManager, Not } from 'typeorm';
import { LedgerSourceType } from '../../common/enums/ledger-source-type.enum';
import { ProcessingStatus } from '../../common/enums/processing-status.enum';
import { QuoteStatus } from '../../common/enums/quote-status.enum';
import type { VatDocResult, VatLineInput } from '../../common/money/vat-calc';
import { roundMoney } from '../../common/utils/area.util';
import { amountFor, type CustomerAccountService } from '../customers/services/customer-account.service';
import { CustomerLedgerEntry } from '../customers/entities/customer-ledger-entry.entity';
import { lineMaterialName } from '../materials/line-name';
import { ProcessingJob } from '../processing/entities/processing-job.entity';
import { Sale } from '../sales/entities/sale.entity';
import { Quote } from './entities/quote.entity';

/**
 * Toplam fiyatlı teklif (`quote.totalOnly`): kalemlerde fiyat yazılmaz, tek tutar girilir. Tutar kalemlere yalnız iç
 * raporlar için paylaştırılır; müşteriye giden hiçbir çıktıda kalem payı yer almaz. Cariye satış ve iş ayrı ayrı değil,
 * işlerin hepsi bitince teklifin toplamı tek hareket olarak yazılır (`source_type = quote`).
 */

/** Toplamı ağırlıklara göre kuruşu kuruşuna paylaştırır (hiç ağırlık yoksa eşit). */
export function splitTotal(total: number, weights: number[]): number[] {
  const cents = Math.round(total * 100);
  const clean = weights.map((w) => (Number.isFinite(w) && w > 0 ? w : 0));
  const sum = clean.reduce((s, w) => s + w, 0);
  const share = clean.map((w) => (sum > 0 ? (cents * w) / sum : cents / clean.length));
  const out = share.map(Math.floor);
  let left = cents - out.reduce((s, v) => s + v, 0);
  // Artan kuruşlar en büyük küsurattan başlayarak dağıtılır.
  const order = share.map((v, i) => ({ i, rest: v - out[i] })).sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (let k = 0; left > 0; k++, left--) out[order[k % order.length].i]++;
  return out.map((v) => v / 100);
}

/**
 * Toplam fiyatlı teklifin KDV'si tek tutar üzerinden hesaplanır (formda görünenle aynı): kalem kalem yuvarlansaydı
 * 1.000 ₺ + KDV, 1.200,01 ₺ çıkabilirdi. Kalemlere düşen KDV sonradan paylaştırılır. Oranı farklı kalem varsa kalem kalem.
 */
export async function totalVat(
  lines: VatLineInput[],
  compute: (lines: VatLineInput[]) => Promise<VatDocResult | null>,
): Promise<VatDocResult | null> {
  const [first] = lines;
  if (lines.some((l) => l.vatRate !== first.vatRate || (l.withholdingTenths || 0) !== (first.withholdingTenths || 0))) return compute(lines);
  const amounts = lines.map((l) => l.amount);
  const vat = await compute([{ ...first, amount: roundMoney(amounts.reduce((s, a) => s + a, 0)), discountable: true }]);
  if (!vat) return null;
  const shares = splitTotal(vat.vatTotal, amounts);
  return {
    ...vat,
    lines: amounts.map((amount, i) => ({
      ...vat.lines[0],
      amount,
      net: vat.mode === 'included' ? roundMoney(amount - shares[i]) : amount,
      vat: shares[i],
    })),
  };
}

const num = (v: unknown) => Number(v ?? 0) || 0;

export interface TotalParts {
  /** Müşterinin borcu: teklifin genel toplamı − tevkifat (teklifin para biriminde). */
  payable: number;
  /** Teklif kalemlerinin tutarları toplamı. */
  subtotal: number;
  sale: { amount: number; base: number } | null;
  jobs: { status: string; totalCost: unknown; baseTotalCost: unknown; completedAt?: Date | null }[];
}

/**
 * Cariye yazılacak tutar (`amount` teklifin, `base` hesap biriminde) ve zamanı geldi mi. İptal edilen işin payı düşer, tamamlanırken ücreti
 * değiştirilen iş toplamı o oranda değiştirir; hiçbir şey değişmediyse teklifin toplamı kuruşu kuruşuna aynıdır.
 */
export function quoteDebt(p: TotalParts): { ready: boolean; amount: number; base: number } {
  const live = p.jobs.filter((j) => j.status !== ProcessingStatus.CANCELLED);
  const ready = live.every((j) => j.status === ProcessingStatus.COMPLETED);
  const now = roundMoney(live.reduce((s, j) => s + num(j.totalCost), p.sale?.amount ?? 0));
  const base = live.reduce((s, j) => s + num(j.baseTotalCost), p.sale?.base ?? 0);
  if (!(now > 0) || !(p.subtotal > 0)) return { ready, amount: 0, base: 0 };
  const rate = Math.abs(base - now) < 0.005 ? 1 : base / now;
  // Kalemlerin yeniden hesabındaki kuruş farkı değişiklik sayılmaz.
  const same = Math.abs(now - p.subtotal) <= 0.01 * (live.length + 1) + 0.0001;
  const share = p.payable * (same ? 1 : now / p.subtotal);
  return { ready, amount: roundMoney(share), base: roundMoney(share * rate) };
}

/** "Teklif 1042: ışıklı tabela, montaj, söküm" */
export function quoteContentText(quoteNo: string, names: string[]): string {
  const list = [...new Set(names.map((n) => n.trim()).filter(Boolean))].join(', ');
  return `Teklif ${quoteNo}${list ? `: ${list}` : ''}`.slice(0, 1000);
}

/**
 * Teklifin tek cari hareketini olması gereken hâle getirir: işler bittiyse yazar ya da günceller, yeniden açılan iş
 * varsa kaldırır. Dönüşümden ve işin her değişikliğinden sonra AYNI işlem içinde çağrılır. Yazılmış mı, onu döner.
 */
export async function settleQuoteTotal(manager: EntityManager, account: CustomerAccountService, quoteId: string): Promise<boolean> {
  // İki işi aynı anda bitiren iki kişi birbirini beklesin: ikincisi birincinin bittiğini görür ve borcu yazar.
  await manager.query(`SELECT id FROM quotes WHERE id = $1 FOR NO KEY UPDATE`, [quoteId]);
  const quote = await manager.findOne(Quote, { where: { id: quoteId }, withDeleted: true });
  if (!quote?.totalOnly || quote.status !== QuoteStatus.CONVERTED) return false;
  const jobs = await manager.find(ProcessingJob, {
    where: { quoteId, inTotal: true },
    relations: { plate: { template: { category: true } } },
    loadEagerRelations: false,
    withDeleted: true,
    order: { createdAt: 'ASC', id: 'ASC' },
  });
  const sale = quote.convertedSaleId ? await manager.findOne(Sale, { where: { id: quote.convertedSaleId } }) : null;
  const saleAmount = sale ? roundMoney((sale.items ?? []).reduce((s, i) => s + num(i.lineTotal), 0)) : 0;
  const { ready, amount, base } = quoteDebt({
    payable: num(quote.total) - num(quote.withholdingTotal),
    subtotal: num(quote.subtotal),
    sale: sale ? { amount: saleAmount, base: saleAmount * (num(sale.exchangeRate) || 1) } : null,
    jobs,
  });

  const customerId = quote.buyerCustomerId;
  const entry = await manager.findOne(CustomerLedgerEntry, { where: { sourceType: LedgerSourceType.QUOTE, sourceId: quoteId } });
  const billed = ready && amount > 0;
  if (billed) {
    const live = jobs.filter((j) => j.status !== ProcessingStatus.CANCELLED);
    // Tekliftekiyle aynı sırada (işler aynı işlemde açılır, kayıt zamanı sırayı vermez).
    const rank = (plateId?: string | null, name?: string | null) => {
      const at = (quote.items ?? []).findIndex((i) => (plateId ? i.plateId === plateId : i.itemName?.trim() === name?.trim()));
      return at < 0 ? Infinity : at;
    };
    const parts = [
      ...(sale?.items ?? []).map((i) => ({ at: rank(i.plateId, i.itemName), text: lineMaterialName(i, 'Malzeme') })),
      ...live.map((j) => ({ at: rank(j.plateId, j.title), text: j.title?.trim() || `${lineMaterialName(j, 'Malzeme')} işleme` })),
    ].sort((a, b) => (a.at === b.at ? 0 : a.at - b.at));
    const description = quoteContentText(quote.quoteNo, parts.map((p) => p.text));
    const occurredAt = live.reduce<Date | null>((d, j) => {
      const at = j.completedAt ?? j.processedAt;
      return !d || at > d ? at : d;
    }, null) ?? sale!.saleDate;
    if (!entry) {
      await account.applyDebit(manager, { customerId, amount, currency: quote.currency, sourceType: LedgerSourceType.QUOTE, sourceId: quoteId, description, occurredAt });
    } else if (num(entry.amount) !== amountFor(entry.currency, { amount, base }) || entry.description !== description || +entry.occurredAt !== +occurredAt) {
      await account.updateBySource(manager, LedgerSourceType.QUOTE, quoteId, { amount: { amount, base }, description, occurredAt });
      await account.recomputeBalances(manager, customerId);
    }
  } else if (entry) {
    await account.removeBySource(manager, LedgerSourceType.QUOTE, quoteId);
    await account.recomputeBalances(manager, customerId);
  }
  await manager.update(Quote, quoteId, { totalPending: billed ? 0 : amount });
  // Gelir raporları borcu yazılmış işi sayar: işler toplamla birlikte "yazıldı" olur.
  await manager.update(ProcessingJob, { quoteId, inTotal: true, status: ProcessingStatus.COMPLETED }, { isBilled: billed });
  await manager.update(ProcessingJob, { quoteId, inTotal: true, status: Not(ProcessingStatus.COMPLETED) }, { isBilled: false });
  return billed;
}
