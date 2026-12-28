import { QuoteLineKind } from '../../common/enums/quote-status.enum';

const num = (v: unknown) => Number(v) || 0;
const same = (a: unknown, b: unknown) => Math.abs(num(a) - num(b)) < 0.0001;
// Kayıtta birim fiyat kuruşa yuvarlıdır, teklif kaleminde gerçek hâliyle (0,125) okunur.
const samePrice = (a: unknown, b: unknown) => Math.abs(num(a) - num(b)) < 0.00501;

export interface MatchItem {
  id: string;
  lineKind: QuoteLineKind;
  plateId?: string | null;
  serviceTypeId?: string | null;
  quantity: number | string;
  unitPrice: number | string;
  lineTotal?: number | string | null;
  widthMm?: number | string | null;
  heightMm?: number | string | null;
}
export interface MatchJob {
  id: string;
  plateId?: string | null;
  serviceTypeId?: string | null;
  quantity: number | string;
  ratePerUnit: number | string;
  /** Faturalanan ölçü (m², metre, saat, adet); birim fiyatla çarpımı kalemin tutarıdır. */
  quantityValue?: number | string | null;
  widthMm?: number | string | null;
  heightMm?: number | string | null;
}
export interface MatchSaleItem {
  id: string;
  plateId?: string | null;
  quantity: number | string;
  unitPrice: number | string;
  lineTotal?: number | string | null;
  widthMm?: number | string | null;
  heightMm?: number | string | null;
}

type Sized = Pick<MatchItem, 'widthMm' | 'heightMm'>;
const sameSize = (a: Sized, b: Sized) => same(a.widthMm, b.widthMm) && same(a.heightMm, b.heightMm);
// Ölçü 4 haneyle saklanır; ölçü × fiyat bu yüzden tutardan `slack` kadar sapabilir.
const sameMoney = (a: unknown, b: unknown, slack = 0) => Math.abs(num(a) - num(b)) < 0.011 + slack;

/**
 * Teklif kaleminin doğurduğu iş / satış kalemi (kayıtlarda kalem kimliği tutulmaz): önce malzeme/hizmet + miktar +
 * fiyat + ebat + tutar birebir tutanlar (aynı tabakadan aynı m² fiyatına iki farklı parça karışmasın), sonra ebat
 * aranmadan, en son (kuyrukta fiyatı/miktarı değişmiş iş) yalnız malzeme/hizmetle eşlenir. `loose` kapalıyken son adım
 * yapılmaz.
 * Sonuç: kaydın kimliği → teklif kaleminin kimliği.
 */
export function matchQuoteRecords(
  items: MatchItem[],
  jobs: MatchJob[],
  saleItems: MatchSaleItem[],
  loose = true,
): { jobs: Map<string, string>; saleItems: Map<string, string> } {
  const out = { jobs: new Map<string, string>(), saleItems: new Map<string, string>() };
  const done = new Set<string>();
  for (const step of loose ? ['exact', 'price', 'any'] : ['exact', 'price']) {
    const strict = step !== 'any';
    const exact = step === 'exact';
    for (const it of items) {
      if (done.has(it.id)) continue;
      if (it.lineKind === QuoteLineKind.SALE) {
        const hit = saleItems.find(
          (s) =>
            !out.saleItems.has(s.id) &&
            (s.plateId ?? null) === (it.plateId ?? null) &&
            (!strict || (same(s.quantity, it.quantity) && samePrice(s.unitPrice, it.unitPrice))) &&
            (!exact || (sameSize(s, it) && sameMoney(s.lineTotal, it.lineTotal))),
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
            : it.plateId
              ? j.plateId === it.plateId
              : !j.plateId && !j.serviceTypeId) && // (müşteri talebinden açılan malzemesiz iş)
          (!strict || (same(j.quantity, it.quantity) && samePrice(j.ratePerUnit, it.unitPrice))) &&
          (!exact || (sameSize(j, it) && sameMoney(num(j.quantityValue) * num(it.unitPrice), it.lineTotal, num(j.ratePerUnit) * 0.0001))),
      );
      if (hit) {
        out.jobs.set(hit.id, it.id);
        done.add(it.id);
      }
    }
  }
  return out;
}
