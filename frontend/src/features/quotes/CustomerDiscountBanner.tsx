import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { fetchPricingProfile, type PricingProfile } from '../../api/customers.api';
import { formatMoney } from '../../lib/format';

/** İndirimin kaynağı: "Bayi %10 + Gümüş %2". */
export function discountSummary(p: PricingProfile): string {
  const parts: string[] = [];
  if (p.listPercent > 0) parts.push(`${p.listSource === 'custom' ? 'Özel' : p.segmentLabel ?? 'Liste'} %${p.listPercent}`);
  if (p.tier) parts.push(`${p.tier.name} %${p.tier.discountPercent}`);
  return parts.join(' + ');
}

/** Birim fiyatı indirimle düşürür (kuruşa yuvarlı). */
export function discounted(price: number, percent: number): number {
  return Math.round(Number(price) * (1 - percent / 100) * 100) / 100;
}

/**
 * Alıcı seçilince grup liste indirimi + sadakat kademesi gösterilir; "Fiyatlara uygula"
 * tüm kalemlerin birim fiyatını bir kez düşürür (teklif notuna da yazılır).
 */
export function CustomerDiscountBanner({
  customerId,
  onApply,
}: {
  customerId?: string;
  onApply: (percent: number, summary: string) => void;
}) {
  const [appliedFor, setAppliedFor] = useState('');
  const { data } = useQuery({
    queryKey: ['pricing-profile', customerId],
    queryFn: () => fetchPricingProfile(customerId as string),
    enabled: !!customerId,
    staleTime: 60_000,
    retry: false,
  });
  if (!customerId || !data) return null;
  const hasDiscount = data.totalPercent > 0;
  if (!hasDiscount && !data.nextTier) return null;
  const applied = appliedFor === customerId;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-violet-200 bg-violet-50 p-3 text-sm dark:border-violet-800 dark:bg-violet-950/30" data-testid="customer-discount">
      <span className="min-w-0 flex-1">
        {hasDiscount ? (
          <>
            🏷️ <b>Müşteri indirimi %{data.totalPercent}</b> ({discountSummary(data)})
          </>
        ) : (
          <>🏷️ Müşteri indirimi yok</>
        )}
        {data.nextTier && (
          <span className="ml-1 text-xs text-slate-600">
            · {data.nextTier.name} kademesine {formatMoney(data.nextTier.remaining)} ciro kaldı (%{data.nextTier.discountPercent})
          </span>
        )}
      </span>
      {hasDiscount &&
        (applied ? (
          <span className="badge bg-emerald-100 text-emerald-800">uygulandı</span>
        ) : (
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => {
              setAppliedFor(customerId);
              onApply(data.totalPercent, discountSummary(data));
            }}
          >
            Fiyatlara uygula
          </button>
        ))}
    </div>
  );
}
