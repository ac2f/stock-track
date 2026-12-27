import { trDateText } from '../../../common/utils/tr-day.util';
import { ResolvedBusiness } from '../../settings/settings.service';
import { forOwnerEyes, type OwnerMaterialsView } from '../../stock/owner-materials.service';
import type { DocModel } from './document-model';

type Entry = OwnerMaterialsView['entries'][number];

const num = (n: number) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(n);
const size = (w: number, h: number) => `${Math.round(w)}×${Math.round(h)} mm`;

const amount = (e: Entry): string => {
  const cut = [e.cutWidthMm ? `enden ${Math.round(e.cutWidthMm)} mm` : '', e.cutHeightMm ? `boydan ${Math.round(e.cutHeightMm)} mm` : ''].filter(Boolean);
  if (cut.length) return cut.join(', ');
  return `${e.quantity > 0 ? '+' : '−'}${num(Math.abs(e.quantity))} ${e.isSheet ? 'tabaka' : e.unit}`;
};

const left = (e: Entry): string => {
  if (!e.leftQuantity) return 'bitti';
  return e.isSheet ? size(e.leftWidthMm, e.leftHeightMm) : `${num(e.leftQuantity)} ${e.unit}`;
};

/**
 * Müşteriye verilen malzeme dökümü: elde kalan ve hareketler. Tutar, fire ve başka müşterinin adı yazılmaz
 * (malı başkasına satıldıysa yalnız "Satıldı"; o kişinin teklif numarası da çıkmaz).
 */
export function ownerMaterialsDoc(
  business: ResolvedBusiness & { logoPng?: Buffer | null },
  customer: { name: string; companyName?: string | null },
  view: OwnerMaterialsView,
  now: Date,
): DocModel {
  return {
    business,
    docTitle: 'MALZEME DÖKÜMÜ',
    pageTitle: `Malzeme dökümü ${customer.name}`,
    meta: [['Tarih', trDateText(now)]],
    parties: [{ label: 'Malzemenin sahibi', lines: [customer.name, customer.companyName ?? ''].filter(Boolean) }],
    sections: [
      {
        title: 'Elimizde kalan',
        headers: ['Malzeme', 'Miktar', 'Ebat'],
        rows: view.remaining.map((r) => [
          r.name,
          `${num(r.quantity)} ${r.isSheet ? 'tabaka' : r.unit}`,
          r.isSheet ? size(r.widthMm, r.heightMm) : '',
        ]),
      },
      {
        title: 'Hareketler',
        headers: ['Tarih', 'Hareket', 'Gelen / düşen', 'Sonra kalan'],
        aligns: ['left', 'left', 'right', 'right'],
        // Ekranda yeni üstte; kâğıtta ekstre gibi eskiden yeniye okunur.
        rows: forOwnerEyes(view).entries.reverse().map((e) => [
          trDateText(e.day ? new Date(`${e.day}T12:00:00Z`) : e.at),
          [e.label, e.jobName ?? e.name, e.quoteNo].filter(Boolean).join(' · '),
          amount(e),
          left(e),
        ]),
      },
    ],
  };
}
