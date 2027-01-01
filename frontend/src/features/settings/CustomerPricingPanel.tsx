import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { SEGMENT_LABELS, type LoyaltyTier } from '../../api/customers.api';
import { fetchCustomerPricing, updateCustomerPricing, type CustomerPricingSettings } from '../../api/settings.api';
import { LoadingBlock, Spinner } from '../../components/ui/Loading';
import { changedFields } from '../../lib/changedFields';
import { apiErrorMessage, toast } from '../../lib/toast';
import type { CustomerSegment } from '../../types';
import { NumberInput } from '../../components/ui/NumberInput';

type TierDraft = { name: string; minTurnover: string; discountPercent: string };

/** Kademe taslaklarını kaydedilecek biçime çevirir (eksik satırlar atılır). */
export function tiersFromDraft(rows: TierDraft[]): LoyaltyTier[] {
  return rows
    .map((r) => ({ name: r.name.trim(), minTurnover: Number(r.minTurnover), discountPercent: Number(r.discountPercent) }))
    .filter((t) => t.name && t.minTurnover > 0 && t.discountPercent > 0);
}

/**
 * Müşteri grupları (fiyat listeleri) ve sadakat kademeleri. Teklif formunda alıcı seçilince
 * toplam indirim gösterilir ve tek tıkla fiyatlara uygulanır.
 */
export function CustomerPricingPanel({ active }: { active: boolean }) {
  const qc = useQueryClient();
  const { data, isError } = useQuery({ queryKey: ['settings', 'customer-pricing'], queryFn: fetchCustomerPricing, enabled: active });
  const [seg, setSeg] = useState<Record<string, string>>({});
  const [tiers, setTiers] = useState<TierDraft[]>([]);
  // Formun geldiği hâl: indirimler ve kademeler ayrı ayrı, yalnız değişen bölüm gider.
  const [opened, setOpened] = useState<CustomerPricingSettings>();
  useEffect(() => {
    if (!data) return;
    setOpened(data);
    setSeg(Object.fromEntries(Object.entries(data.segmentDiscounts).map(([k, v]) => [k, String(v)])));
    setTiers(data.loyaltyTiers.map((t) => ({ name: t.name, minTurnover: String(t.minTurnover), discountPercent: String(t.discountPercent) })));
  }, [data]);
  const mut = useMutation({
    mutationFn: () =>
      updateCustomerPricing(
        changedFields<Partial<CustomerPricingSettings>>(opened!, {
          segmentDiscounts: Object.fromEntries(Object.entries(seg).filter(([, v]) => Number(v) > 0).map(([k, v]) => [k, Number(v)])),
          loyaltyTiers: tiersFromDraft(tiers),
        }),
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['settings', 'customer-pricing'] });
      qc.invalidateQueries({ queryKey: ['pricing-profile'] });
      toast.success('Müşteri grupları kaydedildi.');
    },
    onError: (e) => toast.error(apiErrorMessage(e)),
  });
  const setTier = (i: number, p: Partial<TierDraft>) => setTiers((t) => t.map((x, k) => (k === i ? { ...x, ...p } : x)));

  // Kayıt gelmeden form gösterilmez: boş formu kaydetmek bütün indirimleri ve kademeleri silerdi.
  if (isError) return <p className="text-sm text-red-600">Müşteri grupları yüklenemedi. Sayfayı yenileyip tekrar deneyin.</p>;
  if (!data) return <LoadingBlock rows={3} />;

  return (
    <div className="space-y-4">
      <div className="space-y-2 rounded-xl border border-slate-200 p-3">
        <p className="text-sm font-semibold">Grup liste indirimleri (%)</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(Object.keys(SEGMENT_LABELS) as CustomerSegment[]).map((k) => (
            <label key={k} className="block">
              <span className="label">{SEGMENT_LABELS[k]}</span>
              <NumberInput
                className="input"
                inputMode="decimal"
                min={0}
                max={60}
                step="0.5"
                placeholder="0"
                value={seg[k] ?? ''}
                onChange={(e) => setSeg((s) => ({ ...s, [k]: e.target.value }))}
              />
            </label>
          ))}
        </div>
        <p className="text-xs text-slate-500">Müşterinin grubu cari düzenleme formundan seçilir; müşteriye özel % grubun yerine geçer.</p>
      </div>

      <div className="space-y-2 rounded-xl border border-slate-200 p-3">
        <p className="text-sm font-semibold">Sadakat kademeleri (son 12 ay cirosu)</p>
        {tiers.length === 0 && <p className="text-xs text-slate-500">Kademe yok. Örn. "Gümüş" 50.000 TL ciroda %2.</p>}
        {tiers.map((t, i) => (
          <div key={i} className="grid grid-cols-[1fr_1fr_6rem_auto] items-end gap-2">
            <label className="block">
              <span className="label">Ad</span>
              <input className="input" value={t.name} maxLength={40} onChange={(e) => setTier(i, { name: e.target.value })} />
            </label>
            <label className="block">
              <span className="label">Ciro eşiği (TL)</span>
              <NumberInput money className="input" inputMode="numeric" min={0} value={t.minTurnover} onChange={(e) => setTier(i, { minTurnover: e.target.value })} />
            </label>
            <label className="block">
              <span className="label">İndirim %</span>
              <NumberInput className="input" inputMode="decimal" min={0} max={60} step="0.5" value={t.discountPercent} onChange={(e) => setTier(i, { discountPercent: e.target.value })} />
            </label>
            <button type="button" className="btn-danger-soft btn-sm mb-1" aria-label={`${t.name || 'Kademe'} sil`} onClick={() => setTiers((x) => x.filter((_, k) => k !== i))}>
              Sil
            </button>
          </div>
        ))}
        {tiers.length < 8 && (
          <button type="button" className="btn-secondary btn-sm" onClick={() => setTiers((x) => [...x, { name: '', minTurnover: '', discountPercent: '' }])}>
            + Kademe ekle
          </button>
        )}
        <p className="text-xs text-slate-500">Toplam indirim = liste indirimi + ulaşılan kademe (en çok %60). Teklif formunda alıcı seçilince önerilir.</p>
      </div>

      <button type="button" className="btn-primary" disabled={mut.isPending} onClick={() => mut.mutate()}>
        {mut.isPending && <Spinner />}
        Kaydet
      </button>
    </div>
  );
}
