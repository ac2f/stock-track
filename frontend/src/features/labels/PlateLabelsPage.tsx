import { useQueries } from '@tanstack/react-query';
import { useSearchParams, Link } from 'react-router-dom';
import { fetchPlate } from '../../api/materials.api';
import { appUrl, QrCode } from '../../components/QrCode';
import { displayPlateName, plateSizeSummary, stockQtyUnit } from '../../lib/plateLabel';
import { formatNumber } from '../../lib/format';
import type { Plate } from '../../types';

/** Etiketin QR'ı: stok listesinde kalemi stok koduyla (yoksa adıyla) arar. */
export function plateLabelPath(p: Pick<Plate, 'sku' | 'name'>): string {
  const term = (p.sku || p.name || '').trim();
  return `/plates?search=${encodeURIComponent(term)}`;
}

/** Tek seferde yazdırılan en çok kayıt. */
const MAX_IDS = 60;

/** Kimlik listesini adresten okur (en çok 60, tekrarsız). */
const uniqueIds = (raw: string | null) => [
  ...new Set((raw ?? '').split(',').map((s) => s.trim()).filter((s) => /^[0-9a-f-]{36}$/i.test(s))),
];

export function parseLabelIds(raw: string | null): string[] {
  return uniqueIds(raw).slice(0, MAX_IDS);
}

/** Seçilenlerin hepsi yazdırılamıyorsa söylenir (sessizce eksik çıkmasın); hepsi varsa null. */
export function missingText(raw: string | null, shown: number, noun: string): string | null {
  const wanted = uniqueIds(raw).length;
  if (shown >= wanted) return null;
  const failed = Math.min(wanted, MAX_IDS) - shown;
  return [
    wanted > MAX_IDS ? `${wanted} kayıt seçtiniz; tek seferde en çok ${MAX_IDS} ${noun} yazdırılır. Kalanını ayrıca seçip yazdırın.` : '',
    failed > 0 ? `${failed} ${noun} açılamadı; sayfayı yenileyin.` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * Stok etiketleri (yazdırılabilir): her kalem için QR + ad + ölçü + stok kodu.
 * Telefonla okutulunca stok listesinde o kalem açılır.
 */
export function PlateLabelsPage() {
  const [params] = useSearchParams();
  const ids = parseLabelIds(params.get('ids'));
  const copies = Math.min(20, Math.max(1, Number(params.get('copies')) || 1));
  const results = useQueries({
    queries: ids.map((id) => ({ queryKey: ['plate', id], queryFn: () => fetchPlate(id) })),
  });
  const plates = results.map((r) => r.data).filter((p): p is Plate => !!p);
  const loading = results.some((r) => r.isLoading);
  const missing = loading ? null : missingText(params.get('ids'), plates.length, 'etiket');

  return (
    <div className="min-h-screen bg-white p-4 text-slate-900 print:p-0">
      <div className="no-print mb-4 flex flex-wrap items-center gap-2">
        <Link to="/plates" className="btn-secondary btn-sm">
          ← Stok
        </Link>
        <p className="flex-1 text-sm text-slate-600">
          {loading ? 'Yükleniyor…' : `${plates.length} kalem × ${copies} kopya etiket`}
        </p>
        <button type="button" className="btn-primary btn-sm" onClick={() => window.print()} disabled={loading || !plates.length}>
          🖨️ Yazdır
        </button>
      </div>
      {missing && <p className="no-print mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{missing}</p>}
      {!ids.length && <p className="text-sm text-slate-600">Etiket için stoktan kalem seçin.</p>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 print:grid-cols-3 print:gap-1">
        {plates.flatMap((p) =>
          Array.from({ length: copies }, (_, i) => (
            <div
              key={`${p.id}-${i}`}
              className="flex break-inside-avoid items-center gap-2 rounded border border-slate-300 p-2"
              data-testid="plate-label"
            >
              <QrCode value={appUrl(plateLabelPath(p))} size={84} />
              <div className="min-w-0 text-xs leading-tight">
                <p className="line-clamp-3 font-semibold">{displayPlateName(p)}</p>
                <p className="mt-1">{plateSizeSummary(p) || '—'}</p>
                {p.sku && <p className="mt-1 font-mono">{p.sku}</p>}
                {p.measurementType !== 'area' && (
                  <p className="mt-1 text-slate-600">Stok: {formatNumber(p.quantityInStock)} {stockQtyUnit(p.measurementType)}</p>
                )}
              </div>
            </div>
          )),
        )}
      </div>
    </div>
  );
}
