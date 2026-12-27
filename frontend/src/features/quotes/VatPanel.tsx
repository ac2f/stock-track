import { CALC_HINT } from '../../lib/disclaimer';
import { computeVatDocument, STANDARD_VAT_RATES, WITHHOLDING_TENTHS, withholdingLabel } from '../../lib/vatCalc';
import type { VatMode } from '../../lib/vatCalc';
import type { FinanceSettings } from '../../api/settings.api';
import { NumberInput } from '../../components/ui/NumberInput';

/** Formda seçilen KDV ve vade tercihi. */
export interface VatChoice {
  mode: VatMode;
  rate: number;
  tenths: number;
  /** Ödeme koşulu (gün); boş = müşteri/işletme varsayılanı. */
  termDays: string;
}

/** İşletme ayarından başlangıç seçimi (KDV kapalıysa `none`). */
export function defaultVatChoice(finance?: FinanceSettings): VatChoice {
  return {
    mode: finance?.vatEnabled ? finance.vatPriceMode : 'none',
    rate: finance?.vatDefaultRate ?? 20,
    tenths: 0,
    termDays: '',
  };
}

const money = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Teklif formunda KDV ve vade seçimi + canlı döküm. KDV kapalı işletmede yalnız vade alanı görünür
 * (KDV hiç gösterilmez). Hesap sunucuyla aynı çekirdektir (lib/vatCalc.ts).
 */
export function VatPanel({
  finance,
  value,
  onChange,
  lines,
  discount,
}: {
  finance?: FinanceSettings;
  value: VatChoice;
  onChange: (v: VatChoice) => void;
  /** Kalem tutarları (girildiği biçimde) ve iskontodan pay alıp almadıkları. */
  lines: { amount: number; discountable: boolean }[];
  discount: number;
}) {
  const vatOn = !!finance?.vatEnabled;
  const calc =
    vatOn && value.mode !== 'none'
      ? computeVatDocument(
          value.mode,
          lines.map((l) => ({ amount: l.amount, vatRate: value.rate, withholdingTenths: value.tenths, discountable: l.discountable })),
          discount,
        )
      : null;
  const rates = STANDARD_VAT_RATES.includes(value.rate) ? STANDARD_VAT_RATES : [...STANDARD_VAT_RATES, value.rate];

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {vatOn && (
          <>
            <label className="block min-w-0">
              <span className="label">Fiyat biçimi</span>
              <select
                className="input"
                value={value.mode}
                onChange={(e) => onChange({ ...value, mode: e.target.value as VatMode })}
              >
                <option value="excluded">KDV hariç</option>
                <option value="included">KDV dahil</option>
                <option value="none">KDV yok</option>
              </select>
            </label>
            {value.mode !== 'none' && (
              <>
                <label className="block min-w-0">
                  <span className="label">KDV oranı</span>
                  <select
                    className="input"
                    value={value.rate}
                    onChange={(e) => onChange({ ...value, rate: Number(e.target.value) })}
                  >
                    {rates.map((r) => (
                      <option key={r} value={r}>
                        %{r}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block min-w-0">
                  <span className="label">Tevkifat</span>
                  <select
                    className="input"
                    value={value.tenths}
                    onChange={(e) => onChange({ ...value, tenths: Number(e.target.value) })}
                  >
                    {WITHHOLDING_TENTHS.map((t) => (
                      <option key={t} value={t}>
                        {t ? withholdingLabel(t) : 'Yok'}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
          </>
        )}
        <label className="block min-w-0">
          <span className="label">Vade (gün)</span>
          <NumberInput
            className="input"
            inputMode="numeric"
            min={0}
            max={720}
            placeholder="Varsayılan"
            value={value.termDays}
            onChange={(e) => onChange({ ...value, termDays: e.target.value })}
          />
        </label>
      </div>
      {calc && (
        <dl className="space-y-0.5 text-sm">
          <Row label="Matrah (KDV hariç)" value={calc.netTotal} />
          {calc.breakdown.map((b) => (
            <Row key={b.vatRate} label={`KDV %${b.vatRate}`} value={b.vat} muted />
          ))}
          {calc.withholdingTotal > 0 && <Row label="KDV tevkifatı" value={-calc.withholdingTotal} muted />}
          <Row label="Genel toplam" value={calc.grandTotal} strong />
          {calc.withholdingTotal > 0 && <Row label="Ödenecek tutar" value={calc.payableTotal} strong />}
        </dl>
      )}
      <p className="text-[11px] text-slate-400">KDV ve tevkifat: {CALC_HINT} Resmî tutar, faturanın düzenlendiği sistemdekidir.</p>
    </div>
  );
}

function Row({ label, value, muted, strong }: { label: string; value: number; muted?: boolean; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 ${strong ? 'font-semibold' : ''} ${muted ? 'text-slate-500' : ''}`}>
      <dt>{label}</dt>
      <dd>{money.format(value)}</dd>
    </div>
  );
}
