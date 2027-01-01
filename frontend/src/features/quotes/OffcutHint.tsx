import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { fetchOffcutMatch, fetchPlate, type OffcutCandidate } from '../../api/materials.api';
import { useDebounced } from '../../hooks/useDebounced';
import { displayPlateName, prettyAutoName, stripNamePlaceholders } from '../../lib/plateLabel';
import { apiErrorMessage, toast } from '../../lib/toast';
import type { Plate } from '../../types';

/** Aday satırı: "Pleksi · Beyaz · 3 mm — 600×500 mm · fire %17". */
export function offcutLabel(c: OffcutCandidate): string {
  const clean = stripNamePlaceholders(c.name);
  const name = c.plate
    ? displayPlateName({ ...c.plate, widthMm: 0, heightMm: 0 })
    : prettyAutoName(clean) ?? (clean || 'Artık');
  return `${name} — ${Math.round(c.widthMm)}×${Math.round(c.heightMm)} mm · fire %${Math.round(c.wasteRatio * 100)}`;
}

/**
 * Artık eşleştirme ipucu: parça seçili tabakadan daha küçük bir stok artığına
 * sığıyorsa önerir; "Kullan" kalemin malzemesini o artıkla değiştirir.
 */
export function OffcutHint({
  plateId,
  widthMm,
  heightMm,
  customerId,
  onPick,
}: {
  plateId?: string;
  widthMm?: number;
  heightMm?: number;
  /** İşleme kaleminde müşterinin kendi artıkları da sayılır. */
  customerId?: string;
  onPick: (plate: Plate) => void;
}) {
  const w = useDebounced(Number(widthMm) || 0, 400);
  const h = useDebounced(Number(heightMm) || 0, 400);
  const [busy, setBusy] = useState('');
  const enabled = !!plateId && w > 0 && h > 0;
  const { data } = useQuery({
    queryKey: ['offcut-match', plateId, w, h, customerId ?? ''],
    queryFn: () => fetchOffcutMatch({ plateId, widthMm: w, heightMm: h, customerId: customerId || undefined }),
    enabled,
    staleTime: 30_000,
    retry: false,
  });
  const list = enabled ? (data ?? []).slice(0, 3) : [];
  if (!list.length) return null;
  const pick = async (c: OffcutCandidate) => {
    setBusy(c.id);
    try {
      onPick(await fetchPlate(c.id));
      toast.success('Kalem artık tabakayla değiştirildi.');
    } catch (e) {
      toast.error(apiErrorMessage(e));
    } finally {
      setBusy('');
    }
  };
  return (
    <details className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 text-sm dark:border-emerald-800 dark:bg-emerald-950/30" data-testid="offcut-hint">
      <summary className="flex min-h-[36px] cursor-pointer items-center font-medium text-emerald-800 dark:text-emerald-300">♻️ Bu parça stoktaki daha küçük bir artığa sığıyor ({list.length}) ▾</summary>
      <ul className="space-y-1 pb-2">
        {list.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1">
              {offcutLabel(c)}
              {c.customerQty > 0 && c.businessQty <= 0 && <span className="ml-1 badge bg-sky-100 text-sky-800">müşterinin</span>}
            </span>
            <button type="button" className="btn-secondary btn-sm" disabled={!!busy} onClick={() => pick(c)}>
              {busy === c.id ? '…' : 'Kullan'}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
