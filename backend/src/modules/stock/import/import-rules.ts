import { formatText } from '../../../common/utils/text-format.util';
import { MeasurementType } from '../../../common/enums/measurement-type.enum';
import { foldTr } from '../../../common/utils/search.util';
import { headerKey } from './import-file';

export type ImportKind = 'materials' | 'customers' | 'suppliers';
export const IMPORT_KINDS: ImportKind[] = ['materials', 'customers', 'suppliers'];
export type ImportMode = 'skip' | 'update';

export interface ImportColumn {
  key: string;
  label: string;
  required?: boolean;
  /** Başlık eşanlamlıları (headerKey biçiminde: küçük harf, harf/rakam). */
  aliases: string[];
  example: string;
  help: string;
}

const col = (key: string, label: string, aliases: string[], example: string, help: string, required = false): ImportColumn => ({
  key,
  label,
  aliases: [headerKey(label), ...aliases],
  example,
  help,
  required,
});

export const IMPORT_COLUMNS: Record<ImportKind, ImportColumn[]> = {
  customers: [
    col('name', 'Ad', ['adsoyad', 'musteri', 'unvan', 'isim'], 'Ali Yılmaz', 'Müşteri adı (zorunlu).', true),
    col('companyName', 'Firma', ['firmaadi', 'sirket'], 'Yılmaz Reklam', 'Firma adı.'),
    col('phone', 'Telefon', ['tel', 'gsm', 'cep'], '0532 123 45 67', 'Telefon; yinelenen kontrolü bununla yapılır.'),
    col('email', 'E-posta', ['eposta', 'email', 'mail'], 'ali@ornek.com', 'E-posta adresi.'),
    col('address', 'Adres', [], 'Sanayi Mah. 12. Sk. No:3', 'Adres.'),
    col('taxNumber', 'Vergi No', ['vergino', 'vkn', 'tckn', 'vergikimlikno'], '1234567890', 'Vergi/TC kimlik no (yalnız rakam).'),
  ],
  suppliers: [
    col('name', 'Ad', ['firma', 'firmaadi', 'unvan', 'tedarikci'], 'Plastik Ticaret', 'Tedarikçi adı (zorunlu).', true),
    col('contactName', 'Yetkili', ['ilgilikisi', 'yetkilikisi'], 'Mehmet Bey', 'İlgili kişi.'),
    col('phone', 'Telefon', ['tel', 'gsm', 'cep'], '0212 555 00 11', 'Telefon; yinelenen kontrolü bununla yapılır.'),
    col('email', 'E-posta', ['eposta', 'email', 'mail'], 'satis@ornek.com', 'E-posta adresi.'),
    col('address', 'Adres', [], 'Organize Sanayi', 'Adres.'),
    col('taxNumber', 'Vergi No', ['vergino', 'vkn', 'tckn', 'vergikimlikno'], '9876543210', 'Vergi/TC kimlik no (yalnız rakam).'),
    col('notes', 'Not', ['aciklama'], 'Pazartesi teslimat', 'Serbest not.'),
  ],
  materials: [
    col('category', 'Tür', ['urun', 'kategori', 'malzeme', 'urunturu'], 'Alüminyum Kompozit', 'Ürün türü (zorunlu); yoksa otomatik açılır.', true),
    col('brand', 'Marka', [], 'Alucobond', 'Marka (yalnız ayrıntılı katalog kipinde kullanılır).'),
    col('color', 'Renk', [], 'Antrasit', 'Renk (yalnız ayrıntılı katalog kipinde).'),
    col('colorCode', 'Renk Kodu', [], 'RAL 7016', 'Renk kodu.'),
    col('thickness', 'Kalınlık (mm)', ['kalinlik', 'kalinlikmm'], '3', 'Kalınlık, mm.'),
    col('width', 'En (mm)', ['en', 'enmm', 'genislik'], '1500', 'Tabaka eni, mm (tabaka için zorunlu).'),
    col('height', 'Boy (mm)', ['boy', 'boymm', 'yukseklik'], '4050', 'Tabaka boyu, mm (tabaka için zorunlu).'),
    col('measurement', 'Ölçü Türü', ['olcuturu', 'olcu', 'birim'], 'Tabaka', 'Tabaka | Metre | Adet | Kg. Boşsa: en/boy varsa Tabaka, yoksa Adet.'),
    col('quantity', 'Miktar', ['adet', 'stok', 'stokmiktari'], '10', 'Başlangıç stok miktarı (tabakada tam sayı: her tabaka ayrı kalem).'),
    col('warehouse', 'Depo', ['depoadi', 'depokodu'], 'Merkez Depo', 'Depo adı ya da kodu; boşsa varsayılan depo.'),
    col('reorder', 'Kritik Seviye', ['kritikseviye', 'kritikstok', 'minstok', 'minimumstok'], '2', 'Bu miktarın altında uyarı verilir.'),
    col('retailPrice', 'Satış Fiyatı', ['fiyat', 'listefiyati', 'satisfiyati'], '1250,50', 'Liste (perakende) satış fiyatı, TL.'),
    col('sku', 'Stok Kodu', ['stokkodu', 'kod', 'sku'], '', 'Yalnız stokta duran kalemi bulmak için (fiyat güncelleme). Yeni kalemde boş bırakın: kodu sistem verir.'),
  ],
};

/** Dosya başlıklarını kanonik anahtarlara eşler; tanınmayan başlıklar `unknown`a düşer. */
export function mapHeaders(kind: ImportKind, headers: string[]): { map: Record<string, string>; unknown: string[]; missing: string[] } {
  const defs = IMPORT_COLUMNS[kind];
  const map: Record<string, string> = {};
  const unknown: string[] = [];
  for (const h of headers) {
    const k = headerKey(h);
    const def = defs.find((d) => d.aliases.includes(k));
    if (def && !Object.values(map).includes(def.key)) map[h] = def.key;
    else unknown.push(h);
  }
  const have = new Set(Object.values(map));
  const missing = defs.filter((d) => d.required && !have.has(d.key)).map((d) => d.label);
  return { map, unknown, missing };
}

/** Sayı: "1.250,50", "1250,5", "1,5", "3" → sayı; geçersizse NaN. */
export function parseNumber(raw: string): number {
  const s = raw.trim().replace(/\s/g, '');
  if (!s) return NaN;
  let t = s;
  if (s.includes(',') && s.includes('.')) {
    t = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (s.includes(',')) {
    t = s.replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    t = s.replace(/\./g, '');
  }
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}

export function parseMeasurement(raw: string): MeasurementType | null {
  const s = foldTr(raw).replace(/[^a-z0-9]/g, '');
  if (!s) return null;
  if (['tabaka', 'alan', 'm2', 'metrekare', 'plaka', 'area'].includes(s)) return MeasurementType.AREA;
  if (['metre', 'm', 'mt', 'uzunluk', 'rulo', 'serit', 'length'].includes(s)) return MeasurementType.LENGTH;
  if (['adet', 'ad', 'piece'].includes(s)) return MeasurementType.PIECE;
  if (['kg', 'kilo', 'kilogram', 'weight'].includes(s)) return MeasurementType.WEIGHT;
  return null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface PartyData {
  name: string;
  companyName?: string;
  contactName?: string;
  phone?: string;
  email?: string;
  address?: string;
  taxNumber?: string;
  notes?: string;
}

/** Müşteri/tedarikçi satırını doğrular; hata iletilerini döner. */
export function validateParty(v: Record<string, string>): { data: PartyData; errors: string[] } {
  const errors: string[] = [];
  const data: PartyData = { name: (v.name ?? '').trim() };
  if (!data.name) errors.push('Ad boş olamaz.');
  else if (data.name.length > 200) errors.push('Ad en çok 200 karakter olabilir.');
  const opt = (k: keyof PartyData, max: number, label: string) => {
    const x = (v[k] ?? '').trim();
    if (!x) return;
    if (x.length > max) errors.push(`${label} en çok ${max} karakter olabilir.`);
    else (data[k] as string) = x;
  };
  opt('companyName', 200, 'Firma');
  opt('contactName', 200, 'Yetkili');
  opt('address', 500, 'Adres');
  opt('notes', 1000, 'Not');
  opt('phone', 30, 'Telefon');
  opt('email', 200, 'E-posta');
  opt('taxNumber', 20, 'Vergi no');
  if (data.email && !EMAIL_RE.test(data.email)) errors.push('E-posta geçersiz.');
  if (data.name) data.name = formatText('name', data.name);
  if (data.companyName) data.companyName = formatText('name', data.companyName);
  if (data.contactName) data.contactName = formatText('name', data.contactName);
  if (data.address) data.address = formatText('lines', data.address);
  if (data.email) data.email = formatText('email', data.email);
  if (data.taxNumber) data.taxNumber = formatText('tax', data.taxNumber);
  if (data.taxNumber && !/^\d{10,11}$/.test(data.taxNumber.replace(/\s/g, ''))) {
    errors.push('Vergi no 10 ya da 11 rakam olmalı.');
  } else if (data.taxNumber) data.taxNumber = data.taxNumber.replace(/\s/g, '');
  if (data.phone && !/^[0-9+()\-.\s]{7,30}$/.test(data.phone)) errors.push('Telefon geçersiz.');
  else if (data.phone) data.phone = formatText('phone', data.phone);
  return { data, errors };
}

export interface MaterialData {
  category: string;
  brand?: string;
  color?: string;
  colorCode?: string;
  thickness?: number;
  width?: number;
  height?: number;
  measurement: MeasurementType;
  quantity: number;
  warehouse?: string;
  reorder?: number;
  retailPrice?: number;
  sku?: string;
}

/** Malzeme satırını doğrular. `simple`: basit katalog kipinde marka/renk/kalınlık yok sayılır. */
export function validateMaterial(v: Record<string, string>, simple: boolean): { data: MaterialData; errors: string[]; notes: string[] } {
  const errors: string[] = [];
  const notes: string[] = [];
  const category = (v.category ?? '').trim();
  if (!category) errors.push('Tür boş olamaz.');
  else if (category.length > 120) errors.push('Tür en çok 120 karakter olabilir.');

  const num = (key: string, label: string, opts: { max: number; positive?: boolean; int?: boolean }): number | undefined => {
    const raw = (v[key] ?? '').trim();
    if (!raw) return undefined;
    const n = parseNumber(raw);
    if (!Number.isFinite(n)) {
      errors.push(`${label} sayı olmalı ("${raw.slice(0, 20)}").`);
      return undefined;
    }
    if (n < 0 || (opts.positive && n <= 0) || n > opts.max) {
      errors.push(`${label} ${opts.positive ? '0' : '0 (dahil)'} ile ${opts.max} arasında olmalı.`);
      return undefined;
    }
    if (opts.int && !Number.isInteger(n)) {
      errors.push(`${label} tam sayı olmalı.`);
      return undefined;
    }
    return n;
  };
  const width = num('width', 'En', { max: 100_000, positive: true });
  const height = num('height', 'Boy', { max: 100_000, positive: true });
  const thickness = num('thickness', 'Kalınlık', { max: 1000, positive: true });
  const reorder = num('reorder', 'Kritik seviye', { max: 1_000_000 });
  const retailPrice = num('retailPrice', 'Satış fiyatı', { max: 1_000_000_000 });
  const quantity = num('quantity', 'Miktar', { max: 1_000_000 }) ?? 0;

  const rawM = (v.measurement ?? '').trim();
  let measurement = rawM ? parseMeasurement(rawM) : null;
  if (rawM && !measurement) errors.push(`Ölçü türü tanınmadı ("${rawM.slice(0, 20)}"): Tabaka, Metre, Adet ya da Kg.`);
  measurement ??= width && height ? MeasurementType.AREA : MeasurementType.PIECE;
  if (measurement === MeasurementType.AREA) {
    if (!width || !height) errors.push('Tabaka için En ve Boy (mm) zorunlu.');
    if (!Number.isInteger(quantity)) errors.push('Tabakada miktar tam sayı olmalı (her tabaka ayrı kalem).');
    if (quantity > 200) errors.push('Tabakada tek satırda en çok 200 tabaka girilebilir.');
  }
  const sku = (v.sku ?? '').trim();
  if (sku.length > 60) errors.push('Stok kodu en çok 60 karakter olabilir.');

  const detail = { brand: (v.brand ?? '').trim(), color: (v.color ?? '').trim(), colorCode: (v.colorCode ?? '').trim() };
  for (const [k, x] of Object.entries(detail)) if (x.length > 80) errors.push(`${k === 'brand' ? 'Marka' : k === 'color' ? 'Renk' : 'Renk kodu'} en çok 80 karakter olabilir.`);
  if (simple && (detail.brand || detail.color || detail.colorCode || thickness)) {
    notes.push('Basit katalog kipinde marka/renk/kalınlık yok sayılır.');
  }
  return {
    data: {
      category,
      brand: !simple && detail.brand ? detail.brand : undefined,
      color: !simple && detail.color ? detail.color : undefined,
      colorCode: !simple && detail.colorCode ? detail.colorCode : undefined,
      thickness: simple ? undefined : thickness,
      width,
      height,
      measurement,
      quantity,
      warehouse: (v.warehouse ?? '').trim() || undefined,
      reorder,
      retailPrice,
      sku: sku || undefined,
    },
    errors,
    notes,
  };
}
