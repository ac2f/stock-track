import type { MaterialPlate } from './entities/material-plate.entity';
import type { MaterialTemplate } from './entities/material-template.entity';
import { usedTemplateName } from './plate-name.util';

type Num = number | string | null | undefined;

/** Teklif / satış kalemi ya da işleme işi: malzeme adının üretildiği alanlar. */
export interface MaterialLine {
  plate?: MaterialPlate | null;
  itemName?: string | null;
  template?: MaterialTemplate | null;
  nameAuto?: boolean | null;
  widthMm?: Num;
  heightMm?: Num;
  billingUnit?: string | null;
}

/**
 * Kalemin her yerde (teklif ekranı, PDF, paylaşım sayfası, satış, cari ekstresi) görünen malzeme adı:
 *  - stoklu kalem: malzemenin adı, KULLANILAN ebatla;
 *  - stoksuz kalem, ad türden (nameAuto): türün adı kalemin ebadıyla (saklı ad değil);
 *  - serbest ad: yazıldığı gibi.
 */
export function lineMaterialName(it: MaterialLine, fallback = 'Malzeme'): string {
  const used = { widthMm: it.widthMm, heightMm: it.heightMm, unit: it.billingUnit };
  if (it.plate) return it.plate.usedName ? it.plate.usedName(used) : it.plate.name;
  if (it.nameAuto && it.template) return usedTemplateName(it.template, used);
  return it.itemName?.trim() || fallback;
}
