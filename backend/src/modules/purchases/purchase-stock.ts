/** Alımla gelen malın bugünkü durumu: ne kadarı hâlâ dokunulmadan stokta, kalanı nerede kullanıldı. */

/** Alımın açtığı bir tabakanın bugünkü hali. */
export interface SheetState {
  id: string;
  sku: string | null;
  templateId: string;
  widthMm: number;
  heightMm: number;
  /** Tabakanın katalog ebadı (alışta ölçü yazılmadıysa ilk ebat budur). */
  sizeWidthMm: number | null;
  sizeHeightMm: number | null;
  quantity: number;
  deleted: boolean;
  sold: boolean;
  job: boolean;
  quoted: boolean;
}

export interface SheetLine {
  id: string;
  plateId: string;
  templateId?: string | null;
  quantity: number;
  widthMm?: number | null;
  heightMm?: number | null;
}

/**
 * Tabakaları alış satırlarına dağıtır. Tabakalar satır satır, ardışık stok koduyla açılır ve satır kendi
 * ilk tabakasını gösterir; sonradan eklenenler aynı türün eksik satırına gider.
 */
export function assignSheets(lines: SheetLine[], sheets: SheetState[]): Map<string, SheetState[]> {
  const out = new Map<string, SheetState[]>(lines.map((l) => [l.id, []]));
  const sorted = [...sheets].sort((a, b) => (a.sku ?? '').localeCompare(b.sku ?? '', 'en', { numeric: true }));
  const room = (l: SheetLine) => out.get(l.id)!.length < l.quantity;
  const rest: SheetState[] = [];
  let current: SheetLine | undefined;
  for (const s of sorted) {
    current = lines.find((l) => l.plateId === s.id) ?? current;
    if (current && current.templateId === s.templateId && room(current)) out.get(current.id)!.push(s);
    else rest.push(s);
  }
  for (const s of rest) {
    const l = lines.find((x) => x.templateId === s.templateId && room(x));
    if (l) out.get(l.id)!.push(s);
  }
  return out;
}

const same = (a: number, b: number) => Math.abs(a - b) < 0.01;

/**
 * Tabaka geri alınamıyorsa nedeni; dokunulmamışsa null. Stok listesinden elle silinmiş ama hiç
 * kullanılmamış tabaka da geri alınabilir (yanlış alımı elle temizlemiş olabilirler).
 */
export function sheetUsed(line: Pick<SheetLine, 'widthMm' | 'heightMm'>, s: SheetState): string | null {
  if (s.sold) return 'satıldı';
  if (s.job) return 'bir işte kullanılıyor';
  const w = Number(line.widthMm ?? s.sizeWidthMm ?? s.widthMm);
  const h = Number(line.heightMm ?? s.sizeHeightMm ?? s.heightMm);
  if (s.widthMm <= 0 || s.heightMm <= 0) return 'tükendi';
  if (!same(s.widthMm, w) || !same(s.heightMm, h)) return `kesildi, kalan ${s.widthMm}×${s.heightMm} mm`;
  if (!same(s.quantity, 1)) return 'işletme stoğunda değil';
  if (s.quoted) return 'açık bir teklifte';
  return null;
}
