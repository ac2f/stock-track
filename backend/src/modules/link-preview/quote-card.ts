import PDFDocument from 'pdfkit';
import { findDocFonts } from '../documents/services/document-pdf.service';

/** Teklif bağlantısının önizleme kartında görünenler. Müşteri adı ve kalem fiyatı bilerek yoktur. */
export interface QuoteCard {
  businessName: string;
  logoPng: Buffer | null;
  quoteNo: string;
  /** "Tarih 12.12.2026 · Revize 15.12.2026" */
  dates: string;
  items: { name: string; qty: string }[];
  /** "Geçerlilik 30.12.2026" */
  validity: string;
  total: string;
  /** "≈ ₺42.000,00"; yoksa boş. */
  equivalent?: string;
}

export const CARD_W = 1200;
export const CARD_H = 630;
const PAD = 60;
const ROWS = 5;
const INK = '#0f172a';
const SOFT = '#64748b';
const LINE = '#e2e8f0';

/** Yazı tipinde karşılığı olmayan karakterler (₺, emoji …) kutu olarak çıkmasın: "₺162,00" → "162,00 TL". */
const plain = (s: string): string =>
  s
    .replace(/₺\s*([\d.,]+)/g, '$1 TL')
    .replace(/₺/g, 'TL')
    .replace(/[^\u0020-\u007e\u00a1-\u024f\u0370-\u04ff\u2010-\u2027\u20ac\u2122\u2248\u2300]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const xml = (s: string): string => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

type Measure = (text: string, size: number, bold?: boolean) => number;

/** Metin genişliği, çizimde kullanılan yazı tipinden ölçülür. */
function measurer(fonts: { regular: string; bold: string }): Measure {
  const doc = new PDFDocument({ autoFirstPage: false });
  return (text, size, bold) => doc.font(bold ? fonts.bold : fonts.regular).fontSize(size).widthOfString(text);
}

function fit(measure: Measure, text: string, width: number, size: number, bold = false): string {
  if (measure(text, size, bold) <= width) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measure(`${text.slice(0, mid).trimEnd()}…`, size, bold) <= width) lo = mid;
    else hi = mid - 1;
  }
  return `${text.slice(0, lo).trimEnd()}…`;
}

export function quoteCardSvg(c: QuoteCard, measure: Measure): string {
  const right = CARD_W - PAD;
  const text = (x: number, y: number, s: string, size: number, o: { bold?: boolean; fill?: string; end?: boolean } = {}) =>
    `<text x="${x}" y="${y}" font-family="Liberation Sans" font-size="${size}"${o.bold ? ' font-weight="700"' : ''} fill="${o.fill ?? INK}"${o.end ? ' text-anchor="end"' : ''}>${xml(s)}</text>`;
  const hr = (y: number) => `<rect x="${PAD}" y="${y}" width="${right - PAD}" height="2" fill="${LINE}"/>`;
  const out: string[] = [
    `<rect width="${CARD_W}" height="${CARD_H}" fill="#ffffff"/>`,
    `<rect width="${CARD_W}" height="12" fill="#2563eb"/>`,
  ];

  const no = plain(c.quoteNo);
  let left = PAD;
  if (c.logoPng) {
    out.push(`<image x="${PAD}" y="44" width="104" height="104" href="data:image/png;base64,${c.logoPng.toString('base64')}"/>`);
    left += 128;
  }
  const nameWidth = right - left - measure(no, 34) - 32;
  out.push(text(left, 92, fit(measure, plain(c.businessName), nameWidth, 44, true), 44, { bold: true }));
  out.push(text(right, 92, no, 34, { end: true, fill: SOFT }));
  out.push(text(left, 138, c.dates, 30, { fill: SOFT }), hr(172));

  // Sığmayan kalemler son satırda sayıyla yazılır.
  const shown = c.items.length > ROWS ? c.items.slice(0, ROWS - 1) : c.items;
  shown.forEach((it, i) => {
    const y = 226 + i * 62;
    const qty = plain(it.qty);
    const width = right - PAD - (qty ? measure(qty, 34) + 40 : 0);
    out.push(text(PAD, y, fit(measure, plain(it.name) || 'Kalem', width, 34), 34));
    if (qty) out.push(text(right, y, qty, 34, { end: true, fill: SOFT }));
  });
  const rest = c.items.length - shown.length;
  if (rest > 0) out.push(text(PAD, 226 + shown.length * 62, `+ ${rest} kalem daha`, 32, { fill: SOFT }));

  out.push(hr(508), text(PAD, 574, c.validity, 30, { fill: SOFT }), text(right, c.equivalent ? 566 : 580, plain(c.total), c.equivalent ? 48 : 54, { bold: true, end: true }));
  if (c.equivalent) out.push(text(right, 606, plain(c.equivalent), 28, { end: true, fill: SOFT }));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}">${out.join('')}</svg>`;
}

/** Kart resmi (PNG). Yazı tipi ya da çizim kütüphanesi yoksa hata verir: önizleme o zaman resimsiz çıkar. */
export async function renderQuoteCard(c: QuoteCard): Promise<Buffer> {
  const fonts = findDocFonts();
  if (!fonts) throw new Error('Kart için yazı tipi bulunamadı.');
  // Kütüphane yerel (derlenmiş) bir parça taşır: yüklenemezse yalnız bu resim çıkmaz, sunucu açılır.
  const { renderAsync } = await import('@resvg/resvg-js');
  const img = await renderAsync(quoteCardSvg(c, measurer(fonts)), {
    font: { fontFiles: [fonts.regular, fonts.bold], loadSystemFonts: false, defaultFontFamily: 'Liberation Sans' },
  });
  return img.asPng();
}
