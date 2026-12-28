import { trDateText, trDayIndex } from '../../common/utils/tr-day.util';

/**
 * Sabah özeti metni (saf fonksiyon): geciken ve bugün yetişecek işler, bekleyen işler, gereken plakalar ve
 * stok durumu, azalan stok, işe dönüşmemiş onaylı teklifler. Telegram'a düz
 * metin gider; 4096 karakter sınırı için uzun listeler kısaltılır.
 */

export interface SummaryJob {
  machine: string | null;
  customer: string | null;
  plate: string;
  quantity: number;
  /** Miktarın birimi (adet yazılmaz). */
  unit?: string;
  /** Süreyle faturalanan işte dakika. */
  minutes?: number | null;
  /** Müşteriye söz verilen gün (YYYY-MM-DD). */
  promisedDate?: string | null;
  /** Makinenin sırasına göre biteceği gün (YYYY-MM-DD); makinenin saati yazılmamışsa boş. */
  finishDay?: string | null;
}

export interface SummaryNeed {
  plate: string;
  needed: number;
  inStock: number;
  /** "m", "kg", "adet". */
  unit?: string;
  /** Tabaka: her kalem tek tabakadır; parça adedi tabaka sayısı değildir. */
  sheet?: 'ok' | 'missing' | 'small';
}

export interface SummaryLow {
  plate: string;
  inStock: number;
  reorderLevel: number;
  unit?: string;
}

export interface SummaryQuote {
  quoteNo: string;
  customer: string;
  total: number;
  currency: string;
}

export interface SummaryDue {
  supplier: string;
  /** Vade (YYYY-MM-DD). */
  date: string;
  amount: number;
  currency: string;
}

export interface MorningSummaryData {
  business: string;
  date: Date;
  timeZone: string;
  jobs: SummaryJob[];
  needs: SummaryNeed[];
  low: SummaryLow[];
  quotes: SummaryQuote[];
  /** Dünün tahsilatı ve cirosu (satış + tamamlanan iş), baz para. */
  yesterday?: { collected: number; turnover: number; currency: string };
  /** Vadesi geçen, bugün olan ve yaklaşan tedarikçi ödemeleri (eskiden yeniye). */
  dues?: SummaryDue[];
  /** Müşteri yanıtı bekleyen (gönderilmiş) teklif sayısı. */
  waitingQuotes?: number;
  /** Bugün kuyruğa düşen tekrarlayan iş sayısı. */
  recurringToday?: number;
}

const MAX_CHARS = 3900; // Telegram sınırı 4096; pay bırakılır
const MAX_JOBS = 25;
const MAX_URGENT = 10;
/** Mesaj sığmazsa her bölüm sırayla bu kadar satıra iner: son bölümler (azalan stok, teklifler) düşmesin. */
const ROW_STEPS = [Infinity, 25, 15, 10, 7, 5, 3];

function qty(n: number): string {
  return new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(n);
}

function money(n: number, currency: string): string {
  return (
    new Intl.NumberFormat('tr-TR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(n) +
    ' ' +
    currency
  );
}

const SHEET_TEXT = {
  ok: 'tabaka stokta',
  missing: 'tabaka stokta yok ⚠️',
  small: 'tabaka stokta, kesilecek ölçü sığmıyor ⚠️',
} as const;

type Num = number | string | null | undefined;

/** Kesilecek parçalar tabakaya sığar mı? Yalnız kesin sığmayanı söyler (ölçüsü yazılmamış iş sığar sayılır). */
export function cutFits(sheet: { widthMm?: Num; heightMm?: Num }, cut: { widthMm?: Num; heightMm?: Num; quantity: Num }): boolean {
  const side = (a: Num, b: Num) => [Number(a) || 0, Number(b) || 0].sort((x, y) => x - y);
  const [sMin, sMax] = side(sheet.widthMm, sheet.heightMm);
  const [cMin, cMax] = side(cut.widthMm, cut.heightMm);
  if (!sMin || !cMin) return true;
  const tol = 1; // mm (stok düşümündeki tolerans)
  return cMin <= sMin + tol && cMax <= sMax + tol && cMin * cMax * (Number(cut.quantity) || 1) <= (sMin + tol) * (sMax + tol);
}

/** Listenin ilk satırları; fazlası "… ve 4 iş daha". */
function rows<T>(items: T[], max: number, line: (item: T) => string, what: string): string[] {
  const out = items.slice(0, max).map(line);
  if (items.length > max) out.push(`… ve ${items.length - max} ${what} daha`);
  return out;
}

const jobLine = (j: SummaryJob): string => `• ${j.customer ? `${j.customer} — ` : ''}${j.plate} ×${qty(j.quantity)}${j.unit && j.unit !== 'adet' ? ` ${j.unit}` : ''}`;

export function buildMorningSummary(d: MorningSummaryData): string {
  let text = '';
  for (const max of ROW_STEPS) {
    text = render(d, max);
    if (text.length <= MAX_CHARS) return text;
  }
  return text.slice(0, MAX_CHARS).replace(/\n[^\n]*$/, '') + '\n…';
}

function render(d: MorningSummaryData, max: number): string {
  const day = d.date.toLocaleDateString('tr-TR', {
    timeZone: d.timeZone,
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const out: string[] = [`☀️ Günaydın — ${day}`, d.business, ''];

  // ── Dünün özeti ──
  if (d.yesterday && (d.yesterday.collected > 0 || d.yesterday.turnover > 0)) {
    out.push(
      `💰 Dün: ciro ${money(d.yesterday.turnover, d.yesterday.currency)} · tahsilat ${money(d.yesterday.collected, d.yesterday.currency)}`,
      '',
    );
  }

  // ── Söz verilen günü geçmiş ve bugün olan işler ──
  const today = trDayIndex(d.date);
  const promised = d.jobs
    .filter((j) => j.promisedDate)
    .map((j) => ({ ...j, late: today - trDayIndex(j.promisedDate!) }));
  const late = promised.filter((j) => j.late > 0).sort((a, b) => b.late - a.late);
  const dueToday = promised.filter((j) => j.late === 0);
  const urgentMax = Math.min(MAX_URGENT, max);
  if (late.length > 0) {
    out.push(
      `🔴 Geciken işler (${late.length})`,
      ...rows(late, urgentMax, (j) => `${jobLine(j)} · ${j.late} gün gecikti`, 'geciken iş'),
      '',
    );
  }
  if (dueToday.length > 0) {
    out.push(`📅 Bugün yetişecek işler (${dueToday.length})`, ...rows(dueToday, urgentMax, jobLine, 'iş'), '');
  }

  const atRisk = promised
    .filter((j) => j.late <= 0 && j.finishDay && j.finishDay > j.promisedDate!)
    .sort((a, b) => b.late - a.late);
  if (atRisk.length > 0) {
    out.push(
      `⚠️ Yetişmeyebilir (${atRisk.length})`,
      ...rows(atRisk, urgentMax, (j) => `${jobLine(j)} · söz ${trDateText(j.promisedDate!)}, sıraya göre ${trDateText(j.finishDay!)}`, 'iş'),
      '',
    );
  }

  // ── Vadesi gelen tedarikçi ödemeleri ──
  if (d.dues?.length) {
    const line = (p: SummaryDue) => {
      const days = trDayIndex(p.date) - today;
      const when = days < 0 ? `${-days} gün gecikti` : days === 0 ? 'bugün' : days === 1 ? 'yarın' : `${days} gün kaldı`;
      return `• ${p.supplier} — ${money(p.amount, p.currency)} · ${trDateText(p.date)}, ${when}`;
    };
    out.push(`🏭 Tedarikçi ödemeleri (${d.dues.length})`, ...rows(d.dues, urgentMax, line, 'ödeme'), '');
  }

  // ── Bekleyen işler, makineye göre ──
  if (d.jobs.length === 0) {
    out.push('🛠 Bekleyen iş yok.');
  } else {
    const totalMin = d.jobs.reduce((s, j) => s + (Number(j.minutes) || 0), 0);
    out.push(
      `🛠 Bekleyen işler (${d.jobs.length})` +
        (totalMin > 0 ? ` · toplam ${qty(totalMin)} dk` : ''),
    );
    const byMachine = new Map<string, SummaryJob[]>();
    for (const j of d.jobs) {
      const key = j.machine || 'Makinesiz';
      byMachine.set(key, [...(byMachine.get(key) ?? []), j]);
    }
    let shown = 0;
    for (const [machine, jobs] of byMachine) {
      out.push(`${machine} (${jobs.length})`);
      for (const j of jobs) {
        if (shown >= Math.min(MAX_JOBS, max)) break;
        const time = j.minutes ? ` · ${qty(Number(j.minutes))} dk` : '';
        out.push(`${jobLine(j)}${time}`);
        shown++;
      }
    }
    if (d.jobs.length > shown)
      out.push(`… ve ${d.jobs.length - shown} iş daha`);
  }

  // ── Gereken plakalar ──
  if (d.needs.length > 0) {
    out.push('', '📦 Gereken plakalar');
    const line = (n: SummaryNeed) => {
      if (n.sheet) return `• ${n.plate} — ${SHEET_TEXT[n.sheet]}`;
      const short = n.needed - n.inStock;
      const u = n.unit ? ` ${n.unit}` : '';
      return (
        `• ${n.plate} — ${qty(n.needed)}${u} gerekli, stokta ${qty(n.inStock)}${u}` +
        (short > 0 ? ` ⚠️ ${qty(short)}${u} eksik` : '')
      );
    };
    out.push(...rows(d.needs, max, line, 'malzeme'));
  }

  // ── Azalan stok ──
  if (d.low.length > 0) {
    out.push('', '📉 Azalan stok');
    out.push(...rows(d.low, max, (l) => `• ${l.plate} — ${qty(l.inStock)}${l.unit ? ` ${l.unit}` : ''} (sipariş seviyesi ${qty(l.reorderLevel)})`, 'malzeme'));
  }

  // ── Onaylı ama işe dönüşmemiş teklifler ──
  if (d.quotes.length > 0) {
    out.push('', `📄 Onaylı, işe dönüşmemiş teklifler (${d.quotes.length})`);
    out.push(...rows(d.quotes, max, (q) => `• ${q.quoteNo} · ${q.customer} · ${money(q.total, q.currency)}`, 'teklif'));
  }

  // ── Yanıt bekleyen teklifler / tekrarlayan işler ──
  const extra: string[] = [];
  if (d.waitingQuotes) extra.push(`⏳ Müşteri yanıtı bekleyen teklif: ${d.waitingQuotes}`);
  if (d.recurringToday) extra.push(`🔁 Bugün kuyruğa düşen tekrarlayan iş: ${d.recurringToday}`);
  if (extra.length) out.push('', ...extra);

  return out.join('\n');
}

/** "Pleksi 2.8mm Akpolimer Dökme Beyaz 1220x2440" — plaka için kısa ad. */
export function plateText(
  p:
    | {
        name?: string | null;
        brand?: string | null;
        variant?: string | null;
        color?: string | null;
        thicknessMm?: number | string | null;
        widthMm?: number | string | null;
        heightMm?: number | string | null;
        template?: {
          name?: string | null;
          category?: { name?: string | null } | null;
        } | null;
      }
    | null
    | undefined,
): string {
  if (!p) return 'Malzeme';
  const thick = Number(p.thicknessMm);
  const w = Math.round(Number(p.widthMm) || 0);
  const h = Math.round(Number(p.heightMm) || 0);
  const parts = [
    p.template?.category?.name || p.template?.name || p.name,
    thick > 0 ? `${Math.round(thick * 100) / 100}mm` : '',
    p.brand,
    p.variant,
    p.color,
    w && h ? `${w}x${h}` : '',
  ].filter(Boolean);
  return parts.join(' ') || p.name || 'Malzeme';
}
