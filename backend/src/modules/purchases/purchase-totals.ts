import { computeVatDocument } from '../../common/money/vat-calc';
import { roundMoney } from '../../common/utils/area.util';
import { PurchaseOrderItem } from './entities/purchase-order-item.entity';
import { PurchaseOrder } from './entities/purchase-order.entity';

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
