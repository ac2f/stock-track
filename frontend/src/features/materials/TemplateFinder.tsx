import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { SearchInput } from '../../components/ui/SearchInput';
import { FacetChips, useFacets } from '../../components/ui/FacetChips';
import { groupChipClass } from '../../components/GroupSection';
import { TEMPLATE_FACETS, templateSearchText } from '../../lib/catalogKey';
import { fold, rankBySearch, suggestQuery } from '../../lib/search';
import { useAuth } from '../../context/AuthContext';
import { useMaterialCategories } from '../../hooks/useReferenceData';
import { applyEnsuredTemplate, NewTemplatePanel } from './NewTemplatePanel';
import { ensureTemplate, isEnsurePending, type EnsureTemplateInput, type EnsureTemplateResult } from '../../api/materials.api';
import { formatNumber } from '../../lib/format';
import { stripNamePlaceholders } from '../../lib/plateLabel';
import { draftLabel, finderDraft, type TemplateDraft } from '../../lib/templateDraft';
import { apiErrorMessage, toast } from '../../lib/toast';
import type { MaterialTemplate } from '../../types';

const MAX_RESULTS = 60;

/** Türün yalnız kendisi (marka, renk, ebat, kalınlık, alt tür yok): basit kipte kullanılan tür. */
export function isBareTemplate(t: MaterialTemplate): boolean {
  return (
    !t.defaultBrandId &&
    !t.defaultColorId &&
    !t.defaultSizeId &&
    !t.defaultThicknessId &&
    !t.defaultVariant?.trim()
  );
}

const draftInput = (d: TemplateDraft): EnsureTemplateInput => ({
  categoryName: d.categoryName.trim(),
  brandName: d.brandName.trim() || undefined,
  colorName: d.colorName.trim() || undefined,
  colorCode: d.colorCode.trim() || undefined,
  thicknessMm: d.thicknessMm,
  sheetWidthMm: d.sheetWidthMm,
  sheetHeightMm: d.sheetHeightMm,
  variant: d.variant.trim() || undefined,
});

/**
 * Ürün türü bulucu.
 *
 * Ayrıntılı katalog kipinde: arama (sözcük sırası fark etmez) + tür çipi + marka, kalınlık, ebat, renk
 * çipleri. Seçili süzgeçlerde/aramada öyle bir ürün yoksa, alanları aramadan ve çiplerden doldurulmuş
 * HAZIR bir satır çıkar ("Pleksi · Akpolimer · Beyaz · 3 mm — yeni"); seçilince tür kaydedilir ve kullanılır
 * (form açılmaz, yarım yazılmış sözcükten kendiliğinden tür açılmaz).
 *
 * Basit katalog kipinde: yalnız malzeme türleri listelenir ("Alüminyum Kompozit"); seçilen türün
 * özelliksiz ürün türü kullanılır (yoksa açılır).
 */
export function TemplateFinder(props: {
  templates: MaterialTemplate[];
  selectedId?: string;
  onPick: (id: string) => void;
  /**
   * Yeni ürün türü kaydedilince çağrılır. Verilmezse yeni türün kimliğiyle `onPick` çağrılır.
   */
  onCreated?: (result: EnsureTemplateResult) => void;
  createLabel?: string;
  createHint?: string;
}) {
  const { simpleCatalog } = useAuth();
  return simpleCatalog ? <SimpleFinder {...props} /> : <DetailedFinder {...props} />;
}

/** Kaydet-ve-seç: sunucu aynı özellikte tür varsa onu döner (kopya açılmaz). */
function useEnsure(onPick: (id: string) => void, onCreated?: (r: EnsureTemplateResult) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: EnsureTemplateInput) => ensureTemplate(input),
    onSuccess: (res) => {
      if (isEnsurePending(res)) return; // onaya gönderildi; bildirim gösterildi, seçim yapılmaz
      applyEnsuredTemplate(qc, res);
      if (onCreated) onCreated(res);
      else onPick(res.template.id);
    },
    onError: (e) => toast.error('Ürün türü eklenemedi', apiErrorMessage(e)),
  });
}

// ── Basit kip: yalnız malzeme türü ────────────────────────────────────

function SimpleFinder({
  templates,
  selectedId,
  onPick,
  onCreated,
}: Parameters<typeof TemplateFinder>[0]) {
  const { can } = useAuth();
  const canCreate = can('stock', 'write');
  const [term, setTerm] = useState('');
  const { data: categories } = useMaterialCategories();
  const ensure = useEnsure(onPick, onCreated);
  const selectedCategoryId = templates.find((t) => t.id === selectedId)?.categoryId;

  // Türler: katalogdakiler + ürün türü olup katalog listesinde (henüz) görünmeyenler.
  const all = useMemo(() => {
    const map = new Map<string, { id: string; name: string; defaultMeasurementType?: string }>();
    for (const c of categories ?? []) map.set(c.id, c);
    for (const t of templates) if (t.category && !map.has(t.categoryId)) map.set(t.categoryId, { id: t.categoryId, name: t.category.name });
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  }, [categories, templates]);
  const results = useMemo(() => rankBySearch(all, term, (c) => c.name), [all, term]);
  const exact = all.some((c) => fold(c.name) === fold(term));

  const pick = (c: { id: string; name: string; defaultMeasurementType?: string }) => {
    const bare = templates.find((t) => t.categoryId === c.id && isBareTemplate(t));
    if (bare) onPick(bare.id);
    else ensure.mutate({ categoryName: c.name, measurementType: c.defaultMeasurementType as EnsureTemplateInput['measurementType'] });
  };

  return (
    <div className="space-y-2 rounded-xl border border-slate-300 p-2 dark:border-slate-700">
      <SearchInput value={term} onChange={setTerm} placeholder="Ara: kompozit, pleksi…" aria-label="Malzeme türü ara" />
      <div className="flex max-h-64 flex-wrap gap-1.5 overflow-y-auto overscroll-contain">
        {results.map((c) => {
          const on = c.id === selectedCategoryId;
          return (
            <button
              key={c.id}
              type="button"
              disabled={ensure.isPending}
              aria-pressed={on}
              onClick={() => pick(c)}
              className={`rounded-full px-3 py-1.5 text-sm font-semibold ${
                on ? 'bg-emerald-600 text-white ring-2 ring-emerald-600' : groupChipClass(c.name)
              }`}
            >
              {on ? '✓ ' : ''}
              {c.name}
            </button>
          );
        })}
        {!results.length && <p className="w-full py-2 text-center text-xs text-slate-400">Uyan malzeme türü yok.</p>}
      </div>
      {canCreate && term.trim().length >= 2 && !exact && (
        <button
          type="button"
          disabled={ensure.isPending}
          className="block w-full rounded-lg border-2 border-dashed border-blue-300 bg-blue-50 px-3 py-2 text-left text-sm font-medium text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/30 dark:text-blue-200"
          onClick={() => ensure.mutate({ categoryName: term.trim() })}
        >
          ➕ <b>“{term.trim()}”</b> malzeme türünü ekle ve seç
        </button>
      )}
      {ensure.isPending && <p className="text-center text-xs text-slate-500">Ekleniyor…</p>}
    </div>
  );
}

// ── Ayrıntılı kip: ürün türleri ve özellik çipleri ───────────────────

function DetailedFinder({
  templates,
  selectedId,
  onPick,
  onCreated,
  createLabel = 'Ürün türünü kaydet ve seç',
  createHint,
}: Parameters<typeof TemplateFinder>[0]) {
  const { can } = useAuth();
  const canCreate = can('stock', 'write');
  const [term, setTerm] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [creating, setCreating] = useState(false);
  const { data: catalogCategories } = useMaterialCategories();
  const ensure = useEnsure(onPick, onCreated);

  const categories = useMemo(() => {
    const map = new Map<string, { id: string; name: string; count: number }>();
    for (const t of templates) {
      const c = map.get(t.categoryId);
      if (c) c.count++;
      else map.set(t.categoryId, { id: t.categoryId, name: t.category?.name ?? 'Diğer', count: 1 });
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  }, [templates]);

  // Arama: yazım hatası, sözcük sırası, Türkçe karakter fark etmez; en iyi
  // eşleşme üstte. Arama yokken tür → kalınlık → ada göre sıralanır.
  const inCategory = useMemo(
    () => templates.filter((t) => !categoryId || t.categoryId === categoryId),
    [templates, categoryId],
  );
  const searched = useMemo(() => rankBySearch(inCategory, term, templateSearchText), [inCategory, term]);
  const facets = useFacets(searched, TEMPLATE_FACETS);
  const hasTerm = !!term.trim();
  const anyFacet = Object.values(facets.selected).some(Boolean);
  const results = useMemo(
    () =>
      hasTerm
        ? facets.filtered
        : [...facets.filtered].sort(
            (a, b) =>
              (a.category?.name ?? '').localeCompare(b.category?.name ?? '', 'tr') ||
              (Number(a.defaultThickness?.valueMm) || 0) - (Number(b.defaultThickness?.valueMm) || 0) ||
              a.name.localeCompare(b.name, 'tr', { numeric: true }),
          ),
    [facets.filtered, hasTerm],
  );
  // Sonuç yoksa: "Bunu mu demek istediniz?" (katalogdaki yazımla).
  const didYouMean = useMemo(
    () => (hasTerm && !results.length ? suggestQuery(term, templates.map(templateSearchText)) : null),
    [hasTerm, results.length, term, templates],
  );

  // Seçili süzgeçlerde/aramada ürün yoksa: alanları dolu, seçilince eklenecek hazır satır.
  const draft = useMemo(() => {
    if (!canCreate || results.length || !(hasTerm || anyFacet)) return null;
    const pool = categoryId ? inCategory : templates;
    const d = finderDraft(
      term,
      { categoryName: categories.find((c) => c.id === categoryId)?.name, facets: facets.selected },
      {
        categories: (catalogCategories ?? categories).map((c) => ({ name: c.name })),
        brands: [...new Set(pool.map((t) => t.defaultBrand?.name).filter((v): v is string => !!v))],
        colors: [...new Set(pool.map((t) => t.defaultColor?.name).filter((v): v is string => !!v))],
        colorPairs: pool.flatMap((t) => (t.defaultColor ? [t.defaultColor] : [])),
      },
    );
    // Yalnız tür adından ibaret taslak, aranan ürünü anlatmaz (ör. tanınmayan sözcük): önerilmez.
    return d && (d.brandName || d.colorName || d.thicknessMm || d.sheetWidthMm || d.variant || !hasTerm) ? d : null;
  }, [canCreate, results.length, hasTerm, anyFacet, categoryId, inCategory, templates, term, categories, facets.selected, catalogCategories]);

  const finishCreate = (res: EnsureTemplateResult) => {
    setCreating(false);
    setTerm('');
    if (onCreated) onCreated(res);
    else onPick(res.template.id);
  };

  if (creating) {
    return (
      <NewTemplatePanel
        query={term}
        submitLabel={createLabel}
        hint={createHint}
        onCreated={finishCreate}
        onCancel={() => setCreating(false)}
      />
    );
  }

  if (!templates.length) {
    return canCreate ? (
      <NewTemplatePanel
        query=""
        submitLabel={createLabel}
        hint={createHint ?? 'Henüz ürün türü yok: ilkini oluşturun.'}
        onCreated={finishCreate}
        onCancel={() => undefined}
      />
    ) : (
      <p className="text-sm text-slate-500">
        Önce bir ürün türü tanımlayın:{' '}
        <Link to="/catalog?new=1" className="font-medium text-blue-600 underline">
          Katalog
        </Link>
      </p>
    );
  }

  const narrowed = !!categoryId || hasTerm;

  return (
    <div className="space-y-2 rounded-xl border border-slate-300 p-2 dark:border-slate-700">
      <SearchInput value={term} onChange={setTerm} placeholder="Ara: beyaz 2,8 akpolimer…" aria-label="Ürün türü ara" />

      <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
        <button
          type="button"
          className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${
            categoryId === ''
              ? 'bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900'
              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
          }`}
          onClick={() => {
            setCategoryId('');
            facets.clear();
          }}
        >
          Tümü
        </button>
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={categoryId === c.id}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${
              categoryId === c.id
                ? 'bg-slate-800 text-white ring-2 ring-slate-800 dark:bg-slate-100 dark:text-slate-900'
                : groupChipClass(c.name)
            }`}
            onClick={() => {
              setCategoryId(c.id);
              facets.clear();
            }}
          >
            {c.name} <span className="opacity-60">{c.count}</span>
          </button>
        ))}
      </div>

      {narrowed ? (
        <FacetChips facets={TEMPLATE_FACETS} state={facets} />
      ) : (
        <p className="px-1 text-xs text-slate-400">
          Türü seçin; ardından marka, kalınlık, ebat ve renk çipleriyle daraltın.
        </p>
      )}

      <div className="max-h-64 space-y-1 overflow-y-auto overscroll-contain">
        {results.slice(0, MAX_RESULTS).map((t) => {
          const specs = [
            t.defaultThickness ? `${formatNumber(t.defaultThickness.valueMm)} mm` : null,
            t.defaultBrand?.name,
            t.defaultColor ? (t.defaultColor.code ? `${t.defaultColor.name} ${t.defaultColor.code}` : t.defaultColor.name) : null,
            t.defaultSize ? `${Number(t.defaultSize.widthMm)}×${Number(t.defaultSize.heightMm)}` : null,
            t.defaultVariant,
          ].filter(Boolean);
          const on = selectedId === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onPick(t.id)}
              title={t.name}
              className={`flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left ${
                on
                  ? 'border-emerald-400 bg-emerald-50 dark:bg-emerald-900/20'
                  : 'border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'
              }`}
            >
              {!categoryId && (
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${groupChipClass(t.category?.name ?? 'Diğer')}`}>
                  {t.category?.name ?? 'Diğer'}
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">
                  {on ? '✓ ' : ''}
                  {stripNamePlaceholders(t.name) || t.name}
                </span>
                {specs.length > 0 && <span className="block truncate text-[11px] text-slate-500">{specs.join(' · ')}</span>}
              </span>
            </button>
          );
        })}
        {draft && (
          <button
            type="button"
            disabled={ensure.isPending}
            className="flex w-full items-center gap-2 rounded-lg border-2 border-emerald-300 bg-emerald-50 px-2 py-1.5 text-left hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/30"
            onClick={() => ensure.mutate(draftInput(draft))}
            aria-label={`Yeni ürün türü ekle: ${draftLabel(draft)}`}
          >
            <span className="shrink-0 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white">yeni</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{draftLabel(draft)}</span>
              <span className="block truncate text-[11px] text-slate-500">
                {ensure.isPending ? 'Ekleniyor…' : 'Listede yok — seçince ürün türü olarak eklenir ve kullanılır'}
              </span>
            </span>
          </button>
        )}
        {!results.length && !draft && <p className="py-2 text-center text-xs text-slate-400">Uyan ürün türü yok.</p>}
        {didYouMean && (
          <button
            type="button"
            className="block w-full rounded-lg bg-amber-50 px-3 py-2 text-left text-sm text-amber-900 hover:bg-amber-100 dark:bg-amber-900/20 dark:text-amber-100"
            onClick={() => setTerm(didYouMean)}
          >
            Bunu mu demek istediniz: <b>{didYouMean}</b>
          </button>
        )}
        {canCreate && (
          <button
            type="button"
            className={`block w-full rounded-lg border-2 border-dashed px-3 py-2 text-left text-sm font-medium ${
              results.length || draft
                ? 'border-slate-200 text-slate-500 hover:border-blue-300 hover:text-blue-700 dark:border-slate-700 dark:hover:text-blue-300'
                : 'border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/30 dark:text-blue-200'
            }`}
            onClick={() => setCreating(true)}
          >
            {hasTerm ? (
              <>
                ➕ {results.length ? 'Aradığınız yok mu?' : draft ? 'Farklı mı?' : 'Ürün türü yok.'} <b>“{term.trim()}”</b> için
                formla yeni ürün türü oluştur
              </>
            ) : (
              <>➕ Listede olmayan yeni ürün türü oluştur</>
            )}
          </button>
        )}
        {results.length > MAX_RESULTS && (
          <p className="py-1 text-center text-xs text-slate-400">
            {results.length - MAX_RESULTS} sonuç daha — çiplerle ya da aramayla daraltın.
          </p>
        )}
      </div>
    </div>
  );
}
