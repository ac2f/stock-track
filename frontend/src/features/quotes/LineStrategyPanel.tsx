import { useMutation, useQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import { calculateStrategy, fetchUsableStrategies, type AskedInput, type StrategyOutcome } from '../../api/priceStrategies.api';
import { isEdited, strategyKey, strategyLine, unitPriceForTotal, type LineStrategy } from '../../lib/lineStrategy';
import type { LinePreview } from '../../lib/quoteCalc';
import { apiErrorMessage } from '../../lib/toast';
import type { QuoteItemInput } from '../../types';
import { AskField } from '../price-strategies/AskField';
import { StrategyBreakdown } from '../price-strategies/StrategyBreakdown';
import { useQuoteMoney } from './quoteMoney';

type Line = QuoteItemInput & { pricing?: LineStrategy; material?: { templateId: string } };

/**
 * İşleme kaleminde fiyat stratejisi: seçilir, bilinmeyen girdiler sorulur, hesaplanan fiyat kaleme yazılır. Fiyat
 * sonradan elle değiştirilebilir (belirtilir); ölçü ya da müşteri değişirse yeniden hesap istenir.
 */
export function LineStrategyPanel({ item, preview, customerId, onChange }: { item: Line; preview: LinePreview; customerId: string; onChange: (p: { pricing?: LineStrategy; unitPrice?: number }) => void }) {
  const { data: strategies } = useQuery({ queryKey: ['price-strategies', 'usable'], queryFn: fetchUsableStrategies, staleTime: 60_000 });
  const s = item.pricing;
  const chosen = strategies?.find((x) => x.id === s?.strategyId);
  const { currency, format: formatMoney } = useQuoteMoney();
  const key = strategyKey(item, customerId, currency);

  // Yanıt gelene kadar başka strateji seçilmiş ya da değer yazılmış olabilir: güncel hâlin üstüne yazılmaz.
  const latest = useRef(s);
  latest.current = s;

  const calc = useMutation({
    mutationFn: (v: { s: LineStrategy; key: string; preview: LinePreview }): Promise<StrategyOutcome> => calculateStrategy(v.s.strategyId, { customerId, line: strategyLine(item), values: v.s.values, currency }),
    onSuccess: (r, v) => {
      const now = latest.current;
      if (!now || now.strategyId !== v.s.strategyId) return;
      const changed = Object.keys(now.values).some((k) => now.values[k] !== v.s.values[k]);
      if (!r.ok) {
        // Sistemde bulunamayanlar bir kez sorulunca ekranda kalır.
        const asks = [...now.asks, ...r.missing.filter((m) => m.system && !now.asks.some((a) => a.key === m.key))];
        onChange({ pricing: { ...now, asks, price: undefined, inputs: undefined, steps: undefined, key: undefined, keepItemId: undefined } });
        return;
      }
      const unitPrice = unitPriceForTotal(v.preview, r.price);
      if (unitPrice === null) return;
      onChange({ unitPrice, pricing: { ...now, price: r.price, inputs: r.inputs, steps: r.steps, key: changed ? undefined : v.key, keepItemId: undefined } });
    },
  });
  if (!s && !strategies?.length) return null;

  const run = (next: LineStrategy) => customerId && calc.mutate({ s: next, key, preview });
  const pick = (id: string) => {
    calc.reset();
    const u = strategies?.find((x) => x.id === id);
    if (!u) return onChange({ pricing: undefined });
    const next: LineStrategy = { strategyId: u.id, code: u.code, name: u.name, values: {}, asks: [] };
    onChange({ pricing: next });
    run(next); // eksikleri hemen öğren; eksik yoksa fiyat yazılır
  };

  // Kayıtlı hesapta elle yazılmış sistem girdileri (ör. metre) yeniden hesapta da görünür.
  const typedBefore: AskedInput[] = (s?.inputs ?? [])
    .filter((i) => i.source === 'manual' && !chosen?.inputs.some((c) => c.key === i.key) && !s?.asks.some((a) => a.key === i.key))
    .map((i) => ({ key: i.key, name: i.name, label: i.name, unit: i.unit, type: typeof i.value === 'number' ? 'number' : 'text', required: true, system: true }));
  const asks = chosen && s ? [...s.asks, ...typedBefore, ...chosen.inputs] : [];
  const stale = !!s && s.price !== undefined && s.key !== key;
  const edited = !stale && isEdited(s?.price, preview.lineTotal);
  const failed = calc.data && !calc.data.ok ? calc.data : null;

  return (
    <div className="space-y-2 rounded-lg border border-violet-200 bg-violet-50/50 p-2 dark:border-violet-900 dark:bg-violet-950/20">
      <label className="block">
        <span className="label">🧮 Fiyat stratejisi</span>
        <select className="input" value={s?.strategyId ?? ''} onChange={(e) => pick(e.target.value)}>
          <option value="">Kullanma (fiyatı kendim yazacağım)</option>
          {strategies?.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name} · {x.code}
            </option>
          ))}
          {s && !chosen && <option value={s.strategyId}>{`${s.name} · ${s.code} (artık yok)`}</option>}
        </select>
      </label>
      {s && !customerId && <p className="text-xs text-amber-800 dark:text-amber-300">Hesap müşterinin geçmişine bakabilir: önce müşteriyi seçin, sonra “Fiyatı hesapla”ya basın.</p>}
      {asks.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {asks.map((a) => (
            <AskField key={a.key} ask={a} value={s!.values[a.key]} onChange={(v) => onChange({ pricing: { ...s!, values: { ...s!.values, [a.key]: v }, key: undefined } })} />
          ))}
        </div>
      )}
      {s && (
        <>
          {calc.isError && <p role="alert" className="text-xs text-red-700 dark:text-red-300">{apiErrorMessage(calc.error, 'Hesaplanamadı.')}</p>}
          {failed && s.price === undefined && (
            <p role="alert" className="text-xs text-amber-900 dark:text-amber-200">
              {failed.message}
            </p>
          )}
          {calc.data?.ok && s.price === undefined && !calc.isPending && (
            <p role="alert" className="text-xs text-amber-900 dark:text-amber-200">
              Hesaplanan fiyat {formatMoney(calc.data.price)}, ama kaleme yazılamıyor: önce kalemin ölçüsünü (süre, metre, en × boy ya da adet) girin.
            </p>
          )}
          {stale && (
            <p role="alert" className="text-xs font-medium text-amber-900 dark:text-amber-200">
              ⚠️ Hesaptan sonra girdiler, ölçü ya da müşteri değişti. {chosen ? 'Fiyatı yeniden hesaplayın.' : 'Strateji artık olmadığından yeniden hesaplanamaz: “Kullanma”yı seçin ya da eski değerlere dönün.'}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {chosen && (
              <button type="button" className={stale || s.price === undefined ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'} disabled={!customerId || calc.isPending} onClick={() => run(s)}>
                {calc.isPending ? 'Hesaplanıyor…' : s.price === undefined ? 'Fiyatı hesapla' : 'Yeniden hesapla'}
              </button>
            )}
            {s.price !== undefined && !stale && (
              <span className="text-xs">
                Hesaplanan: <b>{formatMoney(s.price)}</b>
                {edited && <span className="badge ml-1 bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">✏️ elle değiştirildi</span>}
              </span>
            )}
          </div>
          {s.price !== undefined && s.inputs && s.steps && (
            <details>
              <summary className="cursor-pointer text-xs text-violet-800 dark:text-violet-300">Hesabın dökümü</summary>
              <div className="mt-2">
                <StrategyBreakdown inputs={s.inputs} steps={s.steps} price={s.price} currency={currency} />
              </div>
            </details>
          )}
        </>
      )}
    </div>
  );
}
