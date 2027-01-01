import { useMaterialTemplates } from '../../hooks/useReferenceData';
import { fold } from '../../lib/search';

/** Alt tür (Dökme, Çekme …): serbest yazılmaz, aynı malzeme türündeki ürün türlerinde tanımlı değerlerden seçilir. */
export function VariantSelect({ categoryId, value, onChange }: { categoryId?: string; value?: string | null; onChange: (v: string | undefined) => void }) {
  const { data: templates } = useMaterialTemplates();
  const seen = new Map<string, string>();
  for (const t of templates ?? []) {
    const v = t.categoryId === categoryId ? t.defaultVariant?.trim() : '';
    if (v && !seen.has(fold(v))) seen.set(fold(v), v);
  }
  // Kalemin kendi değeri listede yoksa da görünür ve korunur.
  const own = value?.trim();
  if (own) seen.set(fold(own), own);
  const options = [...seen.values()].sort((a, b) => a.localeCompare(b, 'tr'));
  return (
    <select className="input" value={own ?? ''} disabled={!options.length} onChange={(e) => onChange(e.target.value || undefined)}>
      <option value="">{options.length ? 'Yok' : 'Katalogda alt tür tanımlı değil'}</option>
      {options.map((v) => (
        <option key={v} value={v}>
          {v}
        </option>
      ))}
    </select>
  );
}
