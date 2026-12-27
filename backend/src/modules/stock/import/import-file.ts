import { BadRequestException } from '@nestjs/common';
import { Workbook } from 'exceljs';
import { foldTr } from '../../../common/utils/search.util';

/** Sınırlar (docs/STOK.md § Toplu içe aktarma). */
export const IMPORT_MAX_ROWS = 2000;
export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;
/** Açılmış (sıkıştırılmamış) xlsx içeriği için üst sınır: zip bombasına karşı. */
const MAX_UNZIPPED_BYTES = 60 * 1024 * 1024;

export interface ParsedRow {
  /** Dosyadaki satır numarası (başlık 1; ilk veri satırı 2). */
  row: number;
  cells: Record<string, string>;
}

export interface ParsedFile {
  /** Dosyanın başlık satırı (boş olmayanlar). */
  headers: string[];
  rows: ParsedRow[];
  /** Okuma sırasında görmezden gelinenler (ör. formül hücreleri). */
  warnings: string[];
}

/** Başlık metnini karşılaştırma anahtarına çevirir: "Vergi No." → "vergino". */
export function headerKey(h: string): string {
  return foldTr(h).replace(/[^a-z0-9]/g, '');
}

/**
 * Zip merkez dizininden açılmış toplam boyutu okur (kitaplığa vermeden önce): küçük dosyada dev içerik
 * saklayan "zip bombası" xlsx'i bellekte açmayız.
 */
export function assertSafeZip(buf: Buffer): void {
  const min = Math.max(0, buf.length - 65_557);
  let eocd = -1;
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new BadRequestException('Geçersiz .xlsx dosyası.');
  const entries = buf.readUInt16LE(eocd + 10);
  let off = buf.readUInt32LE(eocd + 16);
  let total = 0;
  for (let n = 0; n < entries; n++) {
    if (off + 46 > buf.length || buf.readUInt32LE(off) !== 0x02014b50) {
      throw new BadRequestException('Geçersiz .xlsx dosyası.');
    }
    total += buf.readUInt32LE(off + 24);
    off += 46 + buf.readUInt16LE(off + 28) + buf.readUInt16LE(off + 30) + buf.readUInt16LE(off + 32);
    if (total > MAX_UNZIPPED_BYTES) throw new BadRequestException('Dosya içeriği çok büyük.');
  }
}

/** Hücre değerini düz metne çevirir; formül hücresi `null` (yok sayılır). */
function cellText(v: unknown): string | null {
  if (v == null) return '';
  if (typeof v === 'string') return v.trim();
  // Sayı hücresinde nokta her zaman ondalıktır; metne virgülle yazılır, yoksa 12,125 "12.125" olup on iki bin sayılır.
  if (typeof v === 'number') return String(v).replace('.', ',');
  if (typeof v === 'boolean') return String(v);
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if ('formula' in o || 'sharedFormula' in o) return null; // formül yok sayılır
    if (Array.isArray(o.richText)) return (o.richText as { text?: string }[]).map((t) => t.text ?? '').join('').trim();
    if (typeof o.text === 'string') return o.text.trim(); // bağlantı
    if ('error' in o) return '';
  }
  return '';
}

async function parseXlsx(buf: Buffer): Promise<ParsedFile> {
  assertSafeZip(buf);
  const wb = new Workbook();
  try {
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
  } catch {
    throw new BadRequestException('.xlsx dosyası okunamadı.');
  }
  const ws = wb.worksheets[0];
  if (!ws) throw new BadRequestException('Dosyada sayfa yok.');
  if (ws.rowCount > IMPORT_MAX_ROWS + 1 + 200) {
    // Boş satırlara pay bırakılır; gerçek sınır dolu satırlarda denetlenir.
    throw new BadRequestException(`En çok ${IMPORT_MAX_ROWS} satır içe aktarılabilir.`);
  }
  const warnings: string[] = [];
  const headers: string[] = [];
  ws.getRow(1).eachCell({ includeEmpty: true }, (cell, col) => {
    headers[col] = String(cellText(cell.value) ?? '').trim();
  });
  const rows: ParsedRow[] = [];
  let formulas = 0;
  for (let r = 2; r <= ws.rowCount; r++) {
    const cells: Record<string, string> = {};
    let any = false;
    ws.getRow(r).eachCell({ includeEmpty: false }, (cell, col) => {
      const h = headers[col];
      if (!h) return;
      const t = cellText(cell.value);
      if (t === null) {
        formulas++;
        return;
      }
      if (t) any = true;
      cells[h] = t;
    });
    if (any) rows.push({ row: r, cells });
    if (rows.length > IMPORT_MAX_ROWS) throw new BadRequestException(`En çok ${IMPORT_MAX_ROWS} satır içe aktarılabilir.`);
  }
  if (formulas) warnings.push(`${formulas} formül hücresi yok sayıldı (yalnız düz değerler okunur).`);
  return { headers: headers.filter(Boolean), rows, warnings };
}

/** CSV metnini (RFC 4180, ayraç ; , veya sekme) kayıtlara böler. */
export function splitCsv(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const counts: [string, number][] = [';', ',', '\t'].map((d) => [d, firstLine.split(d).length]);
  const delim = counts.sort((a, b) => b[1] - a[1])[0][0];
  const out: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === delim) {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      out.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length) {
    row.push(field);
    out.push(row);
  }
  return out;
}

function decodeCsv(buf: Buffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^\uFEFF/, '');
  } catch {
    // Excel'in eski "CSV (Windows)" çıktısı: Türkçe kod sayfası.
    try {
      return new TextDecoder('windows-1254').decode(buf);
    } catch {
      throw new BadRequestException('CSV kodlaması okunamadı; UTF-8 olarak kaydedin.');
    }
  }
}

function parseCsv(buf: Buffer): ParsedFile {
  const table = splitCsv(decodeCsv(buf));
  if (!table.length) return { headers: [], rows: [], warnings: [] };
  const headers = table[0].map((h) => h.trim());
  const rows: ParsedRow[] = [];
  for (let i = 1; i < table.length; i++) {
    const cells: Record<string, string> = {};
    let any = false;
    table[i].forEach((v, j) => {
      const h = headers[j];
      if (!h) return;
      const t = v.trim();
      if (t) any = true;
      cells[h] = t;
    });
    if (any) rows.push({ row: i + 1, cells });
    if (rows.length > IMPORT_MAX_ROWS) throw new BadRequestException(`En çok ${IMPORT_MAX_ROWS} satır içe aktarılabilir.`);
  }
  return { headers: headers.filter(Boolean), rows, warnings: [] };
}

/** Yüklenen dosyayı okur: yalnız .xlsx ve .csv; makrolu (.xlsm) ve eski (.xls) biçimler reddedilir. */
export async function parseUpload(file: { buffer?: Buffer; originalname?: string } | undefined): Promise<ParsedFile> {
  if (!file?.buffer?.length) throw new BadRequestException('Dosya (file) gerekli.');
  if (file.buffer.length > IMPORT_MAX_BYTES) throw new BadRequestException('Dosya en çok 5 MB olabilir.');
  const name = (file.originalname ?? '').toLowerCase();
  const isZip = file.buffer.length > 4 && file.buffer.readUInt32LE(0) === 0x04034b50;
  if (name.endsWith('.xlsx')) {
    if (!isZip) throw new BadRequestException('Geçersiz .xlsx dosyası.');
    return parseXlsx(file.buffer);
  }
  if (name.endsWith('.csv') || name.endsWith('.txt')) {
    if (isZip) throw new BadRequestException('Bu dosya CSV değil.');
    return parseCsv(file.buffer);
  }
  throw new BadRequestException('Yalnız .xlsx ve .csv dosyaları içe aktarılabilir (makrolu .xlsm ve eski .xls desteklenmez).');
}
