/** Arama ve WhatsApp bağlantıları. Kayıtlı telefon "0532 123 45 67" biçimindedir; bağlantı ülke kodlu rakam ister. */

/** Metindeki ilk numara: yanındaki not, dahili no ya da ikinci numara atılır. */
const firstNumber = (raw?: string | null): string => (raw ?? '').match(/\+?\(?\d[\d\s().-]{5,}/)?.[0].trim() ?? '';

/** wa.me numarası (0532… / 532… / +90532… → 90532…; +49 30… ve 0049 30… → 4930…). Kullanılamayan numarada boş. */
export function waPhone(phone?: string | null): string {
  const text = firstNumber(phone);
  const d = text.replace(/\D/g, '');
  const intl = text.startsWith('+') ? d : d.startsWith('00') ? d.slice(2) : '';
  if (intl) return intl.length >= 8 && intl.length <= 15 ? intl : '';
  if (d.startsWith('90') && d.length >= 12) return d.slice(0, 12);
  if (d.startsWith('0') && d.length >= 11) return `9${d.slice(0, 11)}`;
  return d.length === 10 ? `90${d}` : '';
}

/** Numara yoksa WhatsApp kişi seçtirir. */
export const waLink = (phone: string | null | undefined, text?: string): string =>
  `https://wa.me/${waPhone(phone)}${text ? `?text=${encodeURIComponent(text)}` : ''}`;

export const telHref = (phone: string): string => `tel:${(firstNumber(phone) || phone).replace(/[^\d+]/g, '')}`;
