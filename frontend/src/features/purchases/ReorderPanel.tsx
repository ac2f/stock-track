import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { fetchReorderSuggestions, type ReorderGroup } from '../../api/materials.api';
import { displayPlateName, prettyAutoName, stockQtyUnit, stripNamePlaceholders } from '../../lib/plateLabel';
import type { Plate } from '../../types';
import { formatMoney, formatNumber } from '../../lib/format';
import { toast } from '../../lib/toast';
import { waLink, waPhone } from '../quotes/QuoteFollowUp';

/** Kalemin adı; tabakada kesilmiş kalanın değil, sipariş edilecek tam tabakanın ebadıyla. */
function lineName(l: { name: string; plate?: Plate; sheetWidthMm?: number | null; sheetHeightMm?: number | null }): string {
  const variant = l.plate?.variant?.trim();
  const withVariant = (s: string) =>
    variant && !s.toLocaleLowerCase('tr').includes(variant.toLocaleLowerCase('tr')) ? `${s} · ${variant}` : s;
  if (l.plate && l.sheetWidthMm && l.sheetHeightMm) {
    const base = withVariant(displayPlateName({ ...l.plate, widthMm: 0, heightMm: 0 }));
    const written = new RegExp(`${l.sheetWidthMm}\\s*[x×]\\s*${l.sheetHeightMm}`, 'i').test(base);
    return written ? base : `${base} · ${l.sheetWidthMm}×${l.sheetHeightMm} mm`;
  }
  if (l.plate) return withVariant(displayPlateName(l.plate));
  const clean = stripNamePlaceholders(l.name);
  return prettyAutoName(clean) ?? (clean || 'Malzeme');
}

/** Tedarikçiye gönderilecek sipariş metni. */
export function orderText(g: ReorderGroup, shopName?: string): string {
  const lines = g.lines.map((l) => `• ${lineName(l)}${l.sku ? ` (${l.sku})` : ''} — ${formatNumber(l.suggestedQty)} ${stockQtyUnit(l.plate?.measurementType)}`);
  const hello = g.supplier ? `Merhaba ${g.supplier.name},` : 'Merhaba,';
  return [hello, `${shopName ? `${shopName} olarak ` : ''}aşağıdaki ürünleri sipariş etmek istiyoruz:`, ...lines, 'Teşekkürler.'].join('\n');
}

/**
 * Satın alma önerisi: sipariş seviyesinin altına düşen kalemler, son alındığı
 * tedarikçiye göre gruplu. Sipariş metni kopyalanır ya da WhatsApp'tan gönderilir.
 */
export function ReorderPanel() {
  const [open, setOpen] = useState(false);
  const { data } = useQuery({ queryKey: ['reorder-suggestions'], queryFn: fetchReorderSuggestions, retry: false });
  const groups = data ?? [];
  const count = groups.reduce((n, g) => n + g.lines.length, 0);
  if (!count) return null;
  const copy = async (g: ReorderGroup) => {
    try {
      await navigator.clipboard.writeText(orderText(g));
      toast.success('Sipariş metni kopyalandı.');
    } catch {
      toast.error('Kopyalanamadı.');
    }
  };
  return (
    <section className="card border-amber-300 bg-amber-50/60 dark:border-amber-700 dark:bg-amber-950/20" aria-label="Satın alma önerisi">
      <button type="button" className="flex w-full items-center justify-between gap-2 text-left" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="font-semibold">⚠️ Azalan stok: {count} kalem sipariş seviyesinin altında</span>
        <span className="text-sm text-amber-800 dark:text-amber-300">{open ? 'Gizle' : 'Satın alma önerisi'}</span>
      </button>
      {open && (
        <div className="mt-3 space-y-3">
          {groups.map((g) => (
            <div key={g.supplier?.id ?? 'none'} className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <p className="flex-1 font-semibold">{g.supplier ? g.supplier.name : 'Tedarikçisi bilinmeyen'}</p>
                {g.estimatedTotal > 0 && <span className="text-sm text-slate-600">≈ {formatMoney(g.estimatedTotal)}</span>}
                <button type="button" className="btn-secondary btn-sm" onClick={() => copy(g)}>
                  📋 Kopyala
                </button>
                {g.supplier?.phone && waPhone(g.supplier.phone) && (
                  <a className="btn-success btn-sm" href={waLink(g.supplier.phone, orderText(g))} target="_blank" rel="noopener noreferrer">
                    WhatsApp
                  </a>
                )}
              </div>
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-slate-500">
                  <tr>
                    <th className="py-1 font-medium">Kalem</th>
                    <th className="py-1 text-right font-medium">Stok / seviye</th>
                    <th className="py-1 text-right font-medium">Öneri</th>
                    <th className="hidden py-1 text-right font-medium sm:table-cell">Son fiyat</th>
                  </tr>
                </thead>
                <tbody>
                  {g.lines.map((l) => (
                    <tr key={l.plateId} className="border-t border-slate-100 dark:border-slate-800">
                      <td className="py-1 pr-2">
                        {lineName(l)}
                        {l.sku && <span className="ml-1 font-mono text-xs text-slate-500">{l.sku}</span>}
                      </td>
                      <td className="py-1 text-right tabular-nums">
                        {formatNumber(l.quantityInStock)} / {formatNumber(l.reorderLevel)}
                      </td>
                      <td className="py-1 text-right font-semibold tabular-nums">{formatNumber(l.suggestedQty)} {stockQtyUnit(l.plate?.measurementType)}</td>
                      <td className="hidden py-1 text-right tabular-nums sm:table-cell">
                        {l.lastUnitPrice != null ? formatMoney(l.lastUnitPrice) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
          <p className="text-xs text-slate-500">Öneri, stoğu sipariş seviyesinin iki katına tamamlar. Seviye stok kaleminden değiştirilir.</p>
        </div>
      )}
    </section>
  );
}
