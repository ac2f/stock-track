/**
 * Cari ekstresinin GÖRÜNÜMÜ: hareketler gün → teklif/satış grubu → malzeme
 * türü olarak toplanır. Ekran, yazdırılan HTML, PDF ve CSV aynı yapıyı kullanır
 * (tek kaynak), böylece indirilen ekstre ekrandakiyle aynı görünür.
 *
 * Kalem ayrıntıları hareketin kaynağından (satış kalemleri / işleme işi) gelir;
 * kaynağı bulunamayan eski hareketler kayıtlı açıklamalarıyla tek satır kalır
 * (veri kaybı olmaz).
 */
import { unitPriceFormat } from '../../../common/utils/unit-price';
import { DocDetail, maskDetailText } from '../../../common/utils/doc-detail';
import { LedgerSourceType } from '../../../common/enums/ledger-source-type.enum';
import { roundMoney } from '../../../common/utils/area.util';

type Num = number | string | null | undefined;

/** Bir ekstre kalemi (satılan malzeme ya da işleme/hizmet). */
export interface StatementLine {
  kind: 'material' | 'processing' | 'adjust';
  /** Malzeme türü (Pleksi, Kompozit…) — grup başlığı. */
  group: string;
  /** Türden sonra kalan ayrıntı (marka, renk, kalınlık); boş olabilir. */
  detail: string;
  /** İşleme/hizmet adı (Lazer kesim…). */
  title?: string | null;
  /** Kullanılan ebat "1500×1200" (mm). */
  size?: string | null;
  /** Adet (1'den fazlaysa gösterilir). */
  pieces?: number | null;
  /** Faturalanan ölçü ve birimi: 1,8 m² / 3 adet / 30 dk. */
  measure?: number | null;
  unit?: string | null;
  unitPrice?: number | null;
  amount: number;
  currency: string;
  note?: string | null;
}

export interface StatementQuoteRef {
  id: string;
  quoteNo: string;
  total: number;
  currency: string;
}

/** Bir hareketin kaynağından çözülen ayrıntı. */
export interface StatementEntryDetail {
  quote?: StatementQuoteRef | null;
  /** Satış notu ("Teklif TKF-… → satış") vb. — başlıkta küçük yazılır. */
  label?: string | null;
  lines: StatementLine[];
}

export interface StatementMaterialGroup {
  group: string;
  lines: StatementLine[];
}

/** Gün içindeki bir kutu: teklif grubu, teklifsiz satış/işlemeler ya da tek hareket. */
export interface StatementBlock {
  kind: 'quote' | 'sales' | 'entry';
  /** Kutudaki hareketler (kronolojik). */
  entryIds: string[];
  quote?: StatementQuoteRef | null;
  /** Kutudan cariye yazılan borç / alacak (ana para birimi). */
  debit: number;
  credit: number;
  /** Kutudaki son hareketten sonraki bakiye. */
  balanceAfter: number;
  groups: StatementMaterialGroup[];
}

export interface StatementDay {
  /** Türkiye saatine göre gün (YYYY-AA-GG). */
  date: string;
  closingBalance: number;
  debit: number;
  credit: number;
  blocks: StatementBlock[];
}

export interface StatementEntryLike {
  id: string;
  entryType: string;
  sourceType: string;
  amount: Num;
  balanceAfter: Num;
  occurredAt: Date | string;
  description?: string | null;
}

const TZ = 'Europe/Istanbul';
const dayFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Hareketin Türkiye saatine göre günü. */
export function statementDayOf(at: Date | string): string {
  return dayFmt.format(new Date(at));
}

const n = (v: Num): number => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};

/** Kalemleri malzeme türüne göre (ilk görünüş sırasıyla) toplar; işlemeler türün sonunda. */
export function groupLines(lines: StatementLine[]): StatementMaterialGroup[] {
  const map = new Map<string, StatementLine[]>();
  for (const l of lines) {
    const key = l.group || 'Diğer';
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(l);
  }
  const rank = (l: StatementLine) => (l.kind === 'material' ? 0 : l.kind === 'processing' ? 1 : 2);
  return [...map.entries()].map(([group, ls]) => ({
    group,
    lines: ls
      .map((l, i) => ({ l, i }))
      .sort((a, b) => rank(a.l) - rank(b.l) || a.i - b.i)
      .map((x) => x.l),
  }));
}

/**
 * Hareketleri günlere, gün içinde teklif / teklifsiz satış-işleme kutularına,
 * kutu içinde malzeme türüne göre toplar. Ödeme, indirim, açılış, manuel
 * düzeltme ve ayrıntısı olmayan (eski) hareketler kendi tek satırlık kutusunda.
 */
export function buildStatementDays(
  entries: StatementEntryLike[],
  details: Record<string, StatementEntryDetail | undefined>,
): StatementDay[] {
  const days: StatementDay[] = [];
  let day: StatementDay | null = null;
  for (const e of entries) {
    const date = statementDayOf(e.occurredAt);
    if (!day || day.date !== date) {
      day = { date, closingBalance: 0, debit: 0, credit: 0, blocks: [] };
      days.push(day);
    }
    const amount = n(e.amount);
    const debit = e.entryType === 'debit' ? amount : 0;
    const credit = e.entryType === 'credit' ? amount : 0;
    day.debit = roundMoney(day.debit + debit);
    day.credit = roundMoney(day.credit + credit);
    day.closingBalance = roundMoney(n(e.balanceAfter));

    const d = debit > 0 ? details[e.id] : undefined;
    const groupable =
      !!d?.lines.length &&
      (e.sourceType === LedgerSourceType.SALE || e.sourceType === LedgerSourceType.PROCESSING);
    let block: StatementBlock | undefined;
    if (groupable && d!.quote) {
      block = day.blocks.find((b) => b.kind === 'quote' && b.quote?.id === d!.quote!.id);
      if (!block) {
        block = { kind: 'quote', entryIds: [], quote: d!.quote, debit: 0, credit: 0, balanceAfter: 0, groups: [] };
        day.blocks.push(block);
      }
    } else if (groupable) {
      block = day.blocks.find((b) => b.kind === 'sales');
      if (!block) {
        block = { kind: 'sales', entryIds: [], debit: 0, credit: 0, balanceAfter: 0, groups: [] };
        day.blocks.push(block);
      }
    } else {
      block = { kind: 'entry', entryIds: [], debit: 0, credit: 0, balanceAfter: 0, groups: [] };
      day.blocks.push(block);
    }
    block.entryIds.push(e.id);
    block.debit = roundMoney(block.debit + debit);
    block.credit = roundMoney(block.credit + credit);
    block.balanceAfter = roundMoney(n(e.balanceAfter));
    if (groupable) {
      const all = [...block.groups.flatMap((g) => g.lines), ...d!.lines];
      block.groups = groupLines(all);
    }
  }
  return days;
}

// ── Ayrıntı düzeyi ─────────────────────────────────────────────────────

/** Kalemlerden düzeyin göstermediği ölçü ve birim fiyatı çıkarır (adet her düzeyde kalır). */
export function maskDetails(
  details: Record<string, StatementEntryDetail>,
  detail: DocDetail,
): Record<string, StatementEntryDetail> {
  if (detail === 'full') return details;
  const line = (l: StatementLine): StatementLine => ({
    ...l,
    unitPrice: null,
    ...(detail === 'total' && l.unit !== 'adet' ? { measure: null, unit: null } : {}),
  });
  return Object.fromEntries(Object.entries(details).map(([id, d]) => [id, { ...d, lines: d.lines.map(line) }]));
}

/** Satış ve işleme hareketinin kayıtlı açıklaması da düzeye uyar (kayıt değişmez). */
export function maskEntryText(sourceType: string, text: string | null | undefined, detail: DocDetail): string | null {
  if (!text) return null;
  return sourceType === LedgerSourceType.SALE || sourceType === LedgerSourceType.PROCESSING ? maskDetailText(text, detail) : text;
}

// ── Basit görünüm ──────────────────────────────────────────────────────

/** Bir günün özeti: önceki bakiye + iş + diğer − tahsilat − indirim = gün sonu bakiyesi. */
export interface StatementDailyRow {
  date: string;
  /** "Satış ve işleme"; iş yoksa boş. */
  workLabel: string;
  work: number;
  /** "Nakit, Kart"; tahsilat yoksa boş. */
  paidLabel: string;
  paid: number;
  discount: number;
  /** Açılış, elle eklenen borç/alacak, iptal, müşteriye ödeme (borcu artıran +). */
  other: number;
  otherLabel: string;
  balance: number;
}

const OTHER_LABELS: Record<string, string> = {
  [LedgerSourceType.OPENING]: 'Açılış',
  [LedgerSourceType.SALE]: 'Satış iadesi / payı',
  [LedgerSourceType.PROCESSING]: 'İşleme iptali',
  [LedgerSourceType.QUOTE]: 'Teklif',
  [LedgerSourceType.PAYMENT]: 'Müşteriye ödeme',
  [LedgerSourceType.DISCOUNT]: 'Fazla ödeme',
  [LedgerSourceType.MANUAL_ADJUSTMENT]: 'Elle eklenen',
};

/** Cariye borç yazılan iş türleri (gün özetindeki adıyla). */
const WORK_LABELS: Record<string, string> = {
  [LedgerSourceType.SALE]: 'Satış',
  [LedgerSourceType.PROCESSING]: 'İşleme',
  [LedgerSourceType.QUOTE]: 'Teklif',
};

/** "Satış", "Satış ve işleme", "Satış, işleme ve teklif" */
function workLabelOf(kinds: Set<string>): string {
  const names = Object.keys(WORK_LABELS).filter((k) => kinds.has(k)).map((k, i) => (i ? WORK_LABELS[k].replace('İ', 'i').toLowerCase() : WORK_LABELS[k]));
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} ve ${names[names.length - 1]}` : names[0] ?? '';
}

export function buildDailyRows(entries: StatementEntryLike[]): StatementDailyRow[] {
  const rows: (StatementDailyRow & { kinds: Set<string>; methods: Set<string>; others: Set<string> })[] = [];
  for (const e of entries) {
    const date = statementDayOf(e.occurredAt);
    let r = rows[rows.length - 1];
    if (!r || r.date !== date) {
      r = { date, workLabel: '', work: 0, paidLabel: '', paid: 0, discount: 0, other: 0, otherLabel: '', balance: 0, kinds: new Set(), methods: new Set(), others: new Set() };
      rows.push(r);
    }
    const amount = n(e.amount);
    const debit = e.entryType === 'debit';
    const type = e.sourceType as LedgerSourceType;
    if (debit && WORK_LABELS[type]) {
      r.work = roundMoney(r.work + amount);
      r.kinds.add(type);
    } else if (!debit && type === LedgerSourceType.PAYMENT) {
      r.paid = roundMoney(r.paid + amount);
      // Kayıtlı açıklama kanalla başlar: "Nakit tahsilat", "Kart (POS) tahsilat".
      const method = /^(.{2,40}?) tahsilat/.exec(e.description ?? '')?.[1];
      r.methods.add(method ?? 'Tahsilat');
    } else if (!debit && type === LedgerSourceType.DISCOUNT) {
      r.discount = roundMoney(r.discount + amount);
    } else {
      r.other = roundMoney(r.other + (debit ? amount : -amount));
      r.others.add(OTHER_LABELS[type] ?? 'Diğer');
    }
    r.balance = roundMoney(n(e.balanceAfter));
  }
  return rows.map(({ kinds, methods, others, ...r }) => ({
    ...r,
    workLabel: workLabelOf(kinds),
    paidLabel: [...methods].join(', '),
    otherLabel: [...others].join(', '),
  }));
}

export interface DailyTable {
  headers: string[];
  rows: { cells: string[]; amounts: (number | null)[] }[];
}

/** Basit görünümün tablosu (PDF, yazdırma, CSV): İndirim ve Diğer sütunları yalnız varsa çıkar. */
export function dailyTable(s: { daily: StatementDailyRow[]; hasEarlier: boolean; openingBalance: number }): DailyTable {
  const discount = s.daily.some((r) => r.discount);
  const other = s.daily.some((r) => r.other);
  const z = (v: number) => v || null;
  const line = (day: string, text: string, r?: StatementDailyRow, balance = r?.balance ?? 0) => ({
    cells: [day, text],
    amounts: [z(r?.work ?? 0), z(r?.paid ?? 0), ...(discount ? [z(r?.discount ?? 0)] : []), ...(other ? [z(r?.other ?? 0)] : []), balance],
  });
  return {
    headers: ['Gün', 'Açıklama', 'Yapılan iş', 'Tahsilat', ...(discount ? ['İndirim'] : []), ...(other ? ['Diğer'] : []), 'Bakiye'],
    rows: [
      ...(s.hasEarlier ? [line('', 'Devir (önceki dönemden bakiye)', undefined, s.openingBalance)] : []),
      ...s.daily.map((r) => line(dayLabel(r.date), [r.workLabel, r.paidLabel, r.discount ? 'İndirim' : '', r.otherLabel].filter(Boolean).join(' · '), r)),
    ],
  };
}

// ── Yazdırma / PDF / CSV için düz satırlar ─────────────────────────────

export type StatementRowStyle = 'opening' | 'day' | 'block' | 'group' | 'line' | 'sub' | 'entry';

/** Kalemin ne olduğu: belgede ayrı, renkli sütunda yazılır. */
export type StatementRowTag = 'Malzeme' | 'İşleme';

export interface StatementFlatRow {
  style: StatementRowStyle;
  tag?: StatementRowTag;
  text: string;
  /** Kalem tutarı (yalnız kalem satırlarında). */
  lineAmount: number | null;
  debit: number | null;
  credit: number | null;
  balance: number | null;
  /** CSV için: gün, teklif no, malzeme türü. */
  date: string;
  quoteNo: string;
  group: string;
}

/** Miktar dört haneye kadar: küçük parçada 0,0165 m² "0,02" görünürse ölçü × fiyat tutara çıkmaz. */
const qty = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 4 });
const money2 = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const WEEKDAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

/** "2026-12-12" → "12.12.2026 Cumartesi" */
export function dayLabel(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const wd = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}.${y} ${wd}`;
}

/** Kalemin tek satırlık okunur metni: "Malzeme: Beyaz 3 mm · 1500×1200 mm · 2 adet · 1,8 m² × 2.400,00". */
export function lineText(l: StatementLine, baseCurrency?: string): string {
  const cur = baseCurrency && l.currency && l.currency !== baseCurrency ? ` ${l.currency}` : '';
  const head =
    l.kind === 'processing'
      ? l.title && l.title !== 'İşleme'
        ? `İşleme: ${l.title}`
        : 'İşleme'
      : l.kind === 'adjust'
        ? (l.title ?? 'Fark')
        : `Malzeme: ${l.detail || l.group}`;
  const measure =
    l.measure != null && l.unit
      ? `${qty.format(l.measure)} ${l.unit}${l.unitPrice != null ? ` × ${unitPriceFormat.format(l.unitPrice)}${cur}` : ''}`
      : '';
  const parts = [
    head,
    l.kind === 'material' ? '' : l.detail,
    l.size ? `${l.size} mm` : '',
    l.pieces ? `${qty.format(l.pieces)} adet` : '',
    measure,
  ].filter(Boolean);
  const text = parts.join(' · ') || l.group;
  return l.note ? `${text} — ${l.note}` : text;
}

/** Etiket ayrı sütunda yazılırken metnin başındaki tekrarı atar: "Malzeme: Beyaz 3 mm" → "Beyaz 3 mm". */
export function textWithoutTag(r: Pick<StatementFlatRow, 'text' | 'tag'>): string {
  if (!r.tag || !r.text.startsWith(r.tag)) return r.text;
  return r.text.slice(r.tag.length).replace(/^(: | · | — )/, '');
}

export interface FlattenInput {
  entries: StatementEntryLike[];
  days?: StatementDay[];
  details?: Record<string, StatementEntryDetail | undefined>;
  hasEarlier: boolean;
  openingBalance: number;
  lastSettledAt: string | null;
  scope: string;
}

/** Kutunun başlık metni (ekranla aynı). */
export function blockTitle(
  b: StatementBlock,
  entriesById: Map<string, StatementEntryLike>,
  details: Record<string, StatementEntryDetail | undefined>,
): string {
  const labels = [
    ...new Set(b.entryIds.map((id) => details[id]?.label).filter((x): x is string => !!x)),
  ];
  const tail = labels.length ? ` · ${labels.join(' · ')}` : '';
  if (b.kind === 'quote' && b.quote) {
    return `Teklif ${b.quote.quoteNo} · teklif toplamı ${money2.format(b.quote.total)} ${b.quote.currency}${tail}`;
  }
  const kinds = new Set(b.entryIds.map((id) => entriesById.get(id)?.sourceType));
  const title =
    kinds.size === 1 && kinds.has(LedgerSourceType.SALE)
      ? 'Satış'
      : kinds.size === 1 && kinds.has(LedgerSourceType.PROCESSING)
        ? 'İşleme'
        : 'Satış ve işlemeler';
  return `${title}${tail}`;
}

/**
 * Ayrıntısı olmayan (eski) satış/işleme açıklamasını okunur parçalara böler:
 * "Satış (Teklif TKF-1 → satış): A 1 m²; B 2 adet" → başlık + kalem satırları.
 */
export function splitLegacyDescription(desc: string): { head: string; items: string[] } {
  const m = /^([^:]{1,80}):\s*(.+)$/s.exec(desc.trim());
  if (!m) return { head: desc.trim(), items: [] };
  const items = m[2].split(/;\s+/).map((s) => s.trim()).filter(Boolean);
  return items.length > 1 ? { head: m[1].trim(), items } : { head: desc.trim(), items: [] };
}

export function flattenStatement(
  s: FlattenInput,
  sourceLabels: Record<string, string>,
  baseCurrency?: string,
): StatementFlatRow[] {
  const byId = new Map(s.entries.map((e) => [e.id, e]));
  const details = s.details ?? {};
  const days = s.days ?? buildStatementDays(s.entries, details);
  const rows: StatementFlatRow[] = [];
  const row = (r: Partial<StatementFlatRow> & Pick<StatementFlatRow, 'style' | 'text'>): void => {
    rows.push({ lineAmount: null, debit: null, credit: null, balance: null, date: '', quoteNo: '', group: '', ...r });
  };
  if (s.hasEarlier) {
    row({
      style: 'opening',
      text: 'Devir (önceki dönemden bakiye)',
      balance: s.openingBalance,
      date: s.lastSettledAt && s.scope === 'since-settlement' ? statementDayOf(s.lastSettledAt) : '',
    });
  }
  for (const day of days) {
    row({ style: 'day', text: dayLabel(day.date), balance: day.closingBalance, date: day.date });
    for (const b of day.blocks) {
      if (b.kind === 'entry') {
        const e = byId.get(b.entryIds[0]);
        if (!e) continue;
        const label = sourceLabels[e.sourceType] ?? e.sourceType;
        const legacy =
          e.description &&
          (e.sourceType === LedgerSourceType.SALE || e.sourceType === LedgerSourceType.PROCESSING)
            ? splitLegacyDescription(e.description)
            : null;
        // Toplam fiyatlı teklif: açıklama "Teklif 1042: …" diye başlar, etiket tekrar yazılmaz.
        const text = e.sourceType === LedgerSourceType.QUOTE && e.description ? e.description : legacy ? legacy.head : e.description ? `${label} · ${e.description}` : label;
        row({ style: 'entry', text, debit: b.debit || null, credit: b.credit || null, balance: b.balanceAfter, date: day.date });
        for (const it of legacy?.items ?? []) 
          row({ style: 'sub', tag: e.sourceType === LedgerSourceType.SALE ? 'Malzeme' : 'İşleme', text: it, date: day.date });
        continue;
      }
      const quoteNo = b.quote?.quoteNo ?? '';
      row({
        style: 'block',
        text: blockTitle(b, byId, details),
        debit: b.debit || null,
        credit: b.credit || null,
        balance: b.balanceAfter,
        date: day.date,
        quoteNo,
      });
      for (const g of b.groups) {
        row({ style: 'group', text: g.group, date: day.date, quoteNo, group: g.group });
        for (const l of g.lines) {
          row({
            style: 'line',
            tag: l.kind === 'material' ? 'Malzeme' : l.kind === 'processing' ? 'İşleme' : undefined,
            text: lineText(l, baseCurrency),
            lineAmount: l.amount,
            date: day.date,
            quoteNo,
            group: g.group,
          });
        }
      }
    }
  }
  return rows;
}
