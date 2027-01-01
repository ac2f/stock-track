import { exactUnitPrice } from '../../../common/utils/unit-price';
import { stockTransaction } from '../../../common/shop/stock-transaction';
import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { QuoteLineKind, QuoteStatus } from '../../../common/enums/quote-status.enum';
import { ProcessingStatus } from '../../../common/enums/processing-status.enum';
import { LedgerEntryType } from '../../../common/enums/ledger-entry-type.enum';
import { LedgerSourceType } from '../../../common/enums/ledger-source-type.enum';
import { OwnerSettlementType, SaleStockSource } from '../../../common/enums/sale-source.enum';
import { round, roundMoney } from '../../../common/utils/area.util';
import { ShopContext } from '../../../common/shop/shop-context';
import { businessMarginOf, lineTotalOf, ownerShareCommission } from '../../sales/sale-calc.util';
import { pricedMeasure } from '../quote-measure';
import { FiscalService } from '../../fiscal/fiscal.service';
import { SettingsService, PRICE_EDIT_SCOPE_DAYS } from '../../settings/settings.service';
import { ServiceCatalogService } from '../../service-catalog/service-catalog.service';
import { discountedLines, keptDiscount, shareDiscount } from '../../service-catalog/service-catalog.util';
import { amountFor, CustomerAccountService } from '../../customers/services/customer-account.service';
import { currencyOf } from '../../../common/money/currency';
import { CustomerLedgerEntry } from '../../customers/entities/customer-ledger-entry.entity';
import { Customer } from '../../customers/entities/customer.entity';
import { SalesService } from '../../sales/sales.service';
import { Sale } from '../../sales/entities/sale.entity';
import { SaleItem } from '../../sales/entities/sale-item.entity';
import { MaterialPlate } from '../../materials/entities/material-plate.entity';
import { ProcessingJob } from '../../processing/entities/processing-job.entity';
import { AuditService } from '../../audit/audit.service';
import { Quote } from '../entities/quote.entity';
import { QuoteItem } from '../entities/quote-item.entity';
import { keepVersion, snapshotQuote } from '../quote-version';
import { settleQuoteTotal, splitTotal, totalVat } from '../quote-total';
import { QuotesService } from './quotes.service';
import { matchQuoteRecords } from '../quote-machine.util';
import { lineMaterialName } from '../../materials/line-name';

export interface RepriceLineInput {
  itemId: string;
  unitPrice: number;
}

export interface RepricePlan {
  quoteId: string;
  quoteNo: string;
  applied: boolean;
  items: { id: string; name: string; oldUnitPrice: number; newUnitPrice: number; oldLineTotal: number; newLineTotal: number }[];
  oldTotal: number;
  newTotal: number;
  discountAmount: number;
  sale: { id: string; oldTotal: number; newTotal: number } | null;
  jobs: { id: string; title: string; status: string; billed: boolean; oldTotal: number; newTotal: number }[];
  /** Carisi değişecek müşteriler (+ borç artar / − azalır). */
  ledger: { customerId: string; name: string; delta: number; currency: string }[];
}

const num = (v: unknown) => Number(v ?? 0) || 0;

/** Toplam fiyatlı teklifin yeni toplamı kalemlere eski paylarıyla dağıtılır. */
function sharePrices(items: QuoteItem[], total: number): Map<string, number> {
  const shares = splitTotal(total, items.map((i) => num(i.lineTotal)));
  return new Map(
    items.map((i, k) => {
      const measure = i.lineKind === QuoteLineKind.SERVICE ? num(i.quantity) : pricedMeasure(i);
      return [i.id, measure > 0 ? round(shares[k] / measure, 6) : 0];
    }),
  );
}

/** Satışın cari kayıtları: alıcının borcu ve sahibin payı. Müşteri kendi malını aldıysa ikisi de aynı carididir, türü ayırır. */
export function saleEntries(entries: CustomerLedgerEntry[], sale: { buyerCustomerId: string; ownerCustomerId?: string | null }) {
  return {
    buyerEntry: entries.find((e) => e.customerId === sale.buyerCustomerId && e.entryType === LedgerEntryType.DEBIT),
    ownerEntry: sale.ownerCustomerId
      ? entries.find((e) => e.customerId === sale.ownerCustomerId && e.entryType === LedgerEntryType.CREDIT)
      : undefined,
  };
}

/**
 * İşin yeni ücreti. Fiyatı değişmeyen işte tamamlanırken pazarlıkla belirlenmiş tutar (hesaplanandan farklı) korunur;
 * fiyatı değişen iş yeni fiyattan hesaplanır.
 */
export function repriceJob(
  job: Pick<ProcessingJob, 'quantityValue' | 'ratePerUnit' | 'extraCost' | 'discountAmount' | 'laborCost' | 'totalCost'>,
  rate: number,
  discount: number,
): { labor: number; disc: number; total: number } {
  const extra = num(job.extraCost);
  const own = exactUnitPrice(job.quantityValue, job.ratePerUnit, job.laborCost);
  const kept = rate === num(job.ratePerUnit) || rate === own;
  const labor = roundMoney(num(job.quantityValue) * (kept ? own : rate));
  if (kept) {
    const computed = roundMoney(labor + extra - num(job.discountAmount));
    if (Math.abs(computed - num(job.totalCost)) > 0.005) {
      return { labor: num(job.laborCost), disc: num(job.discountAmount), total: num(job.totalCost) };
    }
  }
  const disc = roundMoney(Math.min(discount, labor + extra));
  return { labor, disc, total: roundMoney(labor + extra - disc) };
}

/**
 * Onaylı (kabul edilmiş / dönüştürülmüş) teklifte birim fiyat düzeltme. Yalnız ayarlardan
 * açılan 10 dakikalık pencere içinde ve son {@link PRICE_EDIT_SCOPE_DAYS} günde onaylanan
 * tekliflerde. Teklif, satış (alıcı borcu + konsinye sahip payı) ve kuyruk işleri (faturalanmışsa
 * cari hareketi) tek transaction'da güncellenir; stok, tarih ve tahsilatlara dokunulmaz.
 */
@Injectable()
export class QuoteRepriceService {
  constructor(
    private readonly quotes: QuotesService,
    private readonly settings: SettingsService,
    private readonly fiscal: FiscalService,
    private readonly services: ServiceCatalogService,
    private readonly accountService: CustomerAccountService,
    private readonly salesService: SalesService,
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  /** Kaydetmeden önizleme (eski/yeni toplamlar ve cari etkisi). */
  preview(id: string, lines: RepriceLineInput[], totalPrice?: number): Promise<RepricePlan> {
    return this.run(id, lines, false, undefined, totalPrice);
  }

  apply(id: string, lines: RepriceLineInput[], userId?: string, totalPrice?: number): Promise<RepricePlan> {
    return this.quotes.withQuoteLock(id, () => this.run(id, lines, true, userId, totalPrice));
  }

  /** Teklif fiyatı düzeltilebilir mi (pencere açık + kapsam)? Gerekçeyle fırlatır. */
  async assertEditable(quote: Quote): Promise<void> {
    const win = await this.settings.getPriceEditWindow();
    if (!win.open) {
      throw new ForbiddenException(
        'Onaylı teklif fiyat düzeltme kapalı. Ayarlar → "Onaylı teklif fiyat düzeltme" bölümünden 10 dakikalığına açın.',
      );
    }
    if (quote.status !== QuoteStatus.ACCEPTED && quote.status !== QuoteStatus.CONVERTED) {
      throw new BadRequestException('Yalnız onaylanmış (kabul edilmiş / dönüştürülmüş) teklifin fiyatı düzeltilir; taslağı normal düzenleyin.');
    }
    const ref = quote.acceptedAt ?? quote.convertedAt ?? quote.updatedAt;
    const ageMs = ShopContext.now().getTime() - new Date(ref).getTime();
    if (ageMs > PRICE_EDIT_SCOPE_DAYS * 86_400_000) {
      throw new BadRequestException(`Yalnız son ${PRICE_EDIT_SCOPE_DAYS} günde onaylanan tekliflerin fiyatı düzeltilebilir.`);
    }
  }

  private async run(id: string, lines: RepriceLineInput[], apply: boolean, userId?: string, totalPrice?: number): Promise<RepricePlan> {
    const quote = await this.quotes.findOne(id);
    await this.assertEditable(quote);
    if (quote.totalOnly ? !!lines?.length : totalPrice != null) {
      throw new BadRequestException(quote.totalOnly ? 'Toplam fiyatlı teklifte yalnız toplam değiştirilir.' : 'Bu teklif kalem kalem fiyatlı; kalemlerin fiyatını düzeltin.');
    }
    const prices = quote.totalOnly && totalPrice != null ? sharePrices(quote.items, totalPrice) : new Map<string, number>();
    for (const l of lines ?? []) {
      if (!quote.items.some((i) => i.id === l.itemId)) {
        throw new BadRequestException('Kalem bu teklife ait değil.');
      }
      if (!(Number(l.unitPrice) >= 0)) throw new BadRequestException('Birim fiyat 0 veya daha büyük olmalı.');
      prices.set(l.itemId, round(Number(l.unitPrice), 6));
    }

    const plan = await stockTransaction(this.dataSource, async (manager) => {
      const before = snapshotQuote(quote);
      const result = await this.compute(manager, quote, prices, apply);
      if (apply) await keepVersion(manager, quote.id, before, userId);
      return result;
    });

    if (apply && plan.items.some((i) => i.oldUnitPrice !== i.newUnitPrice)) {
      void this.audit.record({
        action: 'quote.reprice',
        entity: 'quotes',
        entityId: quote.id,
        summary: `Onaylı teklif ${quote.quoteNo} fiyatı düzeltildi: ${plan.oldTotal} → ${plan.newTotal}`,
        changes: {
          items: plan.items.filter((i) => i.oldUnitPrice !== i.newUnitPrice),
          saleId: plan.sale?.id ?? null,
          jobs: plan.jobs.map((j) => ({ id: j.id, oldTotal: j.oldTotal, newTotal: j.newTotal })),
          ledger: plan.ledger,
        },
      });
    }
    return plan;
  }

  private async compute(
    manager: EntityManager,
    quote: Quote,
    prices: Map<string, number>,
    apply: boolean,
  ): Promise<RepricePlan> {
    const items = [...quote.items];
    const oldPrice = new Map(items.map((i) => [i.id, num(i.unitPrice)] as const));
    const oldLine = new Map(items.map((i) => [i.id, num(i.lineTotal)] as const));
    const newLine = new Map<string, number>();
    for (const it of items) {
      const p = prices.get(it.id) ?? num(it.unitPrice);
      const changed = p !== num(it.unitPrice);
      newLine.set(
        it.id,
        !changed
          ? num(it.lineTotal)
          : it.lineKind === QuoteLineKind.SERVICE
            ? lineTotalOf(num(it.quantity), p)
            : roundMoney(pricedMeasure(it) * p),
      );
    }

    // ── Teklif toplamları (indirim + KDV teklif kaydındaki kuralla) ──
    const subtotal = roundMoney(items.reduce((s, i) => s + newLine.get(i.id)!, 0));
    // Paket sonradan kapanmış, değişmiş ya da yeni paket açılmış olabilir: müşterinin onayladığı indirim sürer.
    const recorded = { amount: num(quote.discountAmount), label: quote.discountLabel };
    const priced = items.filter((i) => i.lineKind === QuoteLineKind.SERVICE).map((i) => ({ id: i.id, serviceTypeId: i.serviceTypeId, lineTotal: oldLine.get(i.id)! }));
    const members =
      recorded.amount > 0
        ? discountedLines(quote.discountBundleId ? await this.services.bundleTypeIds(quote.discountBundleId) : null, priced, recorded)
        : [];
    const discountAmount = members.length ? keptDiscount(members, members.map((l) => ({ lineTotal: newLine.get(l.id)! })), recorded) : 0;
    const memberIds = new Set(members.map((l) => l.id));
    const inBundle = (i: QuoteItem) => memberIds.has(i.id);
    const vatLines = items.map((it) => ({
      amount: newLine.get(it.id)!,
      vatRate: it.vatRate != null ? num(it.vatRate) : undefined,
      withholdingTenths: it.withholdingTenths || undefined,
      discountable: discountAmount > 0 ? inBundle(it) : true,
    }));
    const vat = quote.totalOnly
      ? await totalVat(vatLines, (l) => this.fiscal.computeVat(quote.vatMode, l, 0, manager))
      : await this.fiscal.computeVat(quote.vatMode, vatLines, discountAmount, manager);
    const total = vat ? vat.grandTotal : roundMoney(subtotal - discountAmount);

    const ledgerDelta = new Map<string, number>();
    const addDelta = (customerId: string | null | undefined, d: number) => {
      if (!customerId || !d) return;
      ledgerDelta.set(customerId, roundMoney((ledgerDelta.get(customerId) ?? 0) + d));
    };
    // Cari farkı hareketin birimindedir: teklifin birimi; eski dövizli kayıtta hesap birimi (TRY).
    const ledger = { currency: currencyOf(quote.currency) };
    const touched = new Set<string>();

    // ── Satış ──
    let salePlan: RepricePlan['sale'] = null;
    if (quote.convertedSaleId) {
      const sale = await manager.findOne(Sale, { where: { id: quote.convertedSaleId }, relations: ['items'] });
      if (sale) {
        salePlan = await this.repriceSale(manager, quote, sale, oldPrice, prices, newLine, apply, addDelta, touched, ledger);
      }
    }

    // ── Kuyruk işleri ──
    const jobs = quote.convertedAt
      ? await manager.find(ProcessingJob, { where: { quoteId: quote.id }, order: { createdAt: 'ASC' }, loadEagerRelations: false })
      : [];
    const jobPlans: RepricePlan['jobs'] = [];
    // İptal edilmiş iş de eşlenir (sonra atlanır): kendi kalemini tutmazsa o kalemin yeni fiyatı aynı tabakadaki başka
    // işe yazılıyordu.
    const alive = (j: ProcessingJob) => j.status !== ProcessingStatus.CANCELLED;
    const matched = matchQuoteRecords(items, [...jobs.filter(alive), ...jobs.filter((j) => !alive(j))], [], false).jobs;
    const serviceLines = items.filter((i) => i.lineKind === QuoteLineKind.SERVICE);
    const shares = shareDiscount(
      serviceLines.filter((l) => discountAmount > 0 && inBundle(l)).map((l) => ({ id: l.id, amount: newLine.get(l.id)! })),
      discountAmount,
    );
    for (const it of items) {
      if (it.lineKind === QuoteLineKind.SALE) continue;
      const job = jobs.find((j) => matched.get(j.id) === it.id);
      if (!job || !alive(job)) continue;
      const rate = prices.get(it.id) ?? num(job.ratePerUnit);
      const { labor, disc, total: newTotal } = repriceJob(
        job,
        rate,
        it.lineKind === QuoteLineKind.SERVICE ? shares.get(it.id) ?? 0 : num(job.discountAmount),
      );
      const oldTotal = num(job.totalCost);
      const newBase = roundMoney(newTotal * (num(job.exchangeRate) || 1));
      const oldBase = num(job.baseTotalCost);
      jobPlans.push({
        id: job.id,
        title: job.title ?? lineMaterialName(it, 'İş'),
        status: job.status,
        billed: job.isBilled,
        oldTotal,
        newTotal,
      });
      if (job.isBilled && !quote.totalOnly) {
        ledger.currency = (await this.accountService.sourceCurrency(manager, LedgerSourceType.PROCESSING, job.id)) ?? ledger.currency;
        addDelta(job.customerId, amountFor(ledger.currency, { amount: newTotal - oldTotal, base: newBase - oldBase }));
      }
      if (apply && (newTotal !== oldTotal || labor !== num(job.laborCost))) {
        await manager.update(ProcessingJob, job.id, {
          ratePerUnit: rate,
          laborCost: labor,
          discountAmount: disc,
          totalCost: newTotal,
          baseTotalCost: newBase,
          priceEditedAt: ShopContext.now(),
        });
        if (job.isBilled && job.customerId) {
          await this.accountService.updateBySource(manager, LedgerSourceType.PROCESSING, job.id, { amount: { amount: newTotal, base: newBase } });
          touched.add(job.customerId);
        }
      }
    }

    if (quote.totalOnly) {
      // Cari tek kayıttır: yazılmışsa toplamla aynı oranda değişir (iptal edilen işin payı yine dışarıda kalır).
      const entry = await manager.findOne(CustomerLedgerEntry, { where: { sourceType: LedgerSourceType.QUOTE, sourceId: quote.id } });
      const old = num(quote.total);
      if (entry) ledger.currency = currencyOf(entry.currency);
      if (entry && old > 0) addDelta(entry.customerId, roundMoney(num(entry.amount) * (total / old) - num(entry.amount)));
    }

    // ── Teklifin kendisi ──
    const changedAny = items.some((i) => (prices.get(i.id) ?? oldPrice.get(i.id)) !== oldPrice.get(i.id));
    if (apply && changedAny) {
      for (const [k, it] of items.entries()) {
        await manager.update(QuoteItem, it.id, {
          unitPrice: prices.get(it.id) ?? num(it.unitPrice),
          lineTotal: newLine.get(it.id)!,
          ...(vat
            ? {
                vatRate: vat.lines[k].vatRate,
                withholdingTenths: vat.lines[k].withholdingTenths,
                netAmount: vat.lines[k].net,
                vatAmount: vat.lines[k].vat,
              }
            : {}),
        });
      }
      await manager.update(Quote, quote.id, {
        subtotal,
        total,
        baseTotal: roundMoney(total * (num(quote.exchangeRate) || 1)),
        discountAmount,
        ...(discountAmount > 0 ? {} : { discountLabel: null, discountBundleId: null }),
        netTotal: vat ? vat.netTotal : 0,
        vatTotal: vat ? vat.vatTotal : 0,
        withholdingTotal: vat ? vat.withholdingTotal : 0,
        priceEditedAt: ShopContext.now(),
      });
      if (quote.totalOnly) await settleQuoteTotal(manager, this.accountService, quote.id);
      for (const c of touched) await this.accountService.recomputeBalances(manager, c);
    }

    const names = ledgerDelta.size
      ? await manager.find(Customer, { where: { id: In([...ledgerDelta.keys()]) }, select: ['id', 'name'] })
      : [];
    return {
      quoteId: quote.id,
      quoteNo: quote.quoteNo,
      applied: apply && changedAny,
      items: items.map((i) => ({
        id: i.id,
        name: lineMaterialName(i, 'Kalem'),
        oldUnitPrice: oldPrice.get(i.id)!,
        newUnitPrice: prices.get(i.id) ?? oldPrice.get(i.id)!,
        oldLineTotal: oldLine.get(i.id)!,
        newLineTotal: newLine.get(i.id)!,
      })),
      oldTotal: num(quote.total),
      newTotal: total,
      discountAmount,
      sale: salePlan,
      jobs: jobPlans,
      ledger: [...ledgerDelta.entries()]
        .filter(([, d]) => d !== 0)
        .map(([customerId, delta]) => ({
          customerId,
          name: names.find((n) => n.id === customerId)?.name ?? '—',
          delta,
          currency: ledger.currency,
        })),
    };
  }

  /** Dönüşen satışı yeni birim fiyatlarla yeniden hesaplar (alıcı borcu + konsinye sahip payı). */
  private async repriceSale(
    manager: EntityManager,
    quote: Quote,
    sale: Sale,
    oldPrice: Map<string, number>,
    prices: Map<string, number>,
    newLine: Map<string, number>,
    apply: boolean,
    addDelta: (customerId: string | null | undefined, d: number) => void,
    touched: Set<string>,
    ledger: { currency: string },
  ): Promise<RepricePlan['sale']> {
    const saleItems = [...(sale.items ?? [])].sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt));
    const matched = matchQuoteRecords(quote.items, [], saleItems, false).saleItems;
    const saleLines = quote.items.filter((i) => i.lineKind === QuoteLineKind.SALE);
    const nextPrice = new Map<string, number>();
    const nextLine = new Map<string, number>();
    const describe: { item: QuoteItem; price: number }[] = [];
    for (const l of saleLines) {
      const si = saleItems.find((s) => matched.get(s.id) === l.id);
      const price = prices.get(l.id) ?? oldPrice.get(l.id)!;
      describe.push({ item: l, price });
      if (!si) continue;
      nextPrice.set(si.id, price);
      nextLine.set(si.id, price === num(si.unitPrice) ? num(si.lineTotal) : newLine.get(l.id)!);
    }
    if (!nextPrice.size) return null;

    const lineOf = (s: SaleItem) => nextLine.get(s.id) ?? num(s.lineTotal);
    const ownerOf = (s: SaleItem) => {
      if (!s.plateId || s.stockSource == null || s.stockSource === SaleStockSource.BUSINESS) return 0;
      if (s.ownerSettlement === OwnerSettlementType.COMMISSION_PERCENT && s.commissionPercent != null) {
        return ownerShareCommission(lineOf(s), num(s.commissionPercent));
      }
      return num(s.ownerAmount);
    };
    const vat = await this.fiscal.computeVat(
      sale.vatMode,
      saleItems.map((s) => ({
        amount: lineOf(s),
        vatRate: s.vatRate != null ? num(s.vatRate) : undefined,
        withholdingTenths: s.withholdingTenths || undefined,
      })),
      0,
      manager,
    );
    const saleTotal = vat ? vat.grandTotal : roundMoney(saleItems.reduce((t, s) => t + lineOf(s), 0));
    const receivable = vat ? vat.payableTotal : saleTotal;
    const ownerAmount = roundMoney(saleItems.reduce((t, s) => t + ownerOf(s), 0));
    const rate = num(sale.exchangeRate) || 1;
    const baseSaleTotal = roundMoney(saleTotal * rate);
    const baseReceivable = roundMoney(receivable * rate);
    const baseOwner = roundMoney(ownerAmount * rate);

    const entries = await manager.find(CustomerLedgerEntry, {
      where: { sourceType: LedgerSourceType.SALE, sourceId: sale.id },
    });
    const { buyerEntry, ownerEntry } = saleEntries(entries, sale);
    ledger.currency = currencyOf((buyerEntry ?? ownerEntry)?.currency ?? sale.currency);
    const receivableIn = amountFor(ledger.currency, { amount: receivable, base: baseReceivable });
    const ownerIn = amountFor(ledger.currency, { amount: ownerAmount, base: baseOwner });
    if (!sale.inTotal) addDelta(sale.buyerCustomerId, roundMoney(receivableIn - num(buyerEntry?.amount)));
    // Sahip payı alacaktır: pay artarsa sahibin bakiyesi (borcu) azalır.
    if (sale.ownerCustomerId) addDelta(sale.ownerCustomerId, -roundMoney(ownerIn - num(ownerEntry?.amount)));

    if (apply) {
      for (const [k, s] of saleItems.entries()) {
        await manager.update(SaleItem, s.id, {
          unitPrice: nextPrice.get(s.id) ?? num(s.unitPrice),
          lineTotal: lineOf(s),
          ownerAmount: ownerOf(s),
          ...(vat
            ? {
                vatRate: vat.lines[k].vatRate,
                withholdingTenths: vat.lines[k].withholdingTenths,
                netAmount: vat.lines[k].net,
                vatAmount: vat.lines[k].vat,
              }
            : {}),
        });
      }
      await manager.update(Sale, sale.id, {
        saleTotal,
        ownerAmount,
        businessMargin: businessMarginOf(saleTotal, ownerAmount, vat),
        baseSaleTotal,
        baseOwnerAmount: baseOwner,
        netTotal: vat ? vat.netTotal : 0,
        vatTotal: vat ? vat.vatTotal : 0,
        withholdingTotal: vat ? vat.withholdingTotal : 0,
      });
      // Ekstre açıklaması yeni birim fiyatlarla yeniden yazılır.
      const plates = await manager.find(MaterialPlate, {
        where: { id: In(saleItems.map((s) => s.plateId).filter((x): x is string => !!x)) },
        relations: ['template', 'template.category'],
      });
      const description = this.salesService.saleDescription(
        describe.map(({ item, price }) => ({
          plateId: item.plateId ?? undefined,
          itemName: item.itemName ?? undefined,
          billingUnit: item.billingUnit ?? undefined,
          billedMeasure: item.billedMeasure != null ? num(item.billedMeasure) : undefined,
          quantity: num(item.quantity),
          unitPrice: price,
          widthMm: item.widthMm != null ? num(item.widthMm) : undefined,
          heightMm: item.heightMm != null ? num(item.heightMm) : undefined,
          description: item.description ?? undefined,
        })) as never,
        new Map(plates.map((p) => [p.id, p] as const)),
        sale.currency,
        sale.note ?? undefined,
      );
      if (buyerEntry) {
        buyerEntry.amount = receivableIn;
        buyerEntry.description = `${description} · fiyat düzeltildi`;
        await manager.save(buyerEntry);
        touched.add(sale.buyerCustomerId);
      }
      if (sale.ownerCustomerId) {
        if (ownerEntry && ownerIn > 0) {
          ownerEntry.amount = ownerIn;
          await manager.save(ownerEntry);
        } else if (ownerEntry) {
          await manager.remove(ownerEntry);
        } else if (ownerIn > 0) {
          await this.accountService.applyCredit(manager, {
            customerId: sale.ownerCustomerId,
            amount: ownerIn,
            currency: ledger.currency,
            sourceType: LedgerSourceType.SALE,
            sourceId: sale.id,
            description: `Malzeme satış payı (Satış #${sale.id.slice(0, 8)})`,
            occurredAt: sale.saleDate,
          });
        }
        touched.add(sale.ownerCustomerId);
      }
    }
    return { id: sale.id, oldTotal: num(sale.saleTotal), newTotal: saleTotal };
  }
}
