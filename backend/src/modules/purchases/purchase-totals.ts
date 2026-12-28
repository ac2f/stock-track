import { exactUnitPrice } from '../../common/utils/unit-price';
import { computeVatDocument } from '../../common/money/vat-calc';
import { roundMoney } from '../../common/utils/area.util';
import { PurchaseOrderItem } from './entities/purchase-order-item.entity';
import { PurchaseOrder } from './entities/purchase-order.entity';

/** Alış kaleminin gerçek birim fiyatı (`exactUnitPrice`). */
export function lineUnitPrice(item: { quantity: unknown; unitPrice: unknown; lineTotal: unknown }): number {
  return exactUnitPrice(item.quantity, item.unitPrice, item.lineTotal);
}

/** `lineUnitPrice` ile aynı kural, sorgu içinde. `i`: purchase_order_items takma adı. */
export const lineUnitPriceSql = (i: string) =>
  `CASE WHEN ${i}.quantity > 0 AND round(${i}.quantity * ${i}.unit_price, 2) <> ${i}.line_total
              AND abs(${i}.line_total / ${i}.quantity - ${i}.unit_price) < 0.00501
         THEN round(${i}.line_total / ${i}.quantity, 6) ELSE ${i}.unit_price END`;

/**
 * Alımın toplamlarını kalemlerinden yeniden yazar. Belge kendi KDV biçimini ve oranlarını korur
 * (işletme ayarı sonradan değişmiş olabilir).
 */
export function applyPurchaseTotals(order: PurchaseOrder, items: PurchaseOrderItem[]): void {
  if (order.vatMode !== 'included' && order.vatMode !== 'excluded') {
    order.totalAmount = roundMoney(items.reduce((s, i) => s + Number(i.lineTotal), 0));
    return;
  }
  const vat = computeVatDocument(
    order.vatMode,
    items.map((i) => ({
      amount: Number(i.lineTotal),
      vatRate: Number(i.vatRate ?? 0),
      withholdingTenths: Number(i.withholdingTenths ?? 0),
    })),
    0,
  );
  items.forEach((i, k) => {
    i.netAmount = vat.lines[k].net;
    i.vatAmount = vat.lines[k].vat;
  });
  order.netTotal = vat.netTotal;
  order.vatTotal = vat.vatTotal;
  order.withholdingTotal = vat.withholdingTotal;
  order.totalAmount = vat.grandTotal;
}
