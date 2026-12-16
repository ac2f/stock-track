import { sheetRemainder } from '../../lib/quoteCalc';
import { formatNumber } from '../../lib/format';

/**
 * Tabaka malzemede onayda stoktan ne düşüleceği: varsayılan tabakanın TAMAMI (kalan fire, stokta
 * hayalet parça kalmaz); "yalnız kesilen parça"da kalanın ölçüsü önceden gösterilir.
 */
export function ConsumeChoice({
  sheetWidthMm,
  sheetHeightMm,
  cutWidthMm,
  cutHeightMm,
  quantity,
  whole,
  onChange,
}: {
  sheetWidthMm?: number | null;
  sheetHeightMm?: number | null;
  cutWidthMm?: number | null;
  cutHeightMm?: number | null;
  quantity: number;
  whole: boolean;
  onChange: (whole: boolean) => void;
}) {
  const W = Number(sheetWidthMm) || 0;
  const H = Number(sheetHeightMm) || 0;
  const known = W > 0 && H > 0;
  const rest = known ? sheetRemainder(W, H, cutWidthMm, cutHeightMm, quantity) : null;
  const cutText =
    Number(cutWidthMm) > 0 && Number(cutHeightMm) > 0
      ? `${Math.max(1, Number(quantity) || 1)} × ${formatNumber(Number(cutWidthMm))}×${formatNumber(Number(cutHeightMm))} mm`
      : 'tabakanın tamamı';
  const option = (on: boolean) =>
    `flex min-h-[40px] flex-1 cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-2 text-xs transition ${
      on
        ? 'border-blue-500 bg-blue-50 text-blue-900 dark:border-blue-400 dark:bg-blue-950/40 dark:text-blue-100'
        : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
    }`;
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-xs font-semibold text-slate-600 dark:text-slate-300">Onayda stoktan düşüm</legend>
      <div className="flex flex-col gap-1.5 sm:flex-row">
        <label className={option(whole)}>
          <input type="radio" className="mt-0.5" checked={whole} onChange={() => onChange(true)} />
          <span>
            <b>Tabakanın tamamı kullanıldı</b>
            <span className="block text-[11px] opacity-80">
              {known ? `${formatNumber(W)}×${formatNumber(H)} mm stoktan çıkar; kalan fire sayılır` : 'Tabaka stoktan çıkar; kalan fire sayılır'}
            </span>
          </span>
        </label>
        <label className={option(!whole)}>
          <input type="radio" className="mt-0.5" checked={!whole} onChange={() => onChange(false)} />
          <span>
            <b>Yalnız kesilen parça</b>
            <span className="block text-[11px] opacity-80">
              {!known
                ? 'Kesilen ebat düşülür, kalan stokta kalır'
                : rest
                  ? `${cutText} kesilir → ${formatNumber(rest.widthMm)}×${formatNumber(rest.heightMm)} mm stokta kalır`
                  : `${cutText} kesilir → tabaka tükenir`}
            </span>
          </span>
        </label>
      </div>
    </fieldset>
  );
}

/** Kalemde asgari fiyatlandırma tercihi: teklif geneli / uygula / uygulama. */
export function MinimumChoice({
  value,
  quoteOff,
  minimumText,
  onChange,
}: {
  value: 'apply' | 'skip' | undefined;
  quoteOff: boolean;
  /** "en az 1 m²" gibi. */
  minimumText: string;
  onChange: (v: 'apply' | 'skip' | undefined) => void;
}) {
  return (
    <label className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
      <span>Asgari ({minimumText}):</span>
      <select
        className="input !h-8 !w-auto !py-0 text-xs"
        value={value ?? ''}
        onChange={(e) => onChange((e.target.value || undefined) as 'apply' | 'skip' | undefined)}
      >
        <option value="">Teklif geneli ({quoteOff ? 'uygulanmıyor' : 'uygulanıyor'})</option>
        <option value="apply">Bu kalemde uygula</option>
        <option value="skip">Bu kalemde uygulama</option>
      </select>
    </label>
  );
}
