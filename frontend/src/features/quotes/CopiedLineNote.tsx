import { useQuery } from '@tanstack/react-query';
import { fetchPlatePricing, fetchTemplatePricing } from '../../api/materials.api';
import type { ServiceCatalog } from '../../api/services.api';
import type { CutPricing } from '../../api/settings.api';
import type { CopiedLine } from '../../lib/quoteCopy';
import { pickTier, UNIT_SHORT } from '../../lib/services';
import type { MeasurementType, QuoteItemInput } from '../../types';
import { useQuoteMoney } from './quoteMoney';


/**
 * Kopyalanan kalemin notu: eski malzeme stokta yoksa neyin seçileceği, güncel fiyat eskisinden farklıysa güncel fiyat.
 * Fiyat kendiliğinden değişmez; düğmeye basılırsa yazılır.
 */
export function CopiedLineNote({
  item,
  unit,
  catalog,
  cutPricing,
  onApply,
  hidePrice,
}: {
  item: QuoteItemInput & { copied?: CopiedLine; adhocTemplateId?: string };
  /** Kalemin fiyatlandırma birimi. */
  unit?: MeasurementType;
  catalog?: ServiceCatalog;
  cutPricing?: CutPricing;
  onApply: (unitPrice: number) => void;
  /** Toplam fiyatlı teklif: kalem fiyatı önerilmez. */
  hidePrice?: boolean;
}) {
  const money = useQuoteMoney();
  const sale = item.lineKind === 'sale';
  const plateId = sale && item.copied ? item.plateId : undefined;
  const templateId = sale && item.copied && !item.plateId ? item.adhocTemplateId : undefined;
  const { data: platePricing } = useQuery({ queryKey: ['plate-pricing', plateId], queryFn: () => fetchPlatePricing(plateId!), enabled: !!plateId });
  const { data: templatePricing } = useQuery({
    queryKey: ['template-pricing', templateId, ''],
    queryFn: () => fetchTemplatePricing(templateId!),
    enabled: !!templateId,
  });
  if (!item.copied) return null;

  const chosen = item.lineKind === 'service' ? item.serviceTypeId : item.plateId;
  if (item.copied.missing && !chosen) {
    return (
      <p className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-1.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
        Eski teklifte: <b>{item.copied.name}</b>.{' '}
        {item.lineKind === 'service' ? 'Bu hizmet artık katalogda yok, yenisini seçin.' : 'Bu malzeme artık stokta yok, yenisini seçin.'}
      </p>
    );
  }

  let current: number | null | undefined;
  if (item.lineKind === 'service') {
    const type = catalog?.groups.flatMap((g) => g.types).find((t) => t.id === item.serviceTypeId);
    const tier = type && (type.tiers.find((t) => t.id === item.serviceTierId) ?? pickTier(type.tiers, item.measureValue));
    current = tier ? Number(tier.price) : null;
  } else if (sale) {
    const pricing = plateId ? platePricing : templatePricing;
    current = pricing && pricing.unit === unit && pricing.suggestedUnitPrice != null ? money.fromBase(pricing.suggestedUnitPrice) : null;
  } else {
    current =
      unit === 'time' ? cutPricing?.hourlyRate : unit === 'area' ? cutPricing?.areaRate : unit === 'length' ? cutPricing?.meterRate : unit === 'piece' ? cutPricing?.pieceRate : null;
  }
  if (hidePrice || !current || Math.abs(current - (Number(item.unitPrice) || 0)) < 0.005) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
      <span>
        Güncel fiyat <b>{money.format(current)}</b>
        {unit && `/${UNIT_SHORT[unit]}`}, kalemde {money.format(Number(item.unitPrice) || 0)}
      </span>
      <button type="button" className="btn-secondary btn-sm" onClick={() => onApply(current!)}>
        Güncel fiyatı yaz
      </button>
    </div>
  );
}
