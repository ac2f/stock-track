import { FormatInput } from '../../components/ui/FormatInput';
import type { ReactNode } from 'react';
import type { AddBusinessInput, BusinessLabel } from '../../api/registration.api';
import { LabelChips } from '../../components/network/LabelChips';
import { LocationPicker } from '../../components/network/LocationPicker';

export type FieldErrors = Partial<Record<string, string>>;

/** Alan kutusu: eksikse altında ne eksik yazar; hata titremesi bu işarete bakar (lib/errorShake). */
export function Field({ label, required, error, children }: { label?: ReactNode; required?: boolean; error?: string; children: ReactNode }) {
  return (
    <div data-st-invalid={error ? '' : undefined} className="min-w-0">
      <label className="block">
        {label && (
          <span className="label">
            {label} {required && <span className="text-red-600">*</span>}
          </span>
        )}
        {children}
      </label>
      {error && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}

export const invalid = (error?: string) => (error ? { 'aria-invalid': true as const } : {});

export function businessErrors(v: AddBusinessInput): FieldErrors {
  const e: FieldErrors = {};
  if (v.businessName.trim().length < 2) e.businessName = 'İşletme adını yazın.';
  if (!v.province || !v.district) e.location = 'İl ve ilçeyi seçin.';
  if (!v.labelIds.length) e.labelIds = 'En az bir iş kolu seçin.';
  return e;
}

/** İşletme bilgileri: kayıt formunun ikinci adımı ve uygulama içinden "Yeni işletme ekle". */
export function BusinessFields({
  value,
  onChange,
  labels,
  errors,
}: {
  value: AddBusinessInput;
  onChange: (patch: Partial<AddBusinessInput>) => void;
  labels: BusinessLabel[];
  errors: FieldErrors;
}) {
  return (
    <div className="space-y-3">
      <Field label="İşletme adı" required error={errors.businessName}>
        <input className="input" value={value.businessName} onChange={(e) => onChange({ businessName: e.target.value })} autoComplete="organization" maxLength={120} {...invalid(errors.businessName)} />
      </Field>
      <div data-st-invalid={errors.location ? '' : undefined}>
        <LocationPicker province={value.province} district={value.district} required idPrefix="biz" onChange={(province, district) => onChange({ province, district })} />
        {errors.location && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.location}</p>}
      </div>
      <Field label="Açık adres (isteğe bağlı)">
        <input className="input" value={value.addressLine ?? ''} onChange={(e) => onChange({ addressLine: e.target.value })} autoComplete="street-address" maxLength={300} />
      </Field>
      <Field label="İşletme telefonu (boşsa sahibin telefonu)">
        <FormatInput kind="phone" className="input" type="tel" inputMode="tel" value={value.businessPhone ?? ''} onChange={(e) => onChange({ businessPhone: e.target.value })} maxLength={40} />
      </Field>
      <div className="space-y-2" data-st-invalid={errors.labelIds ? '' : undefined}>
        <p className="label">
          İş kolu <span className="text-red-600">*</span> (en çok 8)
        </p>
        <LabelChips labels={labels} value={value.labelIds} max={8} onChange={(labelIds) => onChange({ labelIds })} />
        {labels.length === 0 && <p className="text-xs text-amber-700 dark:text-amber-300">Henüz tanımlı iş kolu yok. Sistem yöneticisi ekleyince işletme açılabilir.</p>}
        {errors.labelIds && <p className="text-xs text-red-600 dark:text-red-400">{errors.labelIds}</p>}
      </div>
    </div>
  );
}
