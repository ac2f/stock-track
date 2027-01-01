/**
 * Elle yazılan alanların tek biçimi. Sunucu girişte (InputFormatPipe) ve eski kayıtların geçişinde, arayüz kutudan çıkarken
 * aynı kuralları uygular: frontend/src/lib/textFormat.ts bu dosyanın eşidir, ikisi birlikte değişir.
 * Her işlev tekrarlanabilir: biçimli değeri yine aynı değere çevirir. Anlaşılamayan değer bozulmadan döner.
 */
export type TextKind = 'phone' | 'email' | 'iban' | 'tax' | 'plate' | 'website' | 'name' | 'lines';

const squeeze = (s: string): string => s.replace(/[\s\u00a0]+/g, ' ').trim();

const CC1 = /^[17]/;
const CC2 = /^(2[07]|3[0-469]|4[013-9]|5[1-8]|6[0-6]|8[1246]|9[0-58])/;

/** "05321234567", "+90 532…", "532 123 4567" → "0532 123 45 67"; yurt dışı "+49 30 123456". */
export function formatPhone(raw: string): string {
  const text = squeeze(raw);
  // Dahili no, ikinci numara ya da not yazılmışsa dokunulmaz.
  if (!/^\+?[\d\s()./-]+$/.test(text)) return text;
  let digits = text.replace(/\D/g, '');
  const intl = text.startsWith('+') || digits.startsWith('00');
  if (digits.startsWith('00')) digits = digits.slice(2);
  const local =
    /^90\d{10}$/.test(digits) ? digits.slice(2) : !intl && /^0\d{10}$/.test(digits) ? digits.slice(1) : !intl && digits.length === 10 ? digits : '';
  if (/^[2-9]\d{9}$/.test(local)) return `0${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6, 8)} ${local.slice(8)}`;
  if (!intl || digits.length < 8 || digits.length > 15 || digits.startsWith('90')) return text;
  const groups = text.replace(/^\+|^0\s*0/, '').split(/\D+/).filter(Boolean);
  if (groups.length > 1) return `+${groups.join(' ')}`;
  const cc = CC1.test(digits) ? 1 : CC2.test(digits) ? 2 : 3;
  return `+${digits.slice(0, cc)} ${digits.slice(cc)}`;
}

/** Biçimlenebilmiş numara mı (Veri kontrolü listesi)? Yedi haneli kısa numaralar (444 …) da geçerlidir. */
export const isCleanPhone = (v: string): boolean => /^0\d{3} \d{3} \d{2} \d{2}$/.test(v) || /^\+\d[\d ]{7,}$/.test(v) || /^444 ?\d ?\d{3}$|^444 ?\d{2} ?\d{2}$/.test(v);

export const formatEmail = (raw: string): string => raw.replace(/[\s\u00a0]+/g, '').toLowerCase();

const ibanChars = (raw: string): string => raw.replace(/[\s\u00a0.-]+/g, '').toUpperCase();

/** Uzunluk (TR: 26) ve denetim hanesi (ISO 13616, mod 97). */
export function isValidIban(raw: string): boolean {
  const v = ibanChars(raw);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(v) || (v.startsWith('TR') && !/^TR\d{24}$/.test(v))) return false;
  let rest = 0;
  for (const c of v.slice(4) + v.slice(0, 4)) {
    const n = /\d/.test(c) ? Number(c) : c.charCodeAt(0) - 55;
    rest = (rest * (n > 9 ? 100 : 10) + n) % 97;
  }
  return rest === 1;
}

/** "tr330006…" → "TR33 0006 1005 …"; IBAN'a benzemiyorsa olduğu gibi. */
export function formatIban(raw: string): string {
  const v = ibanChars(raw);
  return /^[A-Z]{2}\d{2}[A-Z0-9]{6,30}$/.test(v) ? v.replace(/(.{4})(?=.)/g, '$1 ') : squeeze(raw);
}

/** Vergi no 10, T.C. kimlik no 11 rakam; aradaki boşluk, nokta ve çizgi silinir. */
export function formatTaxNumber(raw: string): string {
  const v = raw.replace(/[\s\u00a0.\-/]+/g, '');
  return /^\d{10,11}$/.test(v) ? v : squeeze(raw);
}
export const isValidTaxNumber = (v: string): boolean => /^\d{10,11}$/.test(v);

/** "34abc123" → "34 ABC 123"; yabancı plaka ve adla yazılan araç ("Forklift") olduğu gibi. */
export function formatPlate(raw: string): string {
  const m = /^(\d{2})([A-Z]{1,3})(\d{2,5})$/.exec(raw.replace(/[\s\u00a0.-]+/g, '').replace(/[iı]/g, 'I').toUpperCase());
  return m ? `${m[1]} ${m[2]} ${m[3]}` : squeeze(raw);
}

export function formatWebsite(raw: string): string {
  const v = raw.replace(/[\s\u00a0]+/g, '');
  if (!v || /^[a-z][a-z0-9+.-]*:/i.test(v) || !v.includes('.')) return v;
  return `https://${v.replace(/^\/+/, '')}`;
}

/** Adres: satırlar korunur, satır içindeki fazla boşluk silinir. */
const formatLines = (raw: string): string =>
  raw
    .split(/\r?\n/)
    .map(squeeze)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

const FORMATS: Record<TextKind, (raw: string) => string> = {
  phone: formatPhone,
  email: formatEmail,
  iban: formatIban,
  tax: formatTaxNumber,
  plate: formatPlate,
  website: formatWebsite,
  name: squeeze,
  lines: formatLines,
};

export const formatText = (kind: TextKind, raw: string): string => FORMATS[kind](raw);

/** Kaydedilemeyecek değerin nedeni; uygunsa (ya da boşsa) null. */
export function textProblem(kind: TextKind, value: string): string | null {
  if (!value) return null;
  if (kind === 'phone' && !/\d/.test(value)) return 'Telefon numarası rakam içermeli.';
  if (kind === 'iban' && !isValidIban(value)) return 'IBAN hatalı: numarayı kontrol edin (Türkiye: TR ve 24 rakam).';
  if (kind === 'tax' && !isValidTaxNumber(value)) return 'Vergi no 10, T.C. kimlik no 11 rakam olmalı.';
  return null;
}
