import { useMemo } from 'react';
import type { MeasurementType, QuoteItemInput } from '../../types';
import type { ServiceCatalog, ServiceType } from '../../api/services.api';
import { pickTier, tierRange, UNIT_SHORT } from '../../lib/services';
import { NumberInput } from '../../components/ui/NumberInput';
import { useQuoteMoney } from './quoteMoney';
import { currencySymbol } from '../../lib/money';


/**
 * Teklifte hizmet kalemi: hizmeti seç (gruplu liste), gerekiyorsa ölçüyü yaz (ör. harf boyu) —
 * uygun fiyat kademesi ve fiyatı kendiliğinden gelir; kademe ve fiyat elle de değiştirilebilir.
 * Onaylanınca iş olarak kuyruğa düşer.
 */
export function ServiceLineCard({
  item,
  catalog,
  onChange,
  hidePrice,
}: {
  /** Toplam fiyatlı teklif: birim fiyat ve tutar gösterilmez. */
  hidePrice?: boolean;
  item: QuoteItemInput;
  catalog: ServiceCatalog | undefined;
  onChange: (patch: Partial<QuoteItemInput>) => void;
}) {
  const money = useQuoteMoney();
  const types = useMemo(() => catalog?.groups.flatMap((g) => g.types) ?? [], [catalog]);
  const type = types.find((t) => t.id === item.serviceTypeId);
  const tier = type?.tiers.find((t) => t.id === item.serviceTierId) ?? null;
  const unit: MeasurementType = (tier?.unit ?? type?.unit ?? item.billingUnit ?? 'piece') as MeasurementType;
  const measureUnit = type?.measureLabel?.match(/\(([^)]+)\)/)?.[1] ?? '';

  /** Hizmet / ölçü değişince: uyan kademe ve onun fiyatı, birimi, adı. */
  const apply = (t: ServiceType | undefined, measure: number | undefined, tierId?: string) => {
    if (!t) {
      onChange({ serviceTypeId: undefined, serviceTierId: undefined, itemName: undefined });
      return;
    }
    const chosen = tierId ? t.tiers.find((x) => x.id === tierId) ?? null : pickTier(t.tiers, t.measureLabel ? measure : undefined);
    onChange({
      serviceTypeId: t.id,
      serviceTierId: chosen?.id,
      measureValue: t.measureLabel ? measure : undefined,
      billingUnit: (chosen?.unit ?? t.unit) as MeasurementType,
      unitPrice: chosen ? Number(chosen.price) : 0,
      itemName: chosen ? `${t.name} — ${chosen.name}` : t.name,
    });
  };

  const listed = !!type?.isActive && !!catalog?.groups.some((g) => g.types.includes(type));

  const noTier = !!type && !!type.measureLabel && item.measureValue != null && !tier;

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block min-w-0 sm:col-span-2">
          <span className="label">Hizmet</span>
          <select
            className="input"
            value={item.serviceTypeId ?? ''}
            onChange={(e) => apply(types.find((t) => t.id === e.target.value), item.measureValue)}
          >
            <option value="">{catalog ? 'Hizmet seçin…' : 'Yükleniyor…'}</option>
            {/* Teklifte duran ama silinmiş ya da kapatılmış hizmet: kalem kendi adıyla görünür. */}
            {catalog && item.serviceTypeId && !listed && <option value={item.serviceTypeId}>{type?.name ?? item.itemName ?? 'Silinmiş hizmet'}</option>}
            {catalog?.groups
              .filter((g) => g.types.some((t) => t.isActive))
              .map((g) => (
                <optgroup key={g.id} label={g.name}>
                  {g.types
                    .filter((t) => t.isActive)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </optgroup>
              ))}
          </select>
        </label>
        {type?.measureLabel && (
          <label className="block min-w-0">
            <span className="label">{type.measureLabel}</span>
            <NumberInput
              className="input"
              inputMode="decimal"
              min={0}
              step="any"
              value={item.measureValue ?? ''}
              onChange={(e) => apply(type, e.target.value === '' ? undefined : Number(e.target.value))}
            />
          </label>
        )}
        {type && type.tiers.length > 1 && (
          <label className="block min-w-0">
            <span className="label">Kademe</span>
            <select className="input" value={item.serviceTierId ?? ''} onChange={(e) => apply(type, item.measureValue, e.target.value)}>
              {!tier && <option value="">—</option>}
              {type.tiers.map((t) => (
                <option key={t.id} value={t.id}>
                  {`${t.name}${/\d/.test(t.name) ? '' : ` (${tierRange(t, measureUnit)})`}${hidePrice ? '' : ` · ${money.format(Number(t.price))}/${UNIT_SHORT[(t.unit ?? type.unit) as MeasurementType]}`}`}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {noTier && (
        <p className="text-xs text-amber-700 dark:text-amber-300">
          Bu ölçüye uyan kademe yok: kademeyi elle seçin ya da Hizmetler'de kademe ekleyin.
        </p>
      )}

      {item.serviceTypeId && (type || catalog) && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <label className="block min-w-0">
            <span className="label">Miktar ({UNIT_SHORT[unit]})</span>
            <NumberInput
              className="input"
              inputMode="decimal"
              min={0}
              step="any"
              value={item.quantity || ''}
              onChange={(e) => onChange({ quantity: Number(e.target.value) || 0 })}
            />
          </label>
          {!hidePrice && <label className="block min-w-0">
            <span className="label">Birim fiyat ({currencySymbol(money.currency)}/{UNIT_SHORT[unit]})</span>
            <NumberInput
              money
              className="input"
              inputMode="decimal"
              min={0}
              step="any"
              value={item.unitPrice || ''}
              onChange={(e) => onChange({ unitPrice: Number(e.target.value) || 0 })}
            />
          </label>}
        </div>
      )}
      <p className="text-xs text-slate-500">Teklif onaylanınca iş olarak kuyruğa düşer; {hidePrice ? 'işlerin hepsi bitince teklifin toplamı müşterinin carisine yazılır.' : 'tamamlanınca tutarı müşterinin carisine yazılır.'}</p>
    </div>
  );
}
