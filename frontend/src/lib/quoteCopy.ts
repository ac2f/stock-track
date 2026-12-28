import type { ServiceCatalog } from '../api/services.api';
import type { Plate, QuoteItem, QuoteItemInput } from '../types';

/** Kopyalanan kalemin arayüz notu (gönderilmez): eski teklifteki adı ve malzemesi/hizmeti bugün yoksa işareti. */
export interface CopiedLine {
  name: string;
  missing?: boolean;
}

type CopyLine = QuoteItemInput & {
  ownerCustomerId?: string;
  ownerFilterId?: string;
  ownerMode?: 'auto' | 'business' | 'customer';
  freeWork?: boolean;
  material?: { addedAt?: string };
  copied?: CopiedLine;
};

/**
 * Eski teklifin kalemleri yeni teklifin formuna: ölçü, adet ve fiyat aynen kalır. Kalem tarihi gelmez (yeni iş bugünündür),
 * malzemenin sahibi bugünkü stoktan okunur. Stokta kalmayan malzemenin, katalogdan kalkan hizmetin yeri boş gelir ki
 * yenisi seçilsin; ölçüsü ve fiyatı durur.
 */
export function copyQuoteLines<T extends CopyLine>(
  forms: T[],
  items: Pick<QuoteItem, 'displayName' | 'itemName'>[],
  plates: Map<string, Plate>,
  ownerOf: (p?: Plate) => string | undefined,
  catalog: ServiceCatalog,
): T[] {
  const types = new Map(catalog.groups.flatMap((g) => g.types).map((t) => [t.id, t] as const));
  return forms.map((f, i) => {
    const name = items[i]?.displayName || items[i]?.itemName || f.itemName || 'Malzeme';
    const line: T = { ...f, itemDate: undefined, copied: { name } };
    if (line.material) line.material = { ...line.material, addedAt: undefined };
    if (f.lineKind === 'service') {
      const type = f.serviceTypeId ? types.get(f.serviceTypeId) : undefined;
      if (!type) return { ...line, serviceTypeId: undefined, serviceTierId: undefined, itemName: undefined, copied: { name, missing: true } };
      // Kaldırılmış kademe: sunucu ölçüye uyanı bulur.
      return type.tiers.some((t) => t.id === f.serviceTierId) ? line : { ...line, serviceTierId: undefined };
    }
    if (!f.plateId) return line;
    const plate = plates.get(f.plateId);
    const ownerCustomerId = f.lineKind === 'sale' ? ownerOf(plate) : undefined;
    return {
      ...line,
      plateId: plate?.id ?? '',
      material: undefined,
      ownerCustomerId,
      ownerFilterId: undefined,
      ownerMode: 'auto',
      stockSource: f.lineKind === 'sale' ? 'business' : undefined,
      commissionPercent: ownerCustomerId ? f.commissionPercent : undefined,
      copied: { name, missing: !plate },
    };
  });
}

/** Seçilen malzeme, kalemin fiyatlandırma birimiyle satılabilir mi (tabaka adetle de satılır). */
export function unitFits(unit: string | null | undefined, plateUnit: string): boolean {
  return !unit || unit === plateUnit || (plateUnit === 'area' && unit === 'piece');
}

/** Serbest adın sonuna kayıtta eklenmiş eski ebadı ("Pleksi (1000×2000 mm)") ayırır; ebat değişince ikinci kez eklenmesin. */
export function withoutSizeSuffix(name: string, widthMm?: number | null, heightMm?: number | null): string {
  const suffix = ` (${widthMm}×${heightMm} mm)`;
  return widthMm && heightMm && name.endsWith(suffix) ? name.slice(0, -suffix.length) : name;
}
