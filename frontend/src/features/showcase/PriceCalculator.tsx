import { magnetic } from '../../components/motion/pointerEffects';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { publicShowcase, type PublicPriceTier, type PublicPriceType } from '../../api/showcase.api';
import { formatMoney } from '../../lib/format';
import { QuoteRequestForm } from './QuoteRequestForm';
import { NumberInput } from '../../components/ui/NumberInput';

const UNIT: Record<string, string> = { area: 'm²', length: 'metre', piece: 'adet', time: 'saat', weight: 'kg' };

/** Ölçüye uyan kademe (ölçü sorulmuyorsa ilk kademe); teklifteki gibi alt sınır dahil, üst sınır hariç. */
export function pickTier(t: Pick<PublicPriceType, 'measureLabel' | 'tiers'>, measure: number | null): PublicPriceTier | null {
  if (!t.tiers.length) return null;
  if (!t.measureLabel) return t.tiers[0];
  if (measure == null || !Number.isFinite(measure)) return null;
  return (
    t.tiers.find((x) => (x.minMeasure == null || measure >= x.minMeasure) && (x.maxMeasure == null || measure < x.maxMeasure)) ?? null
  );
}

/** Tahmini tutar (kuruşa yuvarlı). */
export function estimate(tier: PublicPriceTier | null, qty: number): number | null {
  if (!tier || !(qty > 0)) return null;
  return Math.round(tier.price * qty * 100) / 100;
}

/**
 * 🧮 Vitrin fiyat hesaplayıcı: işletmenin "vitrine koy" dediği hizmetler için tahmini fiyat.
 * Kesin fiyat için WhatsApp'tan hesaplanan bilgiyle yazılır ya da (işletme açtıysa) buradan teklif istenir.
 */
export function PriceCalculator({ slug, whatsappLink, requestTo }: { slug: string; whatsappLink?: string | null; /** Teklif isteği alan işletmenin adı (almıyorsa null). */ requestTo?: string | null }) {
  const { data } = useQuery({ queryKey: ['public-prices', slug], queryFn: () => publicShowcase.prices(slug), retry: false, staleTime: 300_000 });
  const [typeId, setTypeId] = useState('');
  const [measure, setMeasure] = useState('');
  const [qty, setQty] = useState('1');
  const types = data ?? [];
  if (!types.length) return null;
  const t = types.find((x) => x.id === typeId) ?? types[0];
  const tier = pickTier(t, measure === '' ? null : Number(measure));
  const unit = UNIT[tier?.unit ?? t.unit] ?? '';
  const total = estimate(tier, Number(qty));
  const msg =
    total != null && tier
      ? `Merhaba, vitrin sayfanızdan fiyat hesapladım: ${t.name}${t.measureLabel && measure ? ` (${t.measureLabel}: ${measure})` : ''} — ${qty} ${unit} ≈ ${formatMoney(total, tier.currency)}. Teklif alabilir miyim?`
      : '';
  return (
    <section className="card space-y-3" aria-label="Fiyat hesapla">
      <h2 className="text-base font-semibold">🧮 Fiyat hesapla</h2>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="block sm:col-span-3">
          <span className="label">Hizmet</span>
          <select className="input" value={t.id} onChange={(e) => { setTypeId(e.target.value); setMeasure(''); }}>
            {types.map((x) => (
              <option key={x.id} value={x.id}>
                {x.group} · {x.name}
              </option>
            ))}
          </select>
        </label>
        {t.measureLabel && (
          <label className="block">
            <span className="label">{t.measureLabel}</span>
            <NumberInput className="input" inputMode="decimal" min={0} value={measure} onChange={(e) => setMeasure(e.target.value)} />
          </label>
        )}
        <label className="block">
          <span className="label">Miktar ({unit || 'adet'})</span>
          <NumberInput className="input" inputMode="decimal" min={0} value={qty} onChange={(e) => setQty(e.target.value)} />
        </label>
        <div className="flex flex-col justify-end">
          <span className="label">Tahmini tutar</span>
          <p className="text-xl font-bold tabular-nums" aria-live="polite">
            {total != null && tier ? formatMoney(total, tier.currency) : '—'}
          </p>
        </div>
      </div>
      {tier && <p className="text-xs text-slate-500">{tier.name}: {formatMoney(tier.price, tier.currency)} / {unit}</p>}
      {t.measureLabel && measure !== '' && !tier && <p className="text-xs text-amber-700">Bu ölçü için fiyat yok; işletmeye sorun.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex-1 text-xs text-slate-500">Tahmini fiyattır; malzeme, montaj ve KDV durumuna göre değişebilir. Bağlayıcı teklif değildir; kesin fiyat için işletmeden teklif alın.</p>
        {whatsappLink && msg && (
          <a ref={magnetic} className="btn-success btn-sm" href={`${whatsappLink}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener noreferrer">
            💬 Bu fiyatla teklif iste
          </a>
        )}
      </div>
      {requestTo && (
        <QuoteRequestForm
          slug={slug}
          shopName={requestTo}
          serviceTypeId={t.id}
          measure={t.measureLabel && measure !== '' ? Number(measure) : null}
          quantity={Number(qty)}
          summary={[t.name, t.measureLabel && measure !== '' ? `${t.measureLabel}: ${measure}` : null, `${qty || 0} ${unit || 'adet'}`, total != null && tier ? `≈ ${formatMoney(total, tier.currency)}` : null].filter(Boolean).join(' · ')}
        />
      )}
    </section>
  );
}
