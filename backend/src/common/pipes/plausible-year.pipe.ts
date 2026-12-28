import { ArgumentMetadata, BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

const DATE_KEY = /(date|until|asof|by|at|on|from|to|since)$/i;
const ISO_DATE = /^(\d{4})-\d{2}-\d{2}(T.*)?$/;
const MIN_YEAR = 1900;
const MAX_YEAR = 2100;

/**
 * Tarih kutusunda yılı "26" yazan kullanıcıdan 0026 yılı gelir. Geçerli bir ISO tarihi olduğundan kaydediliyor;
 * satış ve ödeme dönem raporlarına girmiyor, teklif "TKF-26-0001" numarasını alıyordu. Yalnız gövdedeki tarih
 * alanlarına bakılır; sorgudaki süzgeçlere dokunulmaz.
 */
@Injectable()
export class PlausibleYearPipe implements PipeTransform {
  transform(value: unknown, meta: ArgumentMetadata): unknown {
    if (meta.type === 'body') assertPlausibleYears(value);
    return value;
  }
}

export function assertPlausibleYears(value: unknown, depth = 0): void {
  if (depth > 32 || value === null || typeof value !== 'object' || Buffer.isBuffer(value)) return;
  for (const [key, v] of Object.entries(value)) {
    if (typeof v !== 'string') {
      assertPlausibleYears(v, depth + 1);
      continue;
    }
    const year = DATE_KEY.test(key) ? ISO_DATE.exec(v)?.[1] : undefined;
    if (year && (Number(year) < MIN_YEAR || Number(year) > MAX_YEAR)) {
      throw new BadRequestException(`Tarihin yılı hatalı görünüyor (${year}). Yılı dört haneli yazın, ör. ${new Date().getFullYear()}.`);
    }
  }
}
