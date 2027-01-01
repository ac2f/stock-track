import { ArgumentMetadata, BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { formatText, TextKind, textProblem } from '../utils/text-format.util';

/** Alan adı → biçim. Aynı ad bütün formlarda aynı şeyi taşır. */
export const FIELD_KINDS: Record<string, TextKind> = {
  phone: 'phone',
  businessPhone: 'phone',
  supportPhone: 'phone',
  contactPhone: 'phone',
  whatsapp: 'phone',
  email: 'email',
  supportEmail: 'email',
  contactEmail: 'email',
  iban: 'iban',
  taxNumber: 'tax',
  taxId: 'tax',
  businessTaxNo: 'tax',
  plateNumber: 'plate',
  website: 'website',
  name: 'name',
  fullName: 'name',
  companyName: 'name',
  contactName: 'name',
  contactPerson: 'name',
  legalName: 'name',
  businessName: 'name',
  address: 'lines',
  addressLine: 'lines',
  businessAddress: 'lines',
};
/** Yerel sunucunun yolladığı kayıtlar olduğu gibi işlenir (asıl uca yeniden gönderilirken biçimlenir). */
const RAW_BODIES = new Set(['PushDto', 'RowsDto']);
const SKIP_KEYS = new Set(['attributes', 'defaultAttributes', 'definition', 'csv', 'permissions']);

/** Telefon, e-posta, IBAN, vergi no, plaka, web adresi, ad ve adresi tek biçime çevirir. Doğrulamadan ÖNCE çalışır. */
@Injectable()
export class InputFormatPipe implements PipeTransform {
  transform(value: unknown, meta: ArgumentMetadata): unknown {
    if (meta.type === 'body' && !RAW_BODIES.has(meta.metatype?.name ?? '')) formatFields(value);
    return value;
  }
}

export function formatFields(value: unknown, depth = 0): void {
  if (depth > 12 || !value || typeof value !== 'object' || Buffer.isBuffer(value)) return;
  if (Array.isArray(value)) {
    for (const v of value) formatFields(v, depth + 1);
    return;
  }
  const obj = value as Record<string, unknown>;
  for (const [key, v] of Object.entries(obj)) {
    if (SKIP_KEYS.has(key)) continue;
    const kind = Object.prototype.hasOwnProperty.call(FIELD_KINDS, key) ? FIELD_KINDS[key] : undefined;
    if (typeof v !== 'string') formatFields(v, depth + 1);
    else if (kind) {
      const text = formatText(kind, v);
      const problem = textProblem(kind, text);
      if (problem) throw new BadRequestException(problem);
      obj[key] = text;
    }
  }
}
