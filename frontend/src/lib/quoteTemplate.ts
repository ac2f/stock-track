import type { Plate, QuoteItemInput } from '../types';

/** Form kaleminin şablonla ilgili arayüz alanları. */
export type TemplateLine = QuoteItemInput & {
  ownerCustomerId?: string;
  adhoc?: boolean;
  adhocTemplateId?: string;
  freeWork?: boolean;
  /** Satırın ekrandaki hâli; şablona yazılmaz. */
  open?: boolean;
  heldKey?: string;
};

/** Şablona yazılacak kalemler: bekleyen yeni malzeme tarifi ve tarih girmez, stoksuz kalemin ürün türü girer. */
export function linesToTemplate(items: TemplateLine[]): Partial<QuoteItemInput>[] {
  return items.map(({ itemDate: _d, newMaterial: _m, adhocTemplateId, open: _o, heldKey: _h, ...rest }) => ({
    ...rest,
    templateId: rest.adhoc ? adhocTemplateId : undefined,
  }));
}

/**
 * Şablondaki kalemler forma: malzeme bugünkü hâliyle alınır (sahibi değişmiş olabilir), stokta kalmayan malzemenin
 * yeri boş gelir ki yenisi seçilsin. `missing`: malzemesi bulunamayan kalem sayısı.
 */
export function linesFromTemplate(
  items: QuoteItemInput[],
  plates: Map<string, Plate>,
  ownerOf: (p?: Plate) => string | undefined,
): { lines: TemplateLine[]; missing: number } {
  let missing = 0;
  const lines = items.map((x): TemplateLine => {
    const plate = x.plateId ? plates.get(x.plateId) : undefined;
    if (x.plateId && !plate) missing++;
    const free = !x.plateId;
    return {
      ...x,
      quantity: Number(x.quantity ?? 1),
      unitPrice: Number(x.unitPrice ?? 0),
      plateId: plate?.id ?? (x.lineKind === 'service' ? undefined : ''),
      stockSource: x.lineKind === 'sale' && !free ? 'business' : undefined,
      ownerCustomerId: x.lineKind === 'sale' ? ownerOf(plate) : undefined,
      // Plakasız satış kalemi şablonda serbest (stoksuz) kalemdir.
      adhoc: x.lineKind === 'sale' && free,
      adhocTemplateId: free ? x.templateId ?? undefined : undefined,
      freeWork: x.lineKind === 'processing' && free && !!x.itemName?.trim(),
    };
  });
  return { lines, missing };
}

/** Tek tek okunan malzemeye liste yanıtındaki sahiplik alanlarını ekler (işletmenin miktarı ve malı olan müşteriler). */
export function withOwners(plate: Plate, levels: { ownerCustomerId?: string | null; quantity: number | string }[]): Plate {
  const own = levels.filter((l) => !l.ownerCustomerId).reduce((s, l) => s + Number(l.quantity), 0);
  const ownerCustomerIds = [...new Set(levels.filter((l) => l.ownerCustomerId && Number(l.quantity) > 0).map((l) => l.ownerCustomerId!))];
  return { ...plate, quantityInStock: own, ownerCustomerIds };
}
