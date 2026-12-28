import { trClockOf } from '../../common/utils/tr-day.util';

/**
 * Müşteri malı dökümü (docs/REHBER.md § 4.2): bir müşterinin sizdeki malzemesinden ne geldi, hangi işte ne kadar
 * düştü, ne kaldı. Burada veritabanı yoktur: okunan satırlardan saf hesap.
 *
 * İptal edilen iş görünmez: tabakanın kısmi kesiminde geri alma harekete yazılmaz, bu yüzden kesim miktarı hareketin
 * notundan değil iş/satış kaydının `consumed_*` alanlarından okunur (geri alınınca boşalır). Kalan, bugünkü değerden
 * GERİYE doğru yürünerek bulunur: son satırın kalanı her zaman stoktaki gerçek miktardır.
 */
export interface OwnedPlate {
  id: string;
  name: string;
  isSheet: boolean;
  unit: string;
  widthMm: number;
  heightMm: number;
  /** Bu müşteriye ait, bugün elde duran miktar (bütün depolar). */
  quantity: number;
  /** Elle girilen geliş günü (YYYY-MM-DD). */
  addedAt: string | null;
  /** Listeden elle silindiyse zamanı. */
  deletedAt: Date | null;
  /** Seviyelerinde yalnız bu müşteri mi var (hareketi olmayan eski kesimler ona yazılır). */
  soleOwner: boolean;
}

export interface OwnedMovement {
  plateId: string;
  at: Date;
  mine: boolean;
  type: string;
  quantity: number;
  refType: string | null;
  refId: string | null;
}

/**
 * Kısmi kesimin 0 miktarlı satırı, devredilmiş tabakada eski sahibin boş seviyesine yazılabiliyordu. Tabaka tektir:
 * kesim, o anda tabakayı elinde tutanındır (satırlar zaman sırasında gelir). Kimde olduğu belirsizse kayıttaki kalır.
 */
export function cutsToHolder(moves: OwnedMovement[]): OwnedMovement[] {
  const held = new Map<string, { mine: number; others: number }>();
  return moves.map((m) => {
    const h = held.get(m.plateId) ?? { mine: 0, others: 0 };
    held.set(m.plateId, h);
    if (m.quantity) {
      h[m.mine ? 'mine' : 'others'] += m.quantity;
      return m;
    }
    if (h.mine > 0 === h.others > 0) return m;
    return { ...m, mine: h.mine > 0 };
  });
}

/** Bir iş ya da satışın tabakadan düşürdüğü eksen; `at` hareketi olmayan eski kayıt için. */
export interface SheetUse {
  plateId: string;
  refType: string;
  refId: string;
  at: Date;
  widthMm: number;
  heightMm: number;
}

export interface OwnerEntry {
  plateIds: string[];
  name: string;
  at: Date;
  /** Ekranda yazılacak gün (elle girilen geliş günü); boşsa `at`. */
  day: string | null;
  type: string;
  refType: string | null;
  refId: string | null;
  isSheet: boolean;
  unit: string;
  /** İşaretli: gelen +, giden −. Kısmi kesimde 0. */
  quantity: number;
  cutWidthMm: number;
  cutHeightMm: number;
  /** Bu hareketten sonra kalan (tabakada ebat, ötekilerde miktar). Biten malda 0. */
  leftQuantity: number;
  leftWidthMm: number;
  leftHeightMm: number;
}

export interface OwnerStock {
  plateIds: string[];
  name: string;
  isSheet: boolean;
  unit: string;
  widthMm: number;
  heightMm: number;
  quantity: number;
}

interface Step {
  at: Date;
  type: string;
  refType: string | null;
  refId: string | null;
  quantity: number;
  cutW: number;
  cutH: number;
  mine: boolean;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Bir kalemin adımları, eskiden yeniye: aynı belgenin hareketleri tek adımdır, geri alınmış olan düşer. */
function stepsOf(plate: OwnedPlate, movements: OwnedMovement[], uses: SheetUse[]): Step[] {
  const byRef = new Map<string, Step>();
  const steps: Step[] = [];
  for (const m of movements) {
    const key = m.refId ? `${m.refType}:${m.refId}` : '';
    let s = key ? byRef.get(key) : undefined;
    if (!s) {
      s = { at: m.at, type: m.type, refType: m.refType, refId: m.refId, quantity: 0, cutW: 0, cutH: 0, mine: false };
      steps.push(s);
      if (key) byRef.set(key, s);
    }
    // Miktar yalnız müşterinin payı; geri alma satırı adımın türünü ve gününü değiştirmez.
    if (m.mine) {
      s.quantity = round2(s.quantity + m.quantity);
      s.mine = true;
    }
    if (m.type !== 'return') {
      s.type = m.type;
      s.at = m.at;
    }
  }
  for (const u of uses) {
    const key = `${u.refType}:${u.refId}`;
    let s = byRef.get(key);
    if (!s) {
      const type = u.refType === 'sale' ? 'sale' : 'processing';
      s = { at: u.at, type, refType: u.refType, refId: u.refId, quantity: 0, cutW: 0, cutH: 0, mine: plate.soleOwner };
      steps.push(s);
      byRef.set(key, s);
    }
    s.cutW = round2(s.cutW + u.widthMm);
    s.cutH = round2(s.cutH + u.heightMm);
  }
  if (plate.deletedAt && plate.quantity) {
    steps.push({ at: plate.deletedAt, type: 'depletion', refType: null, refId: null, quantity: -plate.quantity, cutW: 0, cutH: 0, mine: true });
  }
  return steps.filter((s) => s.quantity || s.cutW || s.cutH).sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** Sıradaki yeri: geliş günü elle daha eski girildiyse o günün başı (Türkiye), yoksa hareketin anı. */
const orderOf = (e: OwnerEntry): number =>
  e.day && e.day < trClockOf(e.at).day ? Date.parse(`${e.day}T00:00:00+03:00`) : e.at.getTime();

export function ownerMaterials(
  plates: OwnedPlate[],
  movements: OwnedMovement[],
  uses: SheetUse[],
): { remaining: OwnerStock[]; entries: OwnerEntry[] } {
  const group = <T extends { plateId: string }>(rows: T[]) => {
    const map = new Map<string, T[]>();
    for (const r of rows) map.set(r.plateId, [...(map.get(r.plateId) ?? []), r]);
    return map;
  };
  const movesOf = group(movements);
  const usesOf = group(uses);
  const entries: OwnerEntry[] = [];
  const remaining = new Map<string, OwnerStock>();

  for (const p of plates) {
    const quantity = p.deletedAt ? 0 : p.quantity;
    if (quantity) {
      const key = p.isSheet ? `${p.name}|${p.widthMm}|${p.heightMm}` : p.id;
      const row = remaining.get(key);
      if (row) {
        row.plateIds.push(p.id);
        row.quantity = round2(row.quantity + quantity);
      } else {
        remaining.set(key, { plateIds: [p.id], name: p.name, isSheet: p.isSheet, unit: p.unit, widthMm: p.widthMm, heightMm: p.heightMm, quantity });
      }
    }
    let left = quantity;
    let w = p.widthMm;
    let h = p.heightMm;
    for (const s of stepsOf(p, movesOf.get(p.id) ?? [], p.isSheet ? (usesOf.get(p.id) ?? []) : []).reverse()) {
      if (s.mine) {
        entries.push({
          plateIds: [p.id],
          name: p.name,
          at: s.at,
          day: s.type === 'initial' && !s.refId ? p.addedAt : null,
          type: s.type,
          refType: s.refType,
          refId: s.refId,
          isSheet: p.isSheet,
          unit: p.unit,
          quantity: s.quantity,
          cutWidthMm: s.cutW,
          cutHeightMm: s.cutH,
          leftQuantity: left,
          leftWidthMm: w,
          leftHeightMm: h,
        });
      }
      left = round2(left - s.quantity);
      w = round2(w + s.cutW);
      h = round2(h + s.cutH);
    }
  }

  // Aynı gün gelen eş tabakalar tek satır ("5 tabaka geldi"): her tabaka ayrı stok kaydıdır. Eskiden yeniye gezilir:
  // satır ilk gelişin yerinde durur, yoksa gün içindeki kesimler gelişten önce görünür.
  const merged: OwnerEntry[] = [];
  const arrivals = new Map<string, OwnerEntry>();
  for (const e of entries.reverse().sort((a, b) => orderOf(a) - orderOf(b))) {
    const plainIn = e.isSheet && e.quantity > 0 && !e.cutWidthMm && !e.cutHeightMm;
    if (plainIn) {
      const day = e.day ?? trClockOf(e.at).day;
      const key = [e.name, e.type, e.refId, day, e.leftWidthMm, e.leftHeightMm].join('|');
      const same = arrivals.get(key);
      if (same) {
        same.plateIds.push(...e.plateIds);
        same.quantity = round2(same.quantity + e.quantity);
        same.leftQuantity = round2(same.leftQuantity + e.leftQuantity);
        continue;
      }
      arrivals.set(key, e);
    }
    merged.push(e);
  }
  const collate = (a: OwnerStock, b: OwnerStock) => a.name.localeCompare(b.name, 'tr') || b.widthMm * b.heightMm - a.widthMm * a.heightMm;
  return { remaining: [...remaining.values()].sort(collate), entries: merged.reverse() };
}
