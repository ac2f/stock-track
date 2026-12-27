import { roundMoney } from '../../../common/utils/area.util';

/** Tabakadan yapılmış, hâlâ geçerli bir kesim (satış kalemi ya da iş). */
export interface SheetCut {
  id: string;
  plateId: string;
  /** Kesimin stoktan düştüğü an. */
  at: Date;
  /** Kesimde düşen eksen (mm): giyotin kuralı ya eni ya boyu düşürür. */
  widthMm: number;
  heightMm: number;
}

/** Tabakanın bugünkü ebadı (tükendiyse düşen eksen 0). */
export interface SheetNow {
  id: string;
  widthMm: number;
  heightMm: number;
}

const m2 = (w: number, h: number) => (Math.max(0, w) / 1000) * (Math.max(0, h) / 1000);

/**
 * Her kesimde tabakadan düşen alan (m²) ve tabakanın ilk alanı. Kayıtta yalnız düşen eksen durur; alan,
 * tabakanın O ANKİ öteki kenarına bağlıdır. O yüzden bugünkü ebattan başlanıp kesimler sondan başa geri
 * eklenir. Tabakanın ebadı sonradan elle değiştirildiyse sonuç yaklaşıktır.
 */
export function replayCuts(plates: SheetNow[], cuts: SheetCut[]): { removed: Map<string, number>; startM2: Map<string, number> } {
  const byPlate = new Map<string, SheetCut[]>();
  for (const c of cuts) byPlate.set(c.plateId, [...(byPlate.get(c.plateId) ?? []), c]);
  const removed = new Map<string, number>();
  const startM2 = new Map<string, number>();
  for (const p of plates) {
    let { widthMm: w, heightMm: h } = p;
    const newestFirst = (byPlate.get(p.id) ?? []).sort((a, b) => b.at.getTime() - a.at.getTime() || (a.id < b.id ? 1 : -1));
    for (const c of newestFirst) {
      const after = m2(w, h);
      w += c.widthMm;
      h += c.heightMm;
      removed.set(c.id, m2(w, h) - after);
    }
    startM2.set(p.id, m2(w, h));
  }
  return { removed, startM2 };
}

export interface WasteFigures {
  /** Stoktan düşen (m²). */
  removedM2: number;
  /** Satılan ya da işlenen (m²). */
  usedM2: number;
  /** İş bitirilirken stoğa geri eklenen kalan parçalar (m²). */
  offcutM2: number;
  /** Boşa giden (m²) = düşen − kullanılan − geri eklenen. */
  wasteM2: number;
}

/** Bir kesimin dökümü. Kullanılan ve geri eklenen, düşenden çok yazılamaz: fire eksiye inmez. */
export function splitCut(removedM2: number, usedM2: number | null, offcutM2: number): WasteFigures {
  // Kullanılan ebat bilinmiyorsa (ebatsız iş) fire de bilinmez: tamamı kullanılmış sayılır.
  const used = usedM2 == null ? removedM2 : Math.min(usedM2, removedM2);
  const back = Math.min(Math.max(0, offcutM2), removedM2 - used);
  return { removedM2, usedM2: used, offcutM2: back, wasteM2: removedM2 - used - back };
}

/** Toplanacak bir kesim: dökümü ve tabakanın m² alış fiyatı (bilinmiyorsa null). */
export interface PricedCut extends WasteFigures {
  unitCost: number | null;
}

export interface WasteTotals extends WasteFigures {
  /** Düşen alanın yüzde kaçı boşa gitti. */
  wastePct: number | null;
  /** Firenin parası (son alış fiyatıyla, baz para). */
  wasteCost: number;
  /** Alış fiyatı bilinmediği için parası hesaplanamayan fire (m²). */
  unknownCostM2: number;
  /** Satış kalemi ve iş sayısı. */
  cuts: number;
}

/** Kesimlerin toplamı. Fire, yuvarlanmış sayıların farkıdır: ekrandaki sayılar birbirini tutar. */
export function sumWaste(cuts: PricedCut[]): WasteTotals {
  const sum = (pick: (c: PricedCut) => number) => roundMoney(cuts.reduce((t, c) => t + pick(c), 0));
  const removedM2 = sum((c) => c.removedM2);
  const usedM2 = sum((c) => c.usedM2);
  const offcutM2 = sum((c) => c.offcutM2);
  const wasteM2 = Math.max(0, roundMoney(removedM2 - usedM2 - offcutM2));
  return {
    removedM2,
    usedM2,
    offcutM2,
    wasteM2,
    wastePct: removedM2 > 0 ? Math.round((wasteM2 / removedM2) * 1000) / 10 : null,
    wasteCost: sum((c) => (c.unitCost == null ? 0 : c.wasteM2 * c.unitCost)),
    unknownCostM2: sum((c) => (c.unitCost == null ? c.wasteM2 : 0)),
    cuts: cuts.length,
  };
}

export interface WasteRanking<T> {
  rows: T[];
  /** Listeye sığmayanlar. */
  moreCount: number;
  moreM2: number;
}

/** En çok fire verenler: önce metrekaresi, eşitse parası büyük olan. Firesi olmayan listeye girmez. */
export function rankWaste<T extends { wasteM2: number; wasteCost: number }>(rows: T[], limit: number): WasteRanking<T> {
  const sorted = rows.filter((r) => r.wasteM2 > 0).sort((a, b) => b.wasteM2 - a.wasteM2 || b.wasteCost - a.wasteCost);
  const rest = sorted.slice(limit);
  return { rows: sorted.slice(0, limit), moreCount: rest.length, moreM2: roundMoney(rest.reduce((t, r) => t + r.wasteM2, 0)) };
}
