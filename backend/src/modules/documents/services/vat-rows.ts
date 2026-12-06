import { vatBreakdownOf } from '../../../common/money/vat-doc';

interface VatDoc {
  vatMode?: string | null;
  netTotal?: number | string | null;
  vatTotal?: number | string | null;
  withholdingTotal?: number | string | null;
  items?: Parameters<typeof vatBreakdownOf>[0] | null;
}

/** Belgede KDV var mı? (yoksa belge eski biçimiyle, tek satır toplamla basılır) */
export function hasVat(doc: VatDoc): boolean {
  return !!doc.vatMode && doc.vatMode !== 'none';
}

/**
 * Belge altlığındaki KDV dökümü satırları: matrah, oran başına KDV, tevkifat. Genel toplam / ödenecek satırını
 * çağıran ekler (belgeye göre toplam alanı farklıdır). `fmt`: tutar biçimleyici.
 */
export function vatFootRows(doc: VatDoc, fmt: (n: number) => string): [string, string][] {
  if (!hasVat(doc)) return [];
  const rows: [string, string][] = [['Matrah (KDV hariç)', fmt(Number(doc.netTotal ?? 0))]];
  for (const b of vatBreakdownOf(doc.items ?? [])) {
    rows.push([`KDV %${String(b.vatRate).replace('.', ',')}`, fmt(b.vat)]);
  }
  if (Number(doc.withholdingTotal ?? 0) > 0) {
    rows.push(['KDV tevkifatı', `−${fmt(Number(doc.withholdingTotal))}`]);
  }
  return rows;
}
