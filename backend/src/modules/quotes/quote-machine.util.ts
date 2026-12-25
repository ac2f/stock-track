import { QuoteLineKind } from '../../common/enums/quote-status.enum';

const num = (v: unknown) => Number(v) || 0;
const same = (a: unknown, b: unknown) => Math.abs(num(a) - num(b)) < 0.0001;

export interface MatchItem {
  id: string;
  lineKind: QuoteLineKind;
  plateId?: string | null;
  serviceTypeId?: string | null;
  quantity: number | string;
  unitPrice: number | string;
}
export interface MatchJob {
  id: string;
  plateId?: string | null;
  serviceTypeId?: string | null;
  quantity: number | string;
  ratePerUnit: number | string;
}
export interface MatchSaleItem {
  id: string;
  plateId?: string | null;
  quantity: number | string;
  unitPrice: number | string;
}

/**
 * Teklif kaleminin doğurduğu iş / satış kalemi (kayıtlarda kalem kimliği tutulmaz): önce malzeme/hizmet + miktar +
 * fiyat birebir tutanlar eşlenir, kalanlar (kuyrukta fiyatı/miktarı değişmiş iş) yalnız malzeme/hizmetle eşlenir.
 * Sonuç: kaydın kimliği → teklif kaleminin kimliği.
 */
export function matchQuoteRecords(
  items: MatchItem[],
  jobs: MatchJob[],
  saleItems: MatchSaleItem[],
): { jobs: Map<string, string>; saleItems: Map<string, string> } {
  const out = { jobs: new Map<string, string>(), saleItems: new Map<string, string>() };
  const done = new Set<string>();
  for (const strict of [true, false]) {
    for (const it of items) {
      if (done.has(it.id)) continue;
      if (it.lineKind === QuoteLineKind.SALE) {
        const hit = saleItems.find(
          (s) =>
            !out.saleItems.has(s.id) &&
            (s.plateId ?? null) === (it.plateId ?? null) &&
            (!strict || (same(s.quantity, it.quantity) && same(s.unitPrice, it.unitPrice))),
        );
        if (hit) {
          out.saleItems.set(hit.id, it.id);
          done.add(it.id);
        }
        continue;
      }
      const hit = jobs.find(
        (j) =>
          !out.jobs.has(j.id) &&
          (it.lineKind === QuoteLineKind.SERVICE
            ? !j.plateId && (j.serviceTypeId ?? null) === (it.serviceTypeId ?? null)
            : !!j.plateId && j.plateId === it.plateId) &&
          (!strict || (same(j.quantity, it.quantity) && same(j.ratePerUnit, it.unitPrice))),
      );
      if (hit) {
        out.jobs.set(hit.id, it.id);
        done.add(it.id);
      }
    }
  }
  return out;
}
