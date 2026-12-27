import { applyDecorators } from '@nestjs/common';
import { IsDateString, IsOptional, Matches } from 'class-validator';

/** Söz verilen teslim günü: YYYY-MM-DD ve takvimde olan bir gün; boş bırakılabilir, null günü kaldırır. */
export function IsPromisedDay() {
  return applyDecorators(
    IsOptional(),
    Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Söz verilen gün YYYY-AA-GG biçiminde olmalı.' }),
    IsDateString({ strict: true }, { message: 'Söz verilen gün geçerli bir tarih olmalı.' }),
  );
}
