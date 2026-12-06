import { fold } from '../../lib/search';

/**
 * Kullanım rehberi için küçük ve GÜVENLİ bir Markdown çözümleyici.
 *
 * Neden kendi çözümleyicimiz: yeni bağımlılık eklenmiyor ve çıktı HTML metni değil, React'in çizdiği bir
 * veri ağacıdır (dangerouslySetInnerHTML yok). Metindeki her şey düz metin olarak basılır; rehbere yanlışlıkla
 * HTML ya da betik girse bile çalışmaz, ekranda yazı olarak görünür.
 *
 * Desteklenen yazım (rehberin kullandığı kadarı):
 *  - `#`…`####` başlıklar, paragraf, `---` ayraç, ``` kod bloğu, `>` alıntı (ipucu/uyarı kutusu)
 *  - `-` / `*` ve `1.` listeleri (girintiyle iç içe), `| a | b |` tabloları
 *  - satır içinde **kalın**, *eğik*, `kod`, [bağlantı](#bolum) ve [bağlantı](https://…)
 *  - `<a id="bolum"></a>` satırı: bir sonraki başlığın sabit adresi (GitHub'da da çalışır)
 *  - `<!-- göster: corel -->` … `<!-- /göster -->`: yalnız o özellik açık (ya da `sahip` ise sistem sahibi)
 *    olanda görünen bölüm. Kapalı özelliğin adı uygulamada hiçbir yerde görünmesin diye bölüm tümüyle atılır.
 *    Diğer HTML yorumları yok sayılır.
 */

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'strong'; c: Inline[] }
  | { t: 'em'; c: Inline[] }
  | { t: 'code'; v: string }
  | { t: 'link'; href: string; external: boolean; c: Inline[] };

export type Block =
  | { t: 'heading'; level: 1 | 2 | 3 | 4; id: string; text: string; c: Inline[] }
  | { t: 'paragraph'; c: Inline[] }
  | { t: 'list'; ordered: boolean; start: number; items: Block[][] }
  | { t: 'table'; head: Inline[][]; rows: Inline[][][] }
  | { t: 'quote'; c: Block[] }
  | { t: 'code'; v: string }
  | { t: 'hr' };

export interface ParseOptions {
  /** `<!-- göster: x -->` bölümü görünsün mü? Verilmezse hepsi görünür (belge kipi). */
  visible?: (key: string) => boolean;
}

const SHOW_START = /^<!--\s*göster:\s*([a-z-]+)\s*-->$/i;
const SHOW_END = /^<!--\s*\/göster\s*-->$/i;
const ANCHOR = /^<a id="([a-z0-9-]+)"><\/a>$/;
const HEADING = /^(#{1,4})\s+(.+?)\s*#*$/;
const HR = /^(?:-{3,}|\*{3,}|_{3,})$/;
const FENCE = /^```/;
const LIST_ITEM = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/;
const TABLE_SEP = /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/;

/** Başlıktan adres: Türkçe harfler sadeleşir, harf/rakam dışı her şey tire olur. */
export function slugify(text: string): string {
  return fold(text)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Görünmeyecek `göster` bölümlerini ve diğer yorumları atar. */
function filterLines(lines: string[], visible: (key: string) => boolean): string[] {
  const out: string[] = [];
  // Her açık bölümün görünürlüğü; iç içe bölümde biri gizliyse içi gizlidir.
  const stack: boolean[] = [];
  let inComment = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (inComment) {
      if (line.includes('-->')) inComment = false;
      continue;
    }
    const start = SHOW_START.exec(line);
    if (start) {
      stack.push(visible(start[1].toLowerCase()));
      continue;
    }
    if (SHOW_END.test(line)) {
      stack.pop();
      continue;
    }
    if (line.startsWith('<!--')) {
      if (!line.includes('-->')) inComment = true;
      continue;
    }
    if (stack.every(Boolean)) out.push(raw);
  }
  return out;
}

/** Satır içi biçimler. Tanınmayan her şey düz metindir. */
export function parseInline(src: string): Inline[] {
  const out: Inline[] = [];
  let buf = '';
  const flush = () => {
    if (buf) out.push({ t: 'text', v: buf });
    buf = '';
  };
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    // Kaçış: \* \[ \` … işaretin kendisi yazılır.
    if (ch === '\\' && i + 1 < src.length && /[\\`*_[\]()#|>-]/.test(src[i + 1])) {
      buf += src[i + 1];
      i += 2;
      continue;
    }
    if (ch === '`') {
      const end = src.indexOf('`', i + 1);
      if (end > i + 1) {
        flush();
        out.push({ t: 'code', v: src.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    if (ch === '*' && src[i + 1] === '*') {
      const end = src.indexOf('**', i + 2);
      if (end > i + 2) {
        flush();
        out.push({ t: 'strong', c: parseInline(src.slice(i + 2, end)) });
        i = end + 2;
        continue;
      }
    }
    if (ch === '*' && src[i + 1] !== ' ' && src[i + 1] !== '*') {
      const end = src.indexOf('*', i + 1);
      if (end > i + 1 && src[end - 1] !== ' ') {
        flush();
        out.push({ t: 'em', c: parseInline(src.slice(i + 1, end)) });
        i = end + 1;
        continue;
      }
    }
    if (ch === '[') {
      const close = src.indexOf('](', i + 1);
      const end = close > 0 ? src.indexOf(')', close + 2) : -1;
      if (close > i && end > close) {
        const label = src.slice(i + 1, close);
        const href = src.slice(close + 2, end).trim();
        flush();
        const link = safeLink(href);
        if (link) out.push({ t: 'link', href: link.href, external: link.external, c: parseInline(label) });
        // Güvensiz ya da uygulamada açılamayan bağlantı (javascript:, göreli dosya …): yalnız yazısı kalır.
        else out.push(...parseInline(label));
        i = end + 1;
        continue;
      }
    }
    buf += ch;
    i += 1;
  }
  flush();
  return out;
}

/**
 * Yalnız iki tür bağlantı açılır: rehber içi bölüm (`#adres`) ve http(s) adresi. `javascript:`, `data:`,
 * göreli dosya yolları (belge deposunda anlamlı, uygulamada değil) bağlantı olmaz.
 */
export function safeLink(href: string): { href: string; external: boolean } | null {
  if (/^#[a-z0-9-]+$/.test(href)) return { href, external: false };
  if (/^https?:\/\/[^\s"'<>]+$/i.test(href)) return { href, external: true };
  return null;
}

/** Düz metin (arama ve başlık adresi için). */
export function inlineText(nodes: Inline[]): string {
  return nodes
    .map((n) => (n.t === 'text' || n.t === 'code' ? n.v : inlineText(n.c)))
    .join('');
}

function splitRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  // Kaçışlı \| hücreyi bölmez.
  return s.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
}

const indentOf = (line: string) => line.length - line.trimStart().length;

/** Satırlardan blok listesi (iç içe listeler ve alıntılar için kendini çağırır). */
function parseBlocks(lines: string[], ids: Map<string, number>, pending: { id: string | null }): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  const flushPara = () => {
    if (para.length) blocks.push({ t: 'paragraph', c: parseInline(para.join(' ')) });
    para = [];
  };
  const uniqueId = (base: string) => {
    const id = base || 'bolum';
    const n = ids.get(id) ?? 0;
    ids.set(id, n + 1);
    return n ? `${id}-${n + 1}` : id;
  };

  let i = 0;
  while (i < lines.length) {
    const raw = lines[i];
    const line = raw.trim();

    if (!line) {
      flushPara();
      i += 1;
      continue;
    }
    const anchor = ANCHOR.exec(line);
    if (anchor) {
      flushPara();
      pending.id = anchor[1];
      i += 1;
      continue;
    }
    if (FENCE.test(line)) {
      flushPara();
      const body: string[] = [];
      i += 1;
      while (i < lines.length && !FENCE.test(lines[i].trim())) body.push(lines[i++]);
      i += 1; // kapanış
      blocks.push({ t: 'code', v: body.join('\n') });
      continue;
    }
    const h = HEADING.exec(line);
    if (h) {
      flushPara();
      const c = parseInline(h[2]);
      const text = inlineText(c);
      const id = uniqueId(pending.id ?? slugify(text));
      pending.id = null;
      blocks.push({ t: 'heading', level: h[1].length as 1 | 2 | 3 | 4, id, text, c });
      i += 1;
      continue;
    }
    if (HR.test(line)) {
      flushPara();
      blocks.push({ t: 'hr' });
      i += 1;
      continue;
    }
    if (line.startsWith('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1].trim())) {
      flushPara();
      const head = splitRow(line).map(parseInline);
      const rows: Inline[][][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(splitRow(lines[i]).map(parseInline));
        i += 1;
      }
      blocks.push({ t: 'table', head, rows });
      continue;
    }
    if (line.startsWith('>')) {
      flushPara();
      const inner: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        inner.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({ t: 'quote', c: parseBlocks(inner, ids, { id: null }) });
      continue;
    }
    const li = LIST_ITEM.exec(raw);
    if (li) {
      flushPara();
      const base = li[1].length;
      const ordered = /\d/.test(li[2]);
      const start = ordered ? parseInt(li[2], 10) : 1;
      const items: string[][] = [];
      while (i < lines.length) {
        const cur = lines[i];
        const m = LIST_ITEM.exec(cur);
        if (m && m[1].length === base && /\d/.test(m[2]) === ordered) {
          items.push([m[3]]);
          i += 1;
          continue;
        }
        if (!cur.trim()) {
          // Boş satırdan sonra girintili devam yoksa liste biter.
          const next = lines[i + 1];
          if (next !== undefined && next.trim() && indentOf(next) > base) {
            items[items.length - 1].push('');
            i += 1;
            continue;
          }
          break;
        }
        if (indentOf(cur) > base) {
          items[items.length - 1].push(cur.slice(Math.min(indentOf(cur), base + 2)));
          i += 1;
          continue;
        }
        break;
      }
      blocks.push({
        t: 'list',
        ordered,
        start,
        items: items.map((itemLines) => parseBlocks(itemLines, ids, { id: null })),
      });
      continue;
    }
    para.push(line);
    i += 1;
  }
  flushPara();
  return blocks;
}

/** Rehber metnini blok ağacına çevirir. */
export function parseMarkdown(src: string, opts: ParseOptions = {}): Block[] {
  const lines = filterLines(src.replace(/\r\n?/g, '\n').split('\n'), opts.visible ?? (() => true));
  return parseBlocks(lines, new Map(), { id: null });
}

/** Rehberin `##` bölümleri: içindekiler ve arama bunlar üzerinden yapılır. */
export interface GuideSection {
  id: string;
  title: string;
  /** Bölümün `###` alt başlıkları. */
  subs: { id: string; title: string }[];
  blocks: Block[];
  /** Aramada eşleşen sadeleştirilmiş metin. */
  haystack: string;
}

function blockText(b: Block): string {
  switch (b.t) {
    case 'heading':
      return b.text;
    case 'paragraph':
      return inlineText(b.c);
    case 'list':
      return b.items.map((it) => it.map(blockText).join(' ')).join(' ');
    case 'table':
      return [...b.head, ...b.rows.flat()].map(inlineText).join(' ');
    case 'quote':
      return b.c.map(blockText).join(' ');
    case 'code':
      return b.v;
    default:
      return '';
  }
}

/**
 * Blokları `##` başlıklarına göre böler. İlk `##`'den önceki giriş (başlık + açıklama) `intro` olarak döner;
 * "İçindekiler" bölümü uygulamada kendi listemiz olduğu için atlanır.
 */
export function splitSections(blocks: Block[]): { intro: Block[]; sections: GuideSection[] } {
  const intro: Block[] = [];
  const sections: GuideSection[] = [];
  for (const b of blocks) {
    if (b.t === 'heading' && b.level === 2) {
      sections.push({ id: b.id, title: b.text, subs: [], blocks: [b], haystack: '' });
      continue;
    }
    const cur = sections[sections.length - 1];
    if (!cur) {
      intro.push(b);
      continue;
    }
    cur.blocks.push(b);
    if (b.t === 'heading' && b.level === 3) cur.subs.push({ id: b.id, title: b.text });
  }
  for (const s of sections) s.haystack = fold(s.blocks.map(blockText).join(' '));
  return { intro, sections: sections.filter((s) => fold(s.title) !== 'icindekiler') };
}

/** Aramaya uyan bölümler: her sözcük bölümde geçmeli (Türkçe harf ve büyük/küçük fark etmez). */
export function searchSections(sections: GuideSection[], query: string): GuideSection[] {
  const words = fold(query)
    .split(/\s+/)
    .filter((w) => w.length > 1);
  if (!words.length) return sections;
  return sections.filter((s) => words.every((w) => s.haystack.includes(w)));
}
