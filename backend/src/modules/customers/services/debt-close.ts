import { ConflictException } from '@nestjs/common';
import { ShopContext } from '../../../common/shop/shop-context';
import { roundMoney } from '../../../common/utils/area.util';

const tl = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Borç kapatmada silinecek fark: artı → indirim, eksi → fazla ödeme düzeltmesi. Kişi indirimi EKRANDA GÖRDÜĞÜ borca göre
 * onaylar (`seen`). Borç bu arada değiştiyse yeni borç da sessizce silinirdi; bu yüzden işlem reddedilir ve yeni bakiye
 * söylenir. Yerel sunucudan ya da çevrimdışı ekrandan sonradan gelen işlemde para çoktan alınmıştır: reddedilmez, yalnız onaylanan fark yazılır,
 * sonradan doğan borç ya da alacak durur. Bakiye değişmediyse null: bakiye eskisi gibi tam sıfırlanır.
 */
export function closingDifference(balance: number, credit: number, seen?: number | null, offline = false): number | null {
  if (seen == null || Math.abs(balance - seen) < 0.005) return null;
  if (!offline && !ShopContext.current()?.sync?.replay) {
    throw new ConflictException(
      `Müşterinin bakiyesi bu arada değişti (şimdi ${tl.format(balance)}). Hiçbir şey kaydedilmedi; yeni bakiyeyi görüp yeniden deneyin.`,
    );
  }
  const rest = roundMoney(balance - credit);
  const agreed = roundMoney(seen - credit);
  return agreed >= 0 ? Math.min(agreed, Math.max(0, rest)) : Math.max(agreed, Math.min(0, rest));
}
