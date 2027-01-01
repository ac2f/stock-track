import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { updateCurrencySettings } from '../../api/currency.api';
import { NumberInput } from '../../components/ui/NumberInput';
import { SaveBar } from '../../components/ui/SectionLayout';
import { useMoney } from '../../hooks/useMoney';
import { useSeed } from '../../hooks/useSeed';
import { formatDate } from '../../lib/format';
import { CURRENCIES, currencyName, currencySymbol, LEDGER_CURRENCY, sortCurrencies } from '../../lib/money';
import { apiErrorMessage } from '../../lib/toast';

/** İşletmenin para tercihleri: ana birim, kullanılan birimler, kendi kuru, belgelerde karşılık. Kayıtlı tutarlar değişmez. */
export function CurrencyCard() {
  const qc = useQueryClient();
  const { settings: data } = useMoney();
  const [own, setOwn] = useState<Record<string, string>>({});
  const mut = useMutation({
    mutationFn: updateCurrencySettings,
    onSuccess: (fresh) => {
      qc.setQueryData(['currency-settings'], fresh);
      for (const k of ['dashboard', 'aging', 'comparison', 'profit-analysis', 'machine-earnings', 'customers']) void qc.invalidateQueries({ queryKey: [k] });
    },
  });
  const stored = data && Object.fromEntries(data.rates.map((r) => [r.currency, r.own == null ? '' : String(r.own)]));
  useSeed(stored, setOwn);
  if (!data) return <p className="text-sm text-slate-500">Yükleniyor…</p>;

  const shown = data.rates.filter((r) => data.currencies.includes(r.currency));
  const parsed = (c: string) => Number((own[c] ?? '').replace(',', '.'));
  const changed = shown.filter((r) => (own[r.currency] ?? '') !== (stored![r.currency] ?? ''));
  const invalid = changed.some((r) => own[r.currency] && !(parsed(r.currency) > 0));
  const toggle = (c: string) =>
    mut.mutate({ currencies: sortCurrencies(data.currencies.includes(c) ? data.currencies.filter((x) => x !== c) : [...data.currencies, c]) });

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="label">Ana para birimi</span>
          <select className="input" value={data.main} disabled={mut.isPending} onChange={(e) => mut.mutate({ main: e.target.value })}>
            {data.currencies.map((c) => (
              <option key={c} value={c}>
                {currencySymbol(c)} {currencyName(c)}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-xs text-slate-500">Yeni teklif bu birimle açılır, raporlar bu birimde gelir. Eski kayıtlar olduğu birimde kalır, hiçbiri çevrilmez.</span>
        </label>
        <fieldset>
          <legend className="label">Kullandığınız birimler</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {CURRENCIES.map((c) => {
              const fixed = c === LEDGER_CURRENCY || c === data.main;
              return (
                <label key={c} className="flex min-h-[36px] items-center gap-2 text-sm" title={fixed ? 'Ana birim ve lira hep açıktır' : undefined}>
                  <input type="checkbox" checked={data.currencies.includes(c)} disabled={fixed || mut.isPending} onChange={() => toggle(c)} />
                  {currencySymbol(c)} {currencyName(c)}
                </label>
              );
            })}
          </div>
        </fieldset>
      </div>

      {shown.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-semibold">Kurlar</p>
          {shown.map((r) => (
            <div key={r.currency} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <label className="flex items-center gap-2">
                <span className="w-12 font-semibold tabular-nums">1 {currencySymbol(r.currency)} =</span>
                <NumberInput
                  money
                  className="input !w-32 text-right tabular-nums"
                  inputMode="decimal"
                  aria-label={`${currencyName(r.currency)} için kendi kurunuz`}
                  placeholder={r.auto == null ? 'kur yok' : r.auto.toLocaleString('tr-TR', { maximumFractionDigits: 4 })}
                  value={own[r.currency] ?? ''}
                  onChange={(e) => setOwn((o) => ({ ...o, [r.currency]: e.target.value }))}
                />
                ₺
              </label>
              <span className="text-xs text-slate-500">
                {own[r.currency]
                  ? `kendi kurunuz${r.auto != null ? ` · otomatik ${r.auto.toLocaleString('tr-TR', { maximumFractionDigits: 4 })}` : ''}`
                  : r.auto != null
                    ? `otomatik${r.asOf ? ` · ${formatDate(r.asOf)}` : ''}`
                    : 'otomatik kur alınamadı: kendi kurunuzu yazın'}
              </span>
              {own[r.currency] && (
                <button type="button" className="btn-ghost btn-sm" onClick={() => setOwn((o) => ({ ...o, [r.currency]: '' }))}>
                  Otomatiğe dön
                </button>
              )}
            </div>
          ))}
          <p className="text-xs text-slate-500">Boş bıraktığınız kur her gün kendiliğinden güncellenir. Yazdığınız kur, siz değiştirene kadar geçerlidir; geçmiş kayıtların kurunu değiştirmez.</p>
        </div>
      )}

      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" className="mt-1 shrink-0" checked={data.showEquivalent} disabled={mut.isPending} onChange={(e) => mut.mutate({ showEquivalent: e.target.checked })} />
        <span>
          <span className="block text-sm font-medium">Müşteri belgelerinde karşılığını yaz</span>
          <span className="mt-1 block text-xs text-slate-500">Dövizli teklif, ekstre ve bağlantıda tutarın altına “≈ ₺42.000,00” gibi bilgi için karşılığı ve kuru yazılır.</span>
        </span>
      </label>
      {mut.isError && <p className="text-xs text-red-600">{apiErrorMessage(mut.error, 'Ayar kaydedilemedi.')}</p>}
      <SaveBar
        show={changed.length > 0 && !invalid}
        busy={mut.isPending}
        onSave={() => mut.mutate({ rates: changed.map((r) => ({ currency: r.currency, rate: own[r.currency] ? parsed(r.currency) : null })) })}
        onCancel={() => setOwn(stored!)}
      />
    </>
  );
}
