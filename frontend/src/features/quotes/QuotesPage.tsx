import { magnetic } from '../../components/motion/pointerEffects';
import { SortableList } from '../../components/motion/SortableList';
import { flipList } from '../../components/motion/flipList';
import { Chevron } from '../../components/motion/SlideIn';
import { AnimatedNumber } from '../../components/motion/AnimatedNumber';
import { slideTabs } from '../../components/motion/slideTabs';
import { UsageLimitNotice } from '../../components/UsageLimitNotice';
import { openWaNotify, WaNotifyButton } from '../../components/WaNotifyButton';
import { Can } from '../../components/Can';
import { FieldButton } from '../field/FieldButton';
import { FieldDialog } from '../field/FieldDialog';
import { ServiceLineCard } from './ServiceLineCard';
import { TargetPricePanel } from './TargetPricePanel';
import { MachineSelect, QuoteMachineDialog, QuoteMachineField } from './QuoteMachine';
import { QuotePromisedField } from './QuotePromised';
import { PromisedBadge } from '../processing/PromisedDay';
import { useMachines } from '../../hooks/useReferenceData';
import { AdhocPricePanel } from './AdhocPricePanel';
import { fetchServiceCatalog } from '../../api/services.api';
import { pickLimitNote } from '../../lib/pickLimit';
import { BulkLinesBar } from './BulkLinesBar';
import { OwnerShareBox, SaleSourcePicker, UntrackedOwnerField, type SaleSource } from './UntrackedOwner';
import { clampPercent, ownerShare } from '../../lib/ownerShare';
import { LineExtras, LineGroupBox, LineRow, LineSectionBox, QuoteLinesPeek, type LineChip, type LineExtra } from './LineList';
import { applyBulk, bulkSkipped, commonOf } from '../../lib/bulkLines';
import { bareMaterialName, groupLines, KIND_LABEL, lineSizeParts, reorderWithin, type LineKind } from '../../lib/lineGroups';
import { indexAfterInsert, indexAfterRemove, indexAfterReorder } from '../../lib/lineIndex';
import { bestBundle, bundleLabel } from '../../lib/services';
import { MoreMenu } from '../../components/ui/MoreMenu';
import { useLeaveGuard } from '../../hooks/useLeaveGuard';
import { useUrlState } from '../../hooks/useUrlState';
import { useAuth } from '../../context/AuthContext';
import { computeVatDocument } from '../../lib/vatCalc';
import { fetchFinanceSettings } from '../../api/settings.api';
import { VatPanel, defaultVatChoice, type VatChoice } from './VatPanel';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  convertQuote,
  createQuote,
  deleteQuote,
  fetchQuote,
  fetchQuotes,
  setQuoteStatus,
  type CreateQuoteInput,
  type QuoteFilters,
  type QuoteTemplate,
} from '../../api/quotes.api';
import {
  comparePrices,
  fetchPlate,
  fetchPlatePricing,
  fetchPlateStockLevels,
  fetchPlatesPricing,
  fetchPlateCosts,
  fetchPlates,
  fetchRetailSuggestions,
  setPlateRetailPrice,
  RETAIL_CURRENCIES,
  type PlateCost,
  type PlatePricing,
  type RetailCurrency,
} from '../../api/materials.api';
import { downloadFile, openPdf } from '../../api/documents.api';
import { fetchQueuePlateIds } from '../../api/processing.api';
import { isPartialSheet, platePickSublabel, plateRemainingLabel, stripNamePlaceholders, usedPlateName, usedTemplateName } from '../../lib/plateLabel';
import { SheetDiagram } from '../../components/SheetDiagram';
import { groupPlates, materialKey, plateCategory } from '../../lib/plateGrouping';
import { SearchSelect } from '../../components/SearchSelect';
import { minimumSkipped, quoteLinePreview, UNIT_LABEL, type Minimums } from '../../lib/quoteCalc';
import { ConsumeChoice, MinimumChoice } from './LineStockControls';
import { CustomerPicker } from '../../components/CustomerPicker';
import { SelectedCard } from '../../components/ui/SelectedCard';
import { TemplateFinder } from '../materials/TemplateFinder';
import { QuickMaterialPanel, draftSummary, draftToInput, type NewMaterialDraft } from './QuickMaterialPanel';
import { groupChipClass } from '../../components/GroupSection';
import { Pagination } from '../../components/Pagination';
import { usePageSize } from '../../hooks/usePageSize';
import { useListDensity, DensityToggle } from '../../context/DensityContext';
import { requestQuoteFolders, updateQuote, type QuoteVersion } from '../../api/quotes.api';
import { fetchCustomer } from '../../api/customers.api';
import { QuoteStrategyBadges, QuoteStrategyDialog } from '../price-strategies/StrategyBreakdown';
import { QuotePriceMode, QuoteTotalSplit } from './QuotePriceMode';
import { storedStrategy, strategyBlock, strategyInput, type LineStrategy } from '../../lib/lineStrategy';
import { fetchUsableStrategies } from '../../api/priceStrategies.api';
import { LineStrategyPanel } from './LineStrategyPanel';
import { catalogIn, cutPricingIn, QuoteCurrencyField, QuoteMoneyProvider, roundPrice, useQuoteCurrency } from './quoteMoney';
import { Approx } from '../../components/Money';
import { currencySymbol, LEDGER_CURRENCY } from '../../lib/money';
import { QuoteHistoryBadge, QuoteHistoryDialog } from './QuoteHistory';
import {
  QuoteCutReport,
  QuoteFolders,
  folderPending,
} from '../../components/RunnerStatus';
import { useCutPricing, useMaterialCategories, useMaterialTemplates } from '../../hooks/useReferenceData';
import { useDebounced } from '../../hooks/useDebounced';
import { useSearchBox } from '../../hooks/useSearchBox';
import { keepWhileSearching } from '../../lib/placeholder';
import { confirmDialog } from '../../components/ConfirmDialog';
import { apiErrorMessage, toast, undoToast } from '../../lib/toast';
import { fetchMachines } from '../../api/businessProfile.api';
import { CALC_HINT } from '../../lib/disclaimer';
import { linesFromTemplate, withOwners } from '../../lib/quoteTemplate';
import { isReplaced, revisionPending } from '../../lib/quoteReply';
import { ReplySentBar, RevisionRequestPanel, type SentReply } from './RevisionReply';
import { copyQuoteLines, unitFits, withoutSizeSuffix, type CopiedLine } from '../../lib/quoteCopy';
import { CopiedLineNote } from './CopiedLineNote';
import { mapLimit } from '../../lib/concurrency';
import { PageHeader } from '../../components/ui/PageHeader';
import { canRepriceQuote, PriceEditBanner, RepriceDialog, usePriceEditWindow } from './PriceEditWindow';
import { QuoteFollowBadges, QuoteStatsPanel, QuoteTemplateBar, RejectQuoteDialog, RemindQuoteButton, ShareQuoteButton, waitingDays } from './QuoteFollowUp';
import { OffcutHint } from './OffcutHint';
import { CustomerDiscountBanner, discounted } from './CustomerDiscountBanner';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingBlock, Spinner, SkeletonLines } from '../../components/ui/Loading';
import { Filters } from '../../components/ui/Filters';
import { SearchInput } from '../../components/ui/SearchInput';
import { DATE_PRESETS, DateRangeFilter } from '../../components/ui/DateRangeFilter';
import { useUrlParam } from '../../hooks/useUrlParam';
import { formatDate, formatMoney, formatNumber, isoDay, relativeDay, daysAgoIso, todayIso } from '../../lib/format';
import { RULE_UNIT_LABEL } from '../../api/price-rules.api';
import { FacetChips, useFacets } from '../../components/ui/FacetChips';
import { PLATE_FACETS, SIMPLE_PLATE_FACETS } from '../../lib/catalogKey';
import type {
  MeasurementType,
  Plate,
  Quote,
  QuoteItemInput,
  QuoteStatus,
} from '../../types';
import { NumberInput } from '../../components/ui/NumberInput';
import { closeSaved } from '../../lib/closeSaved';

/**
 * Form içi kalem: backend QuoteItemInput + UI-içi sahip (konsinye) seçimi.
 * ownerMode yalnızca arayüz filtresi: 'auto' (satışta tümü, işlemede alıcının
 * malzemeleri) · 'business' (işletme stoğu) · 'customer' (aranan müşteri).
 */
type FormItem = QuoteItemInput & {
  /**
   * Kalemin KONSİNYE SAHİBİ — seçilen malzemenin gerçek sahibinden türetilir
   * (elle seçime bağlı değildir). Dolu ise satış tutarı sahibin borcundan düşer.
   */
  ownerCustomerId?: string;
  ownerMode?: 'auto' | 'business' | 'customer';
  /** Yalnızca liste filtresi: 'customer' kaynağında aranan müşteri. */
  ownerFilterId?: string;
  // Serbest (stoksuz) satış kalemi: plaka seçmeden ad/ölçü/fiyat ile satış.
  adhoc?: boolean;
  /** Stoksuz kalem ama mal başka müşterinin (stokta kayıtlı değil): sahibi ownerCustomerId, payı carisine yazılır. */
  untracked?: boolean;
  /** Stoksuz kalemin ürün türü (yalnız tarif: marka/renk/kalınlık; stok hareketi yok). */
  adhocTemplateId?: string;
  /** Stoksuz kalemden "işleme olarak da belirt" ile işleme kalemi eklendi. */
  linkedProcessing?: boolean;
  /** Yeni malzeme: teklif onaylanınca stoğa eklenir, kalemin plakası olur. */
  material?: NewMaterialDraft;
  /** Müşteri talebinden açılan taslaktaki malzemesiz işleme satırı: malzeme seçmeden de fiyatlanıp kaydedilir. */
  freeWork?: boolean;
  /** 🔒 Nihai fiyat hesabında birim fiyatı sabit kalır (yalnız arayüz durumu). */
  priceLocked?: boolean;
  /** Kopyalanan tekliften gelen kalem (yalnız arayüz durumu). */
  copied?: CopiedLine;
  /** Seçilen fiyat stratejisi ve hesabı (gönderilen hâli: strategy). */
  pricing?: LineStrategy;
  /** Satırın alanları açık mı ve açıkken durduğu grup (yalnız arayüz durumu). */
  open?: boolean;
  heldKey?: string;
};

/** Kopyadan açılan yeni teklif: eski teklif, hazır kalemler ve bugünkü malzemeler. */
interface QuoteCopy {
  key: number;
  /** Neyin kopyası (başlıkta yazar). */
  from: string;
  quote: Quote;
  items: FormItem[];
  plates: Plate[];
  /** Müşterinin değişiklik istediği teklifin yerine verilecek yeni teklif. */
  replaces?: Quote;
}

/**
 * Kalem kaydedilebilir mi: plaka seçilmiş, yeni malzeme tanımlanmış, hizmette hizmet seçilmiş, serbest (stoksuz)
 * kalemde ad yazılmış ya da müşteri talebinden gelen malzemesiz iş.
 */
export function lineReady(i: Pick<FormItem, 'lineKind' | 'serviceTypeId' | 'plateId' | 'material' | 'adhoc' | 'itemName' | 'freeWork' | 'untracked' | 'ownerCustomerId'>): boolean {
  if (i.untracked && !i.ownerCustomerId) return false;
  if (i.lineKind === 'service') return !!i.serviceTypeId;
  return !!i.plateId || !!i.material || !!((i.adhoc || i.freeWork) && i.itemName?.trim());
}

/** Bugünün yerel tarihi (YYYY-MM-DD) — tarih alanları için. */
function todayStr(): string {
  return todayIso();
}

/**
 * Stoksuz kalemin fişte görünen adı. Ürün türü seçili ve ad elle değiştirilmemişse (nameAuto) ad türden
 * üretilir (türün varsayılan ebadı yerine kalemin ebadı); değilse yazılan serbest ad + (varsa) özel ebat.
 */
function adhocDisplayName(
  it: Pick<FormItem, 'itemName' | 'adhocTemplateId' | 'widthMm' | 'heightMm' | 'billingUnit' | 'nameAuto'>,
  template?: { name: string; defaultSize?: { widthMm: number; heightMm: number } | null },
): string {
  const area = (it.billingUnit ?? 'area') === 'area';
  if (it.nameAuto && template) return usedTemplateName(template, area ? it.widthMm : null, area ? it.heightMm : null);
  const base = it.itemName?.trim() || 'Malzeme';
  const dims =
    it.adhocTemplateId && (it.billingUnit ?? 'area') === 'area' && it.widthMm && it.heightMm
      ? `${it.widthMm}×${it.heightMm}`
      : '';
  return dims && !base.includes(dims) ? `${base} (${dims} mm)` : base;
}

/**
 * Seçilen malzemenin (tek) konsinye sahibi: işletmenin de stoğu varsa ya da
 * malzeme birden çok müşteriye aitse belirsizdir → sahip türetilmez. Kalemde sahip elle seçildiyse
 * (`picked`) ve malzemede onun malı varsa sahip odur.
 */
function plateOwnerCustomerId(plate?: Plate, picked?: string): string | undefined {
  if (!plate) return undefined;
  if (picked && plate.ownerCustomerIds?.includes(picked)) return picked;
  if (Number(plate.quantityInStock) > 0) return undefined;
  const ids = plate.ownerCustomerIds ?? [];
  return ids.length === 1 ? ids[0] : undefined;
}

/**
 * Plaka seçici (gerekirse sahibe göre filtreli). Sahip verilirse yalnızca o
 * müşterinin malzemeleri listelenir (#1). Seçilen plaka nesnesi yukarı bildirilir.
 */
function PlatePicker({
  ownerCustomerId,
  businessOnly,
  excludeOwnerCustomerId,
  preferOwnerName,
  value,
  onPick,
  highlightIds,
  selectedPlate,
}: {
  ownerCustomerId?: string;
  /** Yalnızca işletmeye ait stok listelensin (owner=business filtresi). */
  businessOnly?: boolean;
  excludeOwnerCustomerId?: string;
  /** Bu sahibin (alıcının) malzemeleri listede EN ÜSTTE gruplansın. */
  preferOwnerName?: string;
  value: string;
  onPick: (plateId: string, plate?: Plate) => void;
  /** #7 Zaten başka bir kaleme eklenmiş plakalar ayrı renkte gösterilir. */
  highlightIds?: Set<string>;
  /** #8 Düzenlemede seçili plaka listede olmasa da adı görünsün. */
  selectedPlate?: Plate;
}) {
  // Ürün türü (kategori) filtresi — varsayılan: tümü.
  const [categoryId, setCategoryId] = useState('');
  const { data: categories } = useMaterialCategories();
  // Arama sunucuda yapılır (yazma bitince): ilk 100 kalemle sınırlı kalmaz.
  // Liste yalnız açıkken istenir; yeni sonuç gelene kadar öncekiler kalır.
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const search = useDebounced(term.trim());
  const pickKey = [
    'plates',
    'pick',
    businessOnly ? 'business' : ownerCustomerId ?? 'all',
    excludeOwnerCustomerId ?? '',
    categoryId,
    search,
  ];
  const { data, isFetching } = useQuery({
    queryKey: pickKey,
    queryFn: () =>
      fetchPlates({
        ownerCustomerId: businessOnly ? undefined : ownerCustomerId || undefined,
        owner: businessOnly ? 'business' : undefined,
        excludeOwnerCustomerId: excludeOwnerCustomerId || undefined,
        categoryId: categoryId || undefined,
        search: search || undefined,
        page: 1,
        limit: 100,
      }),
    enabled: open,
    // Yalnız arama değişirken önceki sonuçlar kalır; kaynak/tür değişince
    // eski (başka süzgecin) kalemleri seçilemesin.
    placeholderData: keepWhileSearching(pickKey),
  });
  const items = data?.items ?? [];
  // Seçili plaka listede yoksa (ör. düzenlemede farklı filtre) başa eklenir.
  const merged =
    selectedPlate && !items.some((p) => p.id === selectedPlate.id)
      ? [selectedPlate, ...items]
      : items;

  // İki seviyeli gruplama: ÜRÜN TÜRÜ → AYNI MALZEME → parçalar.
  // Alıcının kendi malzemeleri en üstte kalsın diye tür grupları önce ona
  // göre sıralanır (aynı tür içinde parçalar da öyle).
  const prefers = (p: Plate) =>
    preferOwnerName && p.owners?.includes(preferOwnerName) ? 0 : 1;
  const groups = groupPlates(merged);
  const options = groups.flatMap((g) =>
    g.materials.flatMap((m) =>
      [...m.plates]
        .sort((a, b) => prefers(a) - prefers(b))
        .map((p) => ({
          id: p.id,
          label: p.name,
          group: `${g.category} (${g.count})`,
          subgroup: m.label,
          sublabel: platePickSublabel(p),
          // Kesilmiş (tam olmayan) tabakanın kalan ebadı vurgulanır.
          subtone: isPartialSheet(p) ? ('warn' as const) : undefined,
          highlight: highlightIds?.has(p.id),
        })),
    ),
  );

  return (
    <div className="space-y-1">
      <select
        className="input"
        value={categoryId}
        onChange={(e) => setCategoryId(e.target.value)}
      >
        <option value="">Tüm ürün türleri</option>
        {categories?.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <SearchSelect
        value={value}
        placeholder={
          ownerCustomerId ? 'Sahibin malzemesini ara/seç…' : 'Malzeme/plaka ara/seç…'
        }
        emptyText="Uygun malzeme yok."
        options={options}
        filterLocally={false}
        loading={isFetching}
        stale={term.trim() !== search || isFetching}
        notice={pickLimitNote(items.length, data?.meta.total)}
        onSearchChange={setTerm}
        onOpenChange={setOpen}
        onChange={(id) => onPick(id, merged.find((p) => p.id === id))}
      />
    </div>
  );
}


/**
 * Satış kalemi için malzeme seçici.
 *
 * Açılır liste yerine, seçilen malzemeyi bir KART olarak gösterir; değiştirmek
 * için panel açılır. Panelde tür rozetleri (chip), serbest arama ve ürün
 * türüne → aynı malzemeye göre gruplanmış zengin satırlar bulunur: her satırda
 * kalan ebat/stok, sahibi ve (varsa) satış fiyatı görünür. Böylece hangi
 * malzemeyi seçtiğini görmek için listeyi tekrar açmak gerekmez.
 */
function SalePlatePicker({
  businessOnly,
  ownerCustomerId,
  excludeOwnerCustomerId,
  value,
  selectedPlate,
  highlightIds,
  onPick,
}: {
  businessOnly?: boolean;
  ownerCustomerId?: string;
  excludeOwnerCustomerId?: string;
  value: string;
  selectedPlate?: Plate;
  highlightIds?: Set<string>;
  onPick: (plateId: string, plate?: Plate) => void;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(!value);
  const [categoryId, setCategoryId] = useState('');
  const [term, setTerm] = useState('');
  // Arama sunucuda (sözcük sırası/ondalık yazımı fark etmez: "beyaz 2,8
  // akpolimer"); yazma bitince istenir, ilk 100 kalemle sınırlı kalmaz.
  const search = useDebounced(term.trim());

  const { data: categories } = useMaterialCategories();
  const pickKey = [
    'plates',
    'sale-pick',
    businessOnly ? 'business' : ownerCustomerId ?? 'all',
    excludeOwnerCustomerId ?? '',
    categoryId,
    search,
  ];
  const { data, isFetching } = useQuery({
    queryKey: pickKey,
    queryFn: () =>
      fetchPlates({
        ownerCustomerId: businessOnly ? undefined : ownerCustomerId || undefined,
        owner: businessOnly ? 'business' : undefined,
        excludeOwnerCustomerId: excludeOwnerCustomerId || undefined,
        categoryId: categoryId || undefined,
        search: search || undefined,
        page: 1,
        limit: 100,
      }),
    enabled: open,
    // Yalnız arama değişirken önceki sonuçlar kalır; kaynak/tür değişince
    // eski (başka süzgecin) kalemleri seçilemesin.
    placeholderData: keepWhileSearching(pickKey),
  });

  const all = data?.items ?? [];
  const limitNote = pickLimitNote(all.length, data?.meta.total);
  // Tür içinde marka / kalınlık / ebat / renk çipleriyle daraltma.
  const { simpleCatalog } = useAuth();
  const plateFacets = simpleCatalog ? SIMPLE_PLATE_FACETS : PLATE_FACETS;
  const facets = useFacets(all, plateFacets);
  const groups = groupPlates(facets.filtered);
  // Görünen satırların fiyatları TEK istekte (satır başına ayrı istek değil).
  const priceIds = [...new Set(facets.filtered.map((p) => p.id))].sort().slice(0, 100);
  const { data: prices } = useQuery({
    queryKey: ['plate-pricing', 'batch', priceIds.join(',')],
    queryFn: () => fetchPlatesPricing(priceIds),
    enabled: open && priceIds.length > 0,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });

  // Seçili malzeme: kart olarak özetlenir; TÜM KART tıklanınca seçim açılır.
  if (!open && selectedPlate) {
    return (
      <SelectedCard
        title={selectedPlate.name}
        subtitle={[plateCategory(selectedPlate), platePickSublabel(selectedPlate)]
          .filter(Boolean)
          .join(' · ')}
        titleHint="Başka malzeme seçmek için karta tıklayın"
        onChange={() => setOpen(true)}
      />
    );
  }

  return (
    <div className="space-y-2 rounded-xl border border-slate-300 p-2 dark:border-slate-700">
      <div className="flex items-center gap-2">
        <SearchInput
          className="min-w-0 flex-1"
          placeholder="Malzeme, marka veya renk ara…"
          value={term}
          onChange={setTerm}
          autoFocus
        />
        {selectedPlate && (
          <button
            type="button"
            className="btn-secondary btn-sm shrink-0"
            onClick={() => setOpen(false)}
          >
            Vazgeç
          </button>
        )}
      </div>

      {/* Ürün türü rozetleri — açılır liste yerine tek dokunuşla filtre. */}
      <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
        <button
          className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${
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
        {categories?.map((c) => (
          <button
            key={c.id}
            className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${
              categoryId === c.id
                ? 'bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
            }`}
            onClick={() => {
              setCategoryId(c.id);
              facets.clear();
            }}
          >
            {c.name}
          </button>
        ))}
      </div>

      {(categoryId || term.trim()) && <FacetChips facets={plateFacets} state={facets} />}
      {limitNote && <p className="px-1 text-[11px] text-amber-700 dark:text-amber-400">{limitNote}</p>}

      <div className="max-h-72 space-y-2 overflow-y-auto overscroll-contain">
        {isFetching && !all.length && (
          <SkeletonLines rows={4} label="Malzemeler yükleniyor…" />
        )}
        {groups.map((g) => (
          <div key={g.category}>
            <span
              className={`mb-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${groupChipClass(g.category)}`}
            >
              {g.category} ({g.count})
            </span>
            <div className="space-y-1">
              {g.materials.map((m) => (
                <div key={m.key}>
                  <p className="px-1 text-[11px] font-semibold text-slate-500">
                    {m.label}
                    {m.plates.length > 1 && (
                      <span className="ml-1 font-normal text-slate-400">
                        {m.plates.length} parça
                      </span>
                    )}
                  </p>
                  <div className="space-y-1">
                    {m.plates.map((p) => (
                      <button
                        key={p.id}
                        className={`flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 ${
                          p.id === value
                            ? 'border-emerald-400 bg-emerald-50 dark:bg-emerald-900/20'
                            : 'border-slate-200 dark:border-slate-700'
                        }`}
                        onClick={() => {
                          // Seçilen kalemin fiyatı zaten elde: kalem notları
                          // ayrıca istemesin.
                          const pr = prices?.[p.id];
                          if (pr) qc.setQueryData(['plate-pricing', p.id], pr);
                          onPick(p.id, p);
                          setOpen(false);
                        }}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm">
                            {highlightIds?.has(p.id) ? '✓ ' : ''}
                            {p.name}
                          </span>
                          <span
                            className={`block truncate text-[11px] ${
                              isPartialSheet(p)
                                ? 'font-semibold text-amber-700 dark:text-amber-400'
                                : 'text-slate-500'
                            }`}
                          >
                            {platePickSublabel(p)}
                          </span>
                        </span>
                        <PlatePriceBadge pricing={prices?.[p.id]} />
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
        {!isFetching && !facets.filtered.length && (
          <p className="py-2 text-center text-xs text-slate-400">
            Uygun malzeme yok.
          </p>
        )}
      </div>
    </div>
  );
}

/** İşletmenin kendi stoğundan satış (konsinye / üçüncü kişi malı değil). */
function isOwnStock(it: Pick<QuoteItemInput, 'stockSource'>): boolean {
  return !it.stockSource || it.stockSource === 'business';
}

/**
 * Teklifin satın alınmış malzeme kalemlerindeki kâr: satır tutarı − alış
 * maliyeti × miktar (miktar = satır tutarı ÷ birim fiyat). Alış kaydı olan
 * kalem yoksa null.
 */
function quoteProfit(
  q: Quote,
  costs: Record<string, PlateCost> | undefined,
): { profit: number; revenue: number; cost: number; lines: number } | null {
  if (!costs) return null;
  let revenue = 0;
  let cost = 0;
  let lines = 0;
  // Alış maliyeti ₺ tutulur: teklifin tutarı kendi kuruyla ₺'ye çevrilir.
  const rate = Number(q.total) > 0 && q.baseTotal != null ? Number(q.baseTotal) / Number(q.total) : 1;
  for (const it of q.items) {
    if (it.lineKind !== 'sale' || !it.plateId || !isOwnStock(it)) continue;
    const c = costs[it.plateId];
    const price = Number(it.unitPrice);
    const total = Number(it.lineTotal);
    if (!c?.unitCost || !(price > 0)) continue;
    revenue += total * rate;
    cost += c.unitCost * (total / price);
    lines++;
  }
  if (!lines) return null;
  return { profit: Math.round((revenue - cost) * 100) / 100, revenue, cost: Math.round(cost * 100) / 100, lines };
}

/**
 * Seçim listesinde malzemenin satış fiyatı rozeti (varsa). Fiyat, listenin
 * toplu isteğinden gelir (GET /plates/pricing?ids=…).
 */
function PlatePriceBadge({ pricing: data }: { pricing?: PlatePricing }) {
  if (!data) return null;
  if (data.suggestedUnitPrice == null) {
    return (
      <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-400 dark:bg-slate-800">
        fiyat yok
      </span>
    );
  }
  return (
    <span className="shrink-0 text-right">
      <span className="block text-xs font-semibold">
        {money.format(data.suggestedUnitPrice)}
      </span>
      <span className="block text-[10px] text-slate-400">
        /{UNIT_LABEL[data.unit]}
        {data.priceSource === 'rule' && (
          <span className="ml-1 text-indigo-500" title={data.rule?.label}>
            çatı
          </span>
        )}
        {data.marginPercent != null && (
          <span
            className={`ml-1 font-semibold ${data.marginPercent < 0 ? 'text-red-600' : 'text-emerald-600'}`}
            title="Önerilen fiyatta alışa göre kâr"
          >
            kâr %{formatNumber(data.marginPercent, 1)}
          </span>
        )}
        {data.discountPercent != null && (
          <span className="ml-1 font-semibold text-emerald-600">
            −%{data.discountPercent}
          </span>
        )}
      </span>
    </span>
  );
}

/** Ölçü birimine doğal karşılık gelen fiyat birimi (çevrim gerekmeyen). */
const NATURAL_PRICE_UNIT: Record<string, string> = {
  area: 'per_m2',
  length: 'per_meter',
  weight: 'per_kg',
  piece: 'per_plate',
};

const money = new Intl.NumberFormat('tr-TR', {
  style: 'currency',
  currency: 'TRY',
});

/**
 * Teklif durumları: her durumun kendi rengi var, liste göz ucuyla taranır.
 * cls: durum rozeti · bar: kartın sol şeridi (aynı renk ailesi).
 */
const STATUS: Record<QuoteStatus, { label: string; cls: string; bar: string }> = {
  draft: {
    label: 'Taslak',
    cls: 'bg-slate-200 text-slate-700',
    bar: '!border-l-slate-400',
  },
  sent: {
    label: 'Gönderildi',
    cls: 'bg-blue-100 text-blue-800',
    bar: '!border-l-blue-500',
  },
  accepted: {
    label: 'Kabul edildi',
    cls: 'bg-emerald-100 text-emerald-800',
    bar: '!border-l-emerald-500',
  },
  rejected: {
    label: 'Reddedildi',
    cls: 'bg-red-100 text-red-800',
    bar: '!border-l-red-500',
  },
  expired: {
    label: 'Süresi doldu',
    cls: 'bg-amber-100 text-amber-800',
    bar: '!border-l-amber-500',
  },
  converted: {
    label: 'Dönüştürüldü',
    cls: 'bg-indigo-100 text-indigo-800',
    bar: '!border-l-indigo-500',
  },
};

// (müşteri süzgeci adrese yazılmaz: seçici yalnız adla açılabilir, kimlikten seçili müşteriyi gösteremez)
const QUOTE_URL_KEYS = ['status', 'categoryId', 'from', 'to', 'search', 'page'] as const;


/** Form kalemlerinin sürükle-bırak kimliği: sıra numarası (kalemler sırayla anahtarlanır). */
const lineId = (x: { i: number }) => String(x.i);

/** Kalemler gruplu mu gösterilsin: kişinin tarayıcısında hatırlanır. */
const GROUPED_KEY = 'st_quote_lines_grouped';
const readGrouped = () => {
  try {
    return localStorage.getItem(GROUPED_KEY) !== '0';
  } catch {
    return true;
  }
};
const writeGrouped = (on: boolean) => {
  try {
    localStorage.setItem(GROUPED_KEY, on ? '1' : '0');
  } catch {
    // saklanamıyorsa yalnız bu ekranda geçerli
  }
};
const withKind = (set: Set<LineKind>, kind: LineKind, on: boolean) => {
  const n = new Set(set);
  if (on) n.add(kind);
  else n.delete(kind);
  return n;
};

export function QuotesPage() {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editingQuote, setEditingQuote] = useState<Quote | null>(null);
  const [pageSize, setPageSize] = usePageSize('quotes', 20);
  // (arama, süzgeçler ve sayfa adres çubuğunda: yenileyince / geri gelince / paylaşınca aynı liste)
  const [filters, setFilters] = useUrlState<QuoteFilters>({ page: 1, limit: pageSize }, { keys: QUOTE_URL_KEYS });
  const changePageSize = (n: number) => {
    setPageSize(n);
    setFilters((f) => ({ ...f, limit: n, page: 1 }));
  };
  const { mini, toggle: toggleMini } = useListDensity();

  // Serbest arama (teklif no / müşteri adı): her harfte istek gitmesin diye
  // yazma bitince (~300 ms) filtreye yazılır.
  const [searchText, setSearchText] = useSearchBox(filters.search, (search) => setFilters((f) => ({ ...f, search, page: 1 })));

  // Hızlı arama (Ctrl+K) bağlantıları: ?new=1 yeni teklif formunu açar (yazma
  // izni varsa), ?q=… aramayı doldurur (beklemeden uygulanır).
  const { can, hasFeature, isShopAdmin } = useAuth();
  // Onaylı teklif fiyat düzeltme penceresi (Ayarlar'dan 10 dk açılır).
  const { win: priceWin } = usePriceEditWindow();
  const [repricingId, setRepricingId] = useState<string | null>(null);
  // Reddetme: kayıp nedeni penceresi.
  const [rejecting, setRejecting] = useState<Quote | null>(null);
  // 🕘 Geçmişi açık olan teklif.
  const [historyOf, setHistoryOf] = useState<Quote | null>(null);
  const [strategyOf, setStrategyOf] = useState<Quote | null>(null);
  // 🛠️ Makineye bağlanan teklif (yalnız rapor/kuyruk).
  const [machineFor, setMachineFor] = useState<Quote | null>(null);
  const [fieldOf, setFieldOf] = useState<Quote | null>(null);
  const { data: machines } = useMachines();
  const machineNames = new Map((machines ?? []).map((m) => [m.id, m.name]));
  // Corel/runner/klasör: yalnız sistem sahibinin açtığı işletmelerde (kapalıysa ad bile görünmez).
  const corel = hasFeature('corel');
  useUrlParam('new', () => {
    if (can('quotes', 'write')) setShowForm(true);
  });
  useUrlParam('q', (value) => {
    setSearchText(value);
    setFilters((f) => ({ ...f, search: value.trim() || undefined, page: 1 }));
  });

  const { data, isLoading } = useQuery({
    queryKey: ['quotes', filters],
    queryFn: () => fetchQuotes(filters),
    // Süzgeç değişirken eski liste yerinde kalır; kartlar yeni yerlerine kayar (10).
    placeholderData: keepPreviousData,
    // Yeni dönen ya da klasörü istenen teklif varken klasörün açıldığı
    // kendiliğinden görünsün.
    refetchInterval: (query) =>
      corel && query.state.data?.items.some((q) => folderPending(q)) ? 8_000 : false,
  });
  // Listedeki satış kalemlerinin alış maliyeti: kartta kâr gösterilir.
  const costIds = [
    ...new Set(
      (data?.items ?? []).flatMap((q) =>
        q.items.filter((it) => it.lineKind === 'sale' && it.plateId && isOwnStock(it)).map((it) => it.plateId!),
      ),
    ),
  ].sort();
  const { data: costs } = useQuery({
    queryKey: ['plate-costs', costIds.join(',')],
    queryFn: () => fetchPlateCosts(costIds),
    enabled: costIds.length > 0,
    staleTime: 60_000,
  });
  // Filtre için tür (kategori) listesi. Müşteri süzgeci aranarak seçilir
  // (CustomerPicker): tüm müşteri listesi çekilmez, 100'den sonrası da seçilir.
  const { data: categories } = useMaterialCategories();
  // Seçici, filtreler temizlenince sıfırlansın diye yeniden kurulur (key).
  const [customerFilterKey, setCustomerFilterKey] = useState(0);

  const setFilter = (patch: Partial<QuoteFilters>) =>
    setFilters((f) => ({ ...f, ...patch, page: 1 }));
  // Sunucu da aynı kuralı uygular: hiçbir filtre (arama dahil) yoksa son 1 hafta.
  const hasFilter = !!(
    filters.buyerCustomerId ||
    filters.status ||
    filters.categoryId ||
    filters.from ||
    filters.to ||
    filters.search
  );
  // Etkin filtre sayısı (tarih aralığı tek filtre sayılır).
  const activeCount =
    (filters.from || filters.to ? 1 : 0) +
    (filters.buyerCustomerId ? 1 : 0) +
    (filters.categoryId ? 1 : 0) +
    (filters.status ? 1 : 0) +
    (filters.search ? 1 : 0);
  const clearFilters = () => {
    setSearchText('');
    setFilters({ page: 1, limit: pageSize });
    setCustomerFilterKey((k) => k + 1);
  };
  // Boş listede tek dokunuşla daha geniş aralık: son 30 gün.
  const showLast30Days = () => {
    const preset = DATE_PRESETS.find((p) => p.key === '30d');
    if (preset) setFilter(preset.range());
  };

  const statusMut = useMutation({
    mutationFn: ({ id, status, seenItemId }: { id: string; status: QuoteStatus; seenItemId?: string }) =>
      setQuoteStatus(id, status, seenItemId),
    // Reddedilince de: teklif bu arada değiştiyse yeni hâli görünsün.
    onSettled: () => qc.invalidateQueries({ queryKey: ['quotes'] }),
  });
  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteQuote(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['quotes'] });
      qc.invalidateQueries({ queryKey: ['queue'] });
      // Teklif silme kuyruk işlerini + (varsa) satışı geri alır → ekstre/stok değişir.
      qc.invalidateQueries({ queryKey: ['customers'] });
      qc.invalidateQueries({ queryKey: ['plates'] });
      qc.invalidateQueries({ queryKey: ['processing-history'] });
      qc.invalidateQueries({ queryKey: ['sales'] });
    },
  });

  async function handleDeleteQuote(id: string, quoteNo: string) {
    const ok = await confirmDialog({
      title: `${quoteNo} silinsin mi?`,
      message:
        'Teklife ait tüm kuyruk işleri ve (varsa) satış geri alınır; ilgili borçlar cari ekstreden düşülür.',
      confirmText: 'Sil',
      danger: true,
    });
    if (!ok) return;
    deleteMut.mutate(id, {
      // Silinen teklif düzenleniyorsa form da kapansın.
      onSuccess: () => setEditingQuote((e) => (e?.id === id ? null : e)),
    });
  }

  // Dönüşüm sonucu: kısa özet + işleme eklendiyse kuyruğa geçiş bağlantısı.
  const [convertMsg, setConvertMsg] = useState<{ text: string; queued: number } | null>(null);
  // #1 Kalem başına değil, dönüşüm başına: işaretliyse işleme işleri hemen
  // "tamamlanmış" olarak eklenir (stok düşer + faturalanır). Teklif id → seçim.
  const [completeOnConvert, setCompleteOnConvert] = useState<
    Record<string, boolean>
  >({});
  // Dükkân bilgisayarındaki runner (klasörleri açan) ve klasör isteği.
  const folderMut = useMutation({
    mutationFn: (id: string) => requestQuoteFolders(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['quotes'] }),
  });

  const convertMut = useMutation({
    mutationFn: ({
      id,
      completeProcessing,
      creditOverride,
      seenItemId,
    }: {
      id: string;
      seenItemId?: string;
      completeProcessing: boolean;
      creditOverride?: boolean;
    }) => convertQuote(id, { completeProcessing, creditOverride, seenItemId }),
    // Kredi limiti aşılıyorsa: yönetici onaylarsa aynı dönüşüm izinle yeniden gönderilir (başkası mesajı görür).
    onError: async (err, vars) => {
      const body = (err as { response?: { data?: { code?: string; message?: string } } })?.response?.data;
      if (body?.code === 'QUOTE_CHANGED') void qc.invalidateQueries({ queryKey: ['quotes'] });
      if (body?.code !== 'CREDIT_LIMIT_EXCEEDED' || !isShopAdmin || vars.creditOverride) return;
      const ok = await confirmDialog({
        title: 'Kredi limiti aşılıyor',
        message: `${body.message ?? ''} Yine de dönüştürülsün mü?`,
        confirmText: 'Limiti aş ve dönüştür',
        danger: true,
      });
      if (ok) convertMut.mutate({ ...vars, creditOverride: true });
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['quotes'] });
      qc.invalidateQueries({ queryKey: ['queue'] });
      qc.invalidateQueries({ queryKey: ['customers'] });
      qc.invalidateQueries({ queryKey: ['plates'] });
      const parts: string[] = [];
      if (res.saleId) parts.push('satış oluşturuldu');
      if (res.processingJobIds.length)
        parts.push(`${res.processingJobIds.length} işleme kuyruğa eklendi`);
      setConvertMsg({
        text: parts.length
          ? `Dönüştürüldü: ${parts.join(' · ')}.`
          : 'Teklif dönüştürüldü.',
        queued: res.processingJobIds.length,
      });
    },
  });

  // Liste hafif gelir (kalemlerin malzeme ayrıntısı yok): düzenleme formu
  // canlı ölçü/tutar önizlemesi için tam teklifi ister. Çevrimdışıysa ve
  // kayıtlı kopya yoksa listedeki haliyle açılır.
  const [openingEdit, setOpeningEdit] = useState<string | null>(null);
  // Arka arkaya iki teklif açılırsa geç gelen ilk yanıt ikincinin yerine
  // geçmesin: yalnız en son istenen teklif forma girer.
  const lastEditRequest = useRef<string | null>(null);
  const startEdit = async (q: Quote) => {
    lastEditRequest.current = q.id;
    setOpeningEdit(q.id);
    let full: Quote = q;
    try {
      full = await qc.fetchQuery({
        queryKey: ['quotes', 'detail', q.id],
        queryFn: () => fetchQuote(q.id),
        staleTime: 0,
      });
    } catch {
      // ulaşılamadı: listedeki hâliyle açılır
    }
    if (lastEditRequest.current !== q.id) return;
    setEditingQuote(full);
    setOpeningEdit(null);
  };

  // Teklifi kopyala: eski kalemler bugünkü malzeme, sahip ve hizmet kataloğuyla yeni bir teklif formuna gelir. Eski
  // teklife dokunulmaz; kayıt "Teklif Oluştur" ile yapılır.
  const [copy, setCopy] = useState<QuoteCopy | null>(null);
  // Değişiklik isteğine verilen son yanıt: müşteriye haber verme satırı.
  const [replied, setReplied] = useState<SentReply | null>(null);
  const copyMut = useMutation({
    mutationFn: async ({ id, version, replaces }: { id: string; version?: QuoteVersion; replaces?: Quote }): Promise<QuoteCopy> => {
      const [saved, catalog, machineList] = await Promise.all([
        qc.fetchQuery({ queryKey: ['quotes', 'detail', id], queryFn: () => fetchQuote(id), staleTime: 0 }),
        fetchServiceCatalog(true),
        fetchMachines(),
      ]);
      // Geçmişteki bir hâl: o günkü kalemler ve müşteri.
      const buyerId = version?.fields.buyerCustomerId;
      const quote: Quote = version
        ? {
            ...saved,
            ...version.fields,
            items: version.items,
            buyerCustomer: buyerId && buyerId !== saved.buyerCustomerId ? await fetchCustomer(buyerId).catch(() => undefined) : saved.buyerCustomer,
          }
        : saved;
      const ids = [...new Set(quote.items.map((x) => x.plateId).filter((v): v is string => !!v))];
      const found = await mapLimit(ids, 4, async (plateId) => {
        const [plate, levels] = await Promise.all([fetchPlate(plateId), fetchPlateStockLevels(plateId)]);
        return withOwners(plate, levels);
      });
      // Yalnız "bulunamadı" stokta yok demektir; bağlantı koptuysa kalem boşaltılmaz, kopya açılmaz.
      const broken = found.find((x) => x.status === 'rejected' && (x.reason as { response?: { status?: number } })?.response?.status !== 404);
      if (broken?.status === 'rejected') throw broken.reason;
      const plates = found.flatMap((x) => (x.status === 'fulfilled' ? [x.value] : []));
      const usable = new Set(machineList.filter((m) => m.isActive).map((m) => m.id));
      const items = copyQuoteLines(
        quote.items.map((it) => quoteItemToForm(it, quote)),
        quote.items,
        new Map(plates.map((p) => [p.id, p])),
        plateOwnerCustomerId,
        catalog,
      ).map((it) => (it.machineId && !usable.has(it.machineId) ? { ...it, machineId: undefined } : it));
      return {
        key: Date.now(),
        from: version ? `${quote.quoteNo}, ${version.version}. hali` : quote.quoteNo,
        quote: { ...quote, machineId: quote.machineId && usable.has(quote.machineId) ? quote.machineId : null },
        items,
        plates,
        replaces,
      };
    },
    onSuccess: setCopy,
    onError: (e) => toast.error(apiErrorMessage(e, 'Teklif kopyalanamadı.')),
  });

  // Form açılınca (özellikle listedeki "Düzenle"den) ekranı forma kaydır.
  const newFormRef = useRef<HTMLDivElement>(null);
  const editFormRef = useRef<HTMLDivElement>(null);
  const editingId = editingQuote?.id;
  useEffect(() => {
    if (showForm) newFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [showForm]);
  useEffect(() => {
    if (editingId) editFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [editingId]);

  const copyFormRef = useRef<HTMLDivElement>(null);
  const copyKey = copy?.key;
  useEffect(() => {
    if (copyKey) copyFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [copyKey]);

  /** Yeni teklif (ya da kopya) kaydedildi: listeler tazelenir, tek adımda dönüştüyse sonucu yazılır. */
  const afterCreate = (saved?: Quote) => {
    for (const k of ['quotes', 'queue', 'customers', 'plates', 'processing-history', 'sales'])
      qc.invalidateQueries({ queryKey: [k] });
    // Varsayılan liste son 1 haftayı gösterir: daha eski tarihli (geriye
    // dönük) teklif kaydedilince liste o güne odaklanır, kayıt görünsün.
    const qd = isoDay(saved?.quoteDate);
    if (qd && qd < daysAgoIso(7)) {
      setFilter({ from: qd, to: qd });
    }
    const c = saved?.conversion;
    if (c) {
      const parts: string[] = [];
      if (c.saleId) parts.push('satış oluşturuldu');
      if (c.processingJobIds.length)
        parts.push(
          c.completed
            ? `${c.processingJobIds.length} işleme tamamlanmış olarak işlendi`
            : `${c.processingJobIds.length} işleme kuyruğa eklendi`,
        );
      if (corel) {
        parts.push(
          saved?.skipFolders
            ? 'geriye dönük kayıt: bugün için klasör açılmadı'
            : 'klasörler dükkân bilgisayarında açılıyor',
        );
      }
      setConvertMsg({
        text: `${saved?.quoteNo ?? 'Teklif'} kaydedildi ve dönüştürüldü: ${parts.join(' · ')}.`,
        queued: c.completed ? 0 : c.processingJobIds.length,
      });
    }
  };

  const pagination = data?.meta ? (
    <Pagination
      page={data.meta.page}
      pageCount={data.meta.pageCount}
      total={data.meta.total}
      pageSize={pageSize}
      onPage={(p) => setFilters((f) => ({ ...f, page: p }))}
      onPageSize={changePageSize}
    />
  ) : null;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Teklifler"
        icon="📝"
        help="teklif"
        stretch
        subtitle="Satış ve işleme kalemlerini tek teklifte toplayın; kabul edilen teklifi satışa ve üretim kuyruğuna dönüştürün."
        actions={
          <>
            <DensityToggle mini={mini} onToggle={toggleMini} />
            <Can module="quotes" level="write">
              {showForm ? (
                <button className="btn-secondary" onClick={() => setShowForm(false)}>
                  Kapat
                </button>
              ) : (
                <button
                  className="btn-primary"
                  data-hotkey="n"
                  title="Yeni teklif (N)"
                  onClick={() => setShowForm(true)}
                >
                  + Yeni Teklif
                </button>
              )}
            </Can>
          </>
        }
      />
      <PriceEditBanner />
      <QuoteStatsPanel />
      {rejecting && <RejectQuoteDialog q={rejecting} onClose={() => setRejecting(null)} />}
      {strategyOf && <QuoteStrategyDialog q={strategyOf} onClose={() => setStrategyOf(null)} />}
      {historyOf && (
        <QuoteHistoryDialog
          q={historyOf}
          onClose={() => setHistoryOf(null)}
          onCopy={(version) => {
            copyMut.mutate({ id: historyOf.id, version });
            setHistoryOf(null);
          }}
        />
      )}
      {fieldOf && <FieldDialog kind="quotes" id={fieldOf.id} title={`${fieldOf.quoteNo} — saha`} onClose={() => setFieldOf(null)} />}
      {machineFor && <QuoteMachineDialog q={machineFor} onClose={() => setMachineFor(null)} />}
      {repricingId && <RepriceDialog quoteId={repricingId} onClose={() => setRepricingId(null)} />}

      {replied && <ReplySentBar reply={replied} onClose={() => setReplied(null)} />}
      {convertMsg && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          <span className="font-medium">✓ {convertMsg.text}</span>
          <span className="flex items-center gap-3">
            {convertMsg.queued > 0 && (
              <Can module="processing">
                <Link to="/queue" className="font-semibold underline">
                  Kuyruğa git →
                </Link>
              </Can>
            )}
            <button className="underline" onClick={() => setConvertMsg(null)}>
              Kapat
            </button>
          </span>
        </div>
      )}
      {convertMut.isError && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
        >
          {(convertMut.error as { response?: { data?: { message?: string } } })
            ?.response?.data?.message ?? 'Dönüştürme başarısız.'}
        </div>
      )}

      {showForm && (
        <div ref={newFormRef} className="scroll-mt-4">
          <NewQuoteForm
            onDone={(saved) => {
              setShowForm(false);
              afterCreate(saved);
            }}
            onCancel={() => setShowForm(false)}
          />
        </div>
      )}

      {copy && (
        <div ref={copyFormRef} className="scroll-mt-4">
          <NewQuoteForm
            key={copy.key}
            copyFrom={copy}
            onDone={(saved) => {
              setCopy(closeSaved((x) => x.key, copy.key));
              afterCreate(saved);
              if (copy.replaces && saved?.status === 'draft') {
                setReplied({ q: { ...saved, buyerCustomer: saved.buyerCustomer ?? copy.replaces.buyerCustomer }, kind: 'new_quote' });
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }
            }}
            onCancel={() => setCopy(null)}
          />
        </div>
      )}

      {/* #8 Onaylanmamış teklifin tam düzenlenmesi. */}
      {editingQuote && (
        <div ref={editFormRef} className="scroll-mt-4">
          <NewQuoteForm
            key={editingQuote.id}
            editQuote={editingQuote}
            onDone={(saved) => {
              if (saved?.revisionReply === 'accepted' && revisionPending(editingQuote)) {
                setReplied({ q: { ...saved, buyerCustomer: saved.buyerCustomer ?? editingQuote.buyerCustomer }, kind: 'accepted' });
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }
              setEditingQuote(closeSaved((x) => x.id, editingQuote.id));
              qc.invalidateQueries({ queryKey: ['quotes'] });
            }}
            onCancel={() => setEditingQuote(null)}
          />
        </div>
      )}

      {/* Geçmiş teklif filtresi — arama, tarih aralığı, durum, müşteri, malzeme. */}
      <Filters
        search={
          <SearchInput
            value={searchText}
            onChange={setSearchText}
            placeholder="Ara (teklif no, müşteri)…"
            aria-label="Teklif ara"
          />
        }
        activeCount={activeCount}
        onClear={clearFilters}
      >
        <DateRangeFilter
          value={{ from: filters.from, to: filters.to }}
          onChange={(r) => setFilter({ from: r.from, to: r.to })}
          fromLabel="Başlangıç tarihi"
          toLabel="Bitiş tarihi"
          hint={hasFilter ? 'Tüm tarihler' : 'Filtre yok · son 1 hafta gösteriliyor'}
        />
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <label className="block min-w-0">
            <span className="label">Durum</span>
            <select
              className="input"
              value={filters.status ?? ''}
              onChange={(e) =>
                setFilter({ status: (e.target.value || undefined) as QuoteStatus | undefined })
              }
            >
              <option value="">Tümü</option>
              {(Object.keys(STATUS) as QuoteStatus[]).map((s) => (
                <option key={s} value={s}>
                  {STATUS[s].label}
                </option>
              ))}
            </select>
          </label>
          {/* <label> değil <div>: seçiliyken ada tıklamak "değiştir"i tetiklemesin. */}
          <div className="block min-w-0">
            <span className="label">Müşteri</span>
            <CustomerPicker
              key={customerFilterKey}
              placeholder="Tümü — müşteri ara…"
              onChange={(id) => setFilter({ buyerCustomerId: id || undefined })}
            />
          </div>
          <label className="block min-w-0">
            <span className="label">Malzeme türü</span>
            <select
              className="input"
              value={filters.categoryId ?? ''}
              onChange={(e) => setFilter({ categoryId: e.target.value || undefined })}
            >
              <option value="">Tümü</option>
              {categories?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </Filters>

      {isLoading ? (
        <LoadingBlock rows={4} label="Teklifler yükleniyor…" />
      ) : !data?.items.length ? (
        <>
          {hasFilter ? (
            <EmptyState
              icon="🔍"
              title="Bu filtrelere uyan teklif yok"
              hint="Aramayı değiştirin, tarih aralığını genişletin ya da filtreleri temizleyin."
              action={
                <button className="btn-secondary" onClick={clearFilters}>
                  Filtreleri temizle
                </button>
              }
            />
          ) : (
            <EmptyState
              icon="📝"
              title="Son 1 haftada teklif yok"
              hint="Filtre seçilmediğinde yalnızca son 1 haftanın teklifleri listelenir. Daha eskiler için tarih aralığı seçin ya da yeni bir teklif hazırlayın."
              action={
                <>
                  <button className="btn-secondary" onClick={showLast30Days}>
                    Son 30 günü göster
                  </button>
                  <Can module="quotes" level="write">
                    <button className="btn-primary" onClick={() => setShowForm(true)}>
                      + Yeni Teklif
                    </button>
                  </Can>
                </>
              }
            />
          )}
          {/* Son sayfadaki son kayıt silindiyse geri dönebilmek için. */}
          {(data?.meta.page ?? 1) > 1 && pagination}
        </>
      ) : (
        <div ref={flipList} className="space-y-2">
          <p className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 px-1 text-xs text-slate-500">
            <span>
              <span className="font-semibold text-slate-700">{data.meta?.total ?? data.items.length} teklif</span>
              {' · '}
              {hasFilter ? 'filtreli' : 'son 1 hafta'}
            </span>
            <span>Karara bağlanmamış teklifler en üstte</span>
          </p>
          {data.items.map((q) => {
            const st = isReplaced(q) ? { ...STATUS[q.status], label: 'Yenilendi' } : STATUS[q.status];
            const kindCounts = (
              [
                ['sale', 'satış'],
                ['processing', 'işleme'],
                ['service', 'hizmet'],
              ] as const
            )
              .map(([k, label]) => [q.items.filter((it) => it.lineKind === k).length, label] as const)
              .filter(([n]) => n > 0);
            const kinds =
              kindCounts.length === 1 ? kindCounts[0][1] : kindCounts.map(([n, label]) => `${n} ${label}`).join(' + ');
            // Onayda stoğa girecek (henüz stokta olmayan) malzeme sayısı.
            const pendingMaterial = q.items.filter((it) => it.newMaterial && !it.plateId).length;
            const quoteDiscount = Number(q.discountAmount) || 0;
            // Kuyruğa düşen kalemler (işleme + hizmet).
            const procCount = q.items.filter((it) => it.lineKind !== 'sale').length;
            const undecided = q.status === 'draft' || q.status === 'sent';
            const editable = undecided || (q.status === 'rejected' && !isReplaced(q));
            const editing = editingQuote?.id === q.id;
            return (
              <div
                key={q.id}
                className={`card border-l-4 ${st.bar} ${mini ? '!p-2 space-y-1.5' : 'space-y-3'} ${
                  editing ? 'ring-2 ring-blue-400' : ''
                }`}
              >
                {/* Üst satır: teklif no + durum · müşteri · kalem/tarih — sağda toplam */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-semibold text-slate-900">{q.quoteNo}</span>
                      <span className={`badge ${st.cls}`}>{st.label}</span>
                    </div>
                    <p className={`truncate font-medium text-slate-700 ${mini ? 'text-xs' : 'mt-0.5 text-sm'}`}>
                      {q.buyerCustomer?.name ?? '—'}
                    </p>
                    <p className="text-xs text-slate-500">
                      {q.items.length} kalem{kinds && ` (${kinds})`} · {formatDate(q.quoteDate ?? q.createdAt)}
                      {!mini && q.validUntil && ` · geçerlilik ${formatDate(q.validUntil)}`}
                    </p>
                    {/* Rozetler tek sırada, adın altında: müşteri adı her kartta aynı yerde durur. */}
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 empty:hidden">
                      {/* Dönüşen teklifte gün işlerdedir (kuyrukta tek tek değişebilir), burada yazılmaz. */}
                      {q.promisedDate && (undecided || q.status === 'accepted') && <PromisedBadge day={q.promisedDate} />}
                      <QuoteFollowBadges q={q} />
                      <QuoteHistoryBadge q={q} onOpen={() => setHistoryOf(q)} />
                      <QuoteStrategyBadges q={q} onOpen={() => setStrategyOf(q)} />
                      {q.totalOnly && (
                        <span className="badge bg-slate-100 text-slate-600" title="Kalem fiyatı yok: müşteri yalnız içeriği ve toplamı görür">
                          Toplam fiyat
                        </span>
                      )}
                      {q.priceEditedAt && (
                        <span className="badge bg-amber-100 text-amber-800" title={`Onaydan sonra fiyat düzeltildi: ${formatDate(q.priceEditedAt)}`}>
                          💲 fiyat düzeltildi
                        </span>
                      )}
                      {q.skipFolders && (
                        <span
                          className="badge bg-slate-100 text-slate-600"
                          title={corel ? 'Geriye dönük kayıt: bugün için klasör açılmaz' : 'Geriye dönük kayıt'}
                        >
                          🕘 geriye dönük
                        </span>
                      )}
                    </div>
                    {(() => {
                      const ids = [...new Set([q.machineId, ...q.items.map((it) => it.machineId)].filter((v): v is string => !!v))];
                      if (!ids.length) return null;
                      return (
                        <p className="truncate text-xs text-slate-500" title="Makine (yalnız rapor için; müşteri görmez)">
                          🛠️ {ids.map((id) => machineNames.get(id) ?? 'Silinmiş makine').join(', ')}
                        </p>
                      );
                    })()}
                    {pendingMaterial > 0 && undecided && (
                      <p className="text-xs text-indigo-700 dark:text-indigo-300" title="Teklif kabul edilince stoğa eklenir; reddedilirse stoğa hiç girmez">
                        📦 {pendingMaterial} yeni malzeme onayda stoğa girecek
                      </p>
                    )}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className={`font-bold text-slate-900 ${mini ? 'text-base' : 'text-lg'}`}>
                      {formatMoney(q.total, q.currency)}
                    </p>
                    <Approx amount={q.total} currency={q.currency} className="block" />
                    {quoteDiscount > 0 && (
                      <p className="text-xs text-emerald-700 dark:text-emerald-400" title={q.discountLabel ?? 'Kombinasyon indirimi'}>
                        indirim −{formatMoney(quoteDiscount, q.currency)}
                      </p>
                    )}
                    {(() => {
                      const pr = quoteProfit(q, costs);
                      if (!pr) return null;
                      return (
                        <p
                          className={`text-xs font-semibold ${pr.profit < 0 ? 'text-red-600' : 'text-emerald-700 dark:text-emerald-400'}`}
                          title={`Alış kaydı olan ${pr.lines} satış kaleminde: satış ${money.format(pr.revenue)} − alış ${money.format(pr.cost)}`}
                        >
                          {pr.profit < 0 ? 'Zarar' : 'Kâr'} {pr.profit < 0 ? '−' : '+'}
                          {money.format(Math.abs(pr.profit))}
                        </p>
                      );
                    })()}
                    {!mini && (
                      <p className="text-xs text-slate-500">{relativeDay(q.quoteDate ?? q.createdAt)}</p>
                    )}
                  </div>
                </div>
                {q.items.length > 0 && <QuoteLinesPeek quote={q} />}
                {!mini && q.note && (
                  <p className="line-clamp-2 text-xs italic text-slate-500">“{q.note}”</p>
                )}
                {corel && (
                  <QuoteFolders
                    quote={q}
                    compact={mini}
                    canRequest={can('quotes', 'write')}
                    requesting={folderMut.isPending && folderMut.variables === q.id}
                    onRequest={() => folderMut.mutate(q.id)}
                  />
                )}
                {corel && !mini && <QuoteCutReport quote={q} />}
                {q.totalOnly && !mini && isShopAdmin && q.items.length > 1 && <QuoteTotalSplit items={q.items} currency={q.currency} />}

                {revisionPending(q) && can('quotes', 'write') && (
                  <RevisionRequestPanel
                    q={q}
                    busy={openingEdit === q.id || copyMut.isPending}
                    onAccept={() => void startEdit(q)}
                    onNewQuote={() => copyMut.mutate({ id: q.id, replaces: q })}
                    onRejected={(saved) => setReplied({ q: saved, kind: 'rejected' })}
                    onFind={setSearchText}
                  />
                )}

                {/* Eylemler: sıradaki adım dolgulu, diğerleri ikincil, Sil en sonda. */}
                <div
                  className={`st-row-actions flex flex-wrap items-center gap-2 ${
                    mini ? '' : 'border-t border-slate-100 pt-3'
                  }`}
                >
                  {undecided && (
                    <>
                      <button
                        className={revisionPending(q) ? 'btn-secondary btn-sm' : 'btn-success btn-sm'}
                        disabled={statusMut.isPending}
                        onClick={() => statusMut.mutate({ id: q.id, status: 'accepted', seenItemId: q.items[0]?.id })}
                      >
                        {revisionPending(q) ? 'Teklifi kabul' : 'Kabul'}
                      </button>
                      <button
                        className="btn-secondary btn-sm hidden sm:inline-flex"
                        disabled={statusMut.isPending}
                        onClick={() => setRejecting(q)}
                      >
                        Reddet
                      </button>
                    </>
                  )}
                  {q.status === 'accepted' && (
                    <>
                      {/* İşleme kalemi yoksa "tamamlanmış ekle" seçeneğinin anlamı yok. */}
                      {procCount > 0 && (
                        <label className="flex min-h-[36px] items-center gap-2 text-xs text-slate-600 max-sm:basis-full">
                          <input
                            type="checkbox"
                            checked={!!completeOnConvert[q.id]}
                            onChange={(e) =>
                              setCompleteOnConvert((s) => ({
                                ...s,
                                [q.id]: e.target.checked,
                              }))
                            }
                          />
                          İşlemeleri tamamlanmış olarak ekle
                        </label>
                      )}
                      <button
                        className="btn-primary btn-sm max-sm:basis-full"
                        disabled={convertMut.isPending}
                        onClick={() =>
                          convertMut.mutate({
                            id: q.id,
                            seenItemId: q.items[0]?.id,
                            completeProcessing: !!completeOnConvert[q.id],
                          })
                        }
                      >
                        {convertMut.isPending && convertMut.variables?.id === q.id && (
                          <Spinner />
                        )}
                        Satış/İşlemeye Dönüştür
                      </button>
                    </>
                  )}
                  {/* #8 Onaylanmamış (taslak/gönderildi/red) teklif tümüyle düzenlenebilir. */}
                  {editable && (
                    <button
                      className={editing ? 'btn-ghost btn-sm' : 'btn-secondary btn-sm'}
                      aria-pressed={editing}
                      disabled={openingEdit === q.id}
                      onClick={() => (editing ? setEditingQuote(null) : void startEdit(q))}
                    >
                      {openingEdit === q.id && <Spinner />}
                      {editing ? 'Düzenlemeyi kapat' : 'Düzenle'}
                    </button>
                  )}
                  {can('quotes', 'write') && q.status !== 'rejected' && <ShareQuoteButton q={q} />}
                  {can('quotes', 'write') && (waitingDays(q) ?? 0) >= 3 && <RemindQuoteButton q={q} />}
                  {can('quotes', 'write') && canRepriceQuote(q, priceWin) && (
                    <button
                      className="btn-warning btn-sm"
                      title={`Onaylı teklifte ${q.totalOnly ? 'toplam fiyatı' : 'birim fiyatları'} düzelt (satış, cari ve kuyruk da güncellenir)`}
                      onClick={() => setRepricingId(q.id)}
                    >
                      💲 {q.totalOnly ? 'Fiyatı düzelt' : 'Fiyatları düzelt'}
                    </button>
                  )}
                  {can('quotes', 'write') && (
                    <button
                      className="btn-secondary btn-sm hidden sm:inline-flex"
                      title="Teklifi makineye bağla (yalnız rapor için; müşteri görmez, fiyat değişmez)"
                      onClick={() => setMachineFor(q)}
                    >
                      🛠️ Makine
                    </button>
                  )}
                  {can('quotes', 'write') && (
                    <button
                      className="btn-secondary btn-sm hidden sm:inline-flex"
                      title="Aynı müşteri ve kalemlerle yeni teklif aç (bu teklif değişmez)"
                      disabled={copyMut.isPending}
                      onClick={() => copyMut.mutate({ id: q.id })}
                    >
                      {copyMut.isPending && copyMut.variables?.id === q.id && <Spinner />}
                      Kopyala
                    </button>
                  )}
                  <FieldButton kind="quotes" id={q.id} title={`${q.quoteNo} — saha`} className="btn-secondary btn-sm hidden sm:inline-flex" />
                  {q.buyerCustomerId && <WaNotifyButton relatedType="quote" relatedId={q.id} className="btn-ghost btn-sm hidden sm:inline-flex" />}
                  {/* Dar ekranda ikincil işlemler "⋯" menüsünde: kart iki satır düğmeyle uzamasın. */}
                  <MoreMenu
                    className="ml-auto sm:hidden"
                    label={`${q.quoteNo} — diğer işlemler`}
                    items={[
                      ...(can('quotes') ? [{ label: '📎 Saha', onSelect: () => setFieldOf(q) }] : []),
                      ...(q.buyerCustomerId ? [{ label: 'WhatsApp ile bildir', onSelect: () => void openWaNotify('quote', q.id) }] : []),
                      ...(undecided
                        ? [{ label: 'Reddet', disabled: statusMut.isPending, onSelect: () => setRejecting(q) }]
                        : []),
                      ...(can('quotes', 'write')
                        ? [
                            { label: 'Kopyala', disabled: copyMut.isPending, onSelect: () => copyMut.mutate({ id: q.id }) },
                            { label: '🛠️ Makine', onSelect: () => setMachineFor(q) },
                          ]
                        : []),
                      { label: 'Yazdır / PDF', onSelect: () => openPdf(`/quotes/${q.id}/print`) },
                      { label: 'CSV indir', onSelect: () => downloadFile(`/quotes/${q.id}/csv`, `teklif-${q.quoteNo.replace('/', '-')}.csv`) },
                      { label: 'Sil', danger: true, disabled: deleteMut.isPending, onSelect: () => handleDeleteQuote(q.id, q.quoteNo) },
                    ]}
                  />
                  <button
                    className="btn-secondary btn-sm hidden sm:inline-flex"
                    title="Yazdırılabilir teklif (Ctrl+P ile PDF)"
                    onClick={() => openPdf(`/quotes/${q.id}/print`)}
                  >
                    Yazdır / PDF
                  </button>
                  <button
                    className="btn-secondary btn-sm hidden sm:inline-flex"
                    title="Teklif kalemlerini CSV (tablo) olarak indir"
                    onClick={() =>
                      downloadFile(`/quotes/${q.id}/csv`, `teklif-${q.quoteNo.replace('/', '-')}.csv`)
                    }
                  >
                    CSV
                  </button>
                  <button
                    className="btn-danger-soft btn-sm ml-auto hidden sm:inline-flex"
                    disabled={deleteMut.isPending}
                    onClick={() => handleDeleteQuote(q.id, q.quoteNo)}
                  >
                    Sil
                  </button>
                </div>
              </div>
            );
          })}
          {pagination}
        </div>
      )}
    </div>
  );
}

/**
 * Perakende fiyatı olmayan malzeme için fiyat girme paneli.
 *
 * İki yol sunar: tutarı elle yazmak ya da AYNI TÜRDEKİ başka bir malzemenin
 * (farklı marka/renk olabilir) fiyatını olduğu gibi almak. Fiyat TRY, USD ya
 * da EUR girilebilir; hesaplarda baz para birimine çevrilir.
 */
function RetailPriceEditor({
  plateId,
  current,
  onSaved,
  onClose,
}: {
  plateId: string;
  current: PlatePricing;
  onSaved: (pricing: PlatePricing) => void;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [price, setPrice] = useState(
    current.retailPrice != null ? String(current.retailPrice) : '',
  );
  const [currency, setCurrency] = useState<RetailCurrency>(
    (current.retailCurrency as RetailCurrency) ?? 'TRY',
  );

  const { data: suggestions } = useQuery({
    queryKey: ['retail-suggestions', plateId],
    queryFn: () => fetchRetailSuggestions(plateId),
  });

  const saveMut = useMutation({
    mutationFn: (input: { retailPrice: number; currency: RetailCurrency }) =>
      setPlateRetailPrice(plateId, input),
    onSuccess: (pricing) => {
      // Seçicilerin toplu fiyat listeleri de bu kalemi içerebilir.
      qc.invalidateQueries({ queryKey: ['plate-pricing'] });
      qc.invalidateQueries({ queryKey: ['retail-suggestions'] });
      qc.invalidateQueries({ queryKey: ['price-rules'] });
      onSaved(pricing);
      onClose();
    },
  });

  const amount = Number(price.replace(',', '.'));
  const valid = Number.isFinite(amount) && amount > 0;

  return (
    <div className="space-y-2 rounded-lg border border-indigo-300 bg-indigo-50 p-2 dark:border-indigo-800 dark:bg-indigo-900/20">
      <p className="text-xs font-semibold text-indigo-800 dark:text-indigo-300">
        Perakende fiyat gir ({UNIT_LABEL[current.unit]} başına)
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <NumberInput
          money
          className="input w-32"
          inputMode="decimal"
          min={0}
          step="0.01"
          placeholder="Tutar"
          aria-label="Perakende fiyat"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          autoFocus
        />
        <select
          className="input w-auto"
          aria-label="Para birimi"
          value={currency}
          onChange={(e) => setCurrency(e.target.value as RetailCurrency)}
        >
          {RETAIL_CURRENCIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn-primary btn-sm"
          disabled={!valid || saveMut.isPending}
          onClick={() => saveMut.mutate({ retailPrice: amount, currency })}
        >
          {saveMut.isPending ? 'Kaydediliyor…' : 'Kaydet ve uygula'}
        </button>
        <button type="button" className="btn-secondary btn-sm" onClick={onClose}>
          Vazgeç
        </button>
      </div>

      {saveMut.isError && (
        <p className="text-xs text-red-600">Fiyat kaydedilemedi.</p>
      )}

      {/* Aynı türdeki başka malzemelerin fiyatları — tıkla, aynısını kullan. */}
      {!!suggestions?.length && (
        <div className="space-y-1">
          <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
            Aynı türdeki malzemelerden seç:
          </p>
          <div className="flex flex-wrap gap-1">
            {suggestions.slice(0, 8).map((sug) => (
              <button
                key={sug.plateId}
                className={`rounded-lg border px-2 py-1 text-left text-[11px] hover:bg-white ${
                  sug.sameThickness
                    ? 'border-indigo-300 bg-white dark:bg-slate-900'
                    : 'border-slate-200 bg-slate-50 dark:bg-slate-800'
                }`}
                title="Bu fiyatı alana yaz"
                onClick={() => {
                  setPrice(String(sug.retailPrice));
                  setCurrency(sug.retailCurrency as RetailCurrency);
                }}
              >
                <span className="block font-medium">
                  {[sug.brand, sug.color].filter(Boolean).join(' ') || sug.name}
                  {sug.thicknessMm ? ` · ${sug.thicknessMm}mm` : ''}
                  {sug.sameThickness && (
                    <span className="ml-1 text-indigo-600">aynı kalınlık</span>
                  )}
                </span>
                <span className="block text-slate-500">
                  {sug.retailPrice} {sug.retailCurrency}
                  {sug.retailPriceBase != null &&
                    sug.retailCurrency !== current.baseCurrency && (
                      <> ≈ {money.format(sug.retailPriceBase)}</>
                    )}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Satış kaleminin fiyat özeti: perakende + kâr yüzdesinden gelen öneri ve
 * malzemeci fiyatına göre müşterinin kazandığı indirim.
 *
 * Perakende fiyat tanımlı değilse fiyat girme düğmesi gösterilir — satış
 * fiyatı ancak o zaman otomatik önerilebilir.
 *
 * Kullanıcı fiyatı elle değiştirdiyse indirim GİRİLEN fiyata göre yeniden
 * hesaplanır — ekranda gördüğü oran her zaman gerçek satış fiyatına aittir.
 */
function SalePricingNote({
  plateId,
  unitPrice,
  onPriceSuggested,
}: {
  plateId: string;
  unitPrice: number;
  onPriceSuggested: (price: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const { data } = useQuery({
    queryKey: ['plate-pricing', plateId],
    queryFn: () => fetchPlatePricing(plateId),
    enabled: !!plateId,
  });
  if (!data) return null;

  const market = data.marketCheapest;
  const price = Number(unitPrice) || 0;
  const liveDiscount =
    market && price > 0 && price < market
      ? Math.round((1 - price / market) * 1000) / 10
      : null;

  // Fiyat girme paneli açıksa onu göster.
  if (editing) {
    return (
      <RetailPriceEditor
        plateId={plateId}
        current={data}
        onClose={() => setEditing(false)}
        onSaved={(pricing) => {
          if (pricing.suggestedUnitPrice != null) {
            onPriceSuggested(pricing.suggestedUnitPrice);
          }
        }}
      />
    );
  }

  // Ne kalem fiyatı ne de uyan bir fiyat çatısı var: eklemeyi öner.
  if (data.priceSource == null) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] text-amber-700 dark:text-amber-400">
          {data.rule
            ? `“${data.rule.label}” çatısının fiyatı çevrilemedi (kur yok) — satış fiyatı önerilemiyor.`
            : 'Bu malzemenin fiyatı yok — satış fiyatı otomatik önerilemiyor.'}
        </span>
        <button
          type="button"
          className="btn btn-sm bg-indigo-600 text-white hover:bg-indigo-700"
          onClick={() => setEditing(true)}
        >
          💰 Fiyat ekle
        </button>
        <Link
          to="/price-rules?new=1"
          className="text-[11px] font-medium text-indigo-600 underline dark:text-indigo-400"
        >
          ya da fiyat çatısı tanımla
        </Link>
      </div>
    );
  }

  const rule = data.rule;
  const ruleUnit = rule ? RULE_UNIT_LABEL[rule.unit] : '';
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
      {data.priceSource === 'rule' && rule ? (
        <span>
          <span className="mr-1 rounded-full bg-indigo-100 px-1.5 py-0.5 font-semibold text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300">
            Çatı
          </span>
          {rule.label} · {rule.supplierName ?? 'liste fiyatı'} {formatMoney(rule.price, rule.currency)}/{ruleUnit}
          {data.basePrice != null &&
            (rule.unit !== NATURAL_PRICE_UNIT[data.unit] || rule.currency !== data.baseCurrency) && (
              <> (≈ {money.format(data.basePrice)}/{UNIT_LABEL[data.unit]})</>
            )}{' '}
          + %{data.markupPercent} kâr
          {data.suggestedUnitPrice != null && (
            <> → önerilen {money.format(data.suggestedUnitPrice)}</>
          )}
        </span>
      ) : (
        <span>
          Perakende {data.retailPrice} {data.retailCurrency}
          {data.retailCurrency !== data.baseCurrency &&
            data.retailPriceBase != null && (
              <> (≈ {money.format(data.retailPriceBase)})</>
            )}{' '}
          + %{data.markupPercent} kâr
          {data.suggestedUnitPrice != null && (
            <> → önerilen {money.format(data.suggestedUnitPrice)}</>
          )}
          {rule && <span className="text-slate-400"> (kalem fiyatı; çatı: {rule.label})</span>}
        </span>
      )}
      {market != null && <span>Malzemeci en ucuz: {money.format(market)}</span>}
      {liveDiscount != null && (
        <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
          Piyasadan %{liveDiscount} uygun
        </span>
      )}
      {market != null && liveDiscount == null && price > market + 0.01 && (
        <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-700 dark:bg-amber-900/40 dark:text-amber-200">
          Piyasa fiyatının üzerinde
        </span>
      )}
      {data.suggestedUnitPrice != null &&
        price > 0 &&
        Math.abs(price - data.suggestedUnitPrice) > 0.01 && (
          <span className="text-slate-400">(fiyat elle değiştirildi)</span>
        )}
      <button
        type="button"
        className="rounded px-1 font-medium text-indigo-600 underline dark:text-indigo-400"
        onClick={() => setEditing(true)}
      >
        fiyatı düzenle
      </button>
    </div>
  );
}

/**
 * Satın alınmış malzemede alış maliyeti ve bu satıştaki kâr: son alış
 * (yoksa aynı ürün türünün son alışı) ölçü birimine çevrilir, girilen
 * fiyat ve miktarla kâr hesaplanır. Alış kaydı yoksa hiçbir şey gösterilmez.
 */
function ProfitNote({
  plateId,
  unitPrice,
  measure,
}: {
  plateId: string;
  unitPrice: number;
  measure: number | null;
}) {
  const { data } = useQuery({
    queryKey: ['plate-pricing', plateId],
    queryFn: () => fetchPlatePricing(plateId),
    enabled: !!plateId,
  });
  const cost = data?.cost;
  if (!cost?.unitCost) return null;
  const unit = UNIT_LABEL[data!.unit];
  const perUnitProfit = unitPrice - cost.unitCost;
  const pct = cost.unitCost > 0 ? Math.round((perUnitProfit / cost.unitCost) * 1000) / 10 : null;
  const total = measure != null && unitPrice > 0 ? perUnitProfit * measure : null;
  const loss = perUnitProfit < 0;
  const purchase =
    data!.unit === 'area'
      ? `${formatMoney(cost.purchaseUnitPrice, cost.currency)}/tabaka`
      : `${formatMoney(cost.purchaseUnitPrice, cost.currency)}/${unit}`;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
      <span title={cost.source === 'template' ? 'Bu kalemin alış kaydı yok; aynı ürün türünün son alışı kullanıldı.' : undefined}>
        Alış ≈ <b className="text-slate-700 dark:text-slate-200">{money.format(cost.unitCost)}</b>/{unit}
        <span className="text-slate-400">
          {' '}
          ({purchase} · {formatDate(cost.purchaseDate)}
          {cost.supplierName ? ` · ${cost.supplierName}` : ''}
          {cost.source === 'template' ? ' · aynı ürün türü' : ''})
        </span>
      </span>
      {unitPrice > 0 && (
        <span
          className={`rounded-full px-2 py-0.5 font-semibold ${
            loss
              ? 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'
              : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
          }`}
        >
          {loss ? 'Zarar' : 'Kâr'} {total != null ? `${loss ? '−' : '+'}${money.format(Math.abs(total))}` : ''}
          {pct != null && ` · %${formatNumber(Math.abs(pct), 1)}`}
        </span>
      )}
    </div>
  );
}

function AveragePriceNote({ plateId }: { plateId: string }) {
  const { data } = useQuery({
    queryKey: ['price-compare', plateId],
    queryFn: () => comparePrices(plateId),
    enabled: !!plateId,
  });
  if (!data?.average) return null;
  return (
    <p className="text-xs text-slate-400">
      Ortalama tedarikçi fiyatı: {data.average.amount} {data.average.currency}
    </p>
  );
}

/** Etiketli form alanı sarmalayıcısı — her input'un ne ifade ettiği açıkça görünsün. */
function Field({
  label,
  children,
  className = '',
  required = false,
}: {
  label: string;
  children: ReactNode;
  className?: string;
  /** Zorunlu alan: etiketin yanında kırmızı yıldız. */
  required?: boolean;
}) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="label">
        {label}
        {required && (
          <span className="ml-0.5 text-red-500" aria-hidden>
            *
          </span>
        )}
      </span>
      {children}
    </label>
  );
}

/** #8 Kayıtlı teklif kalemini form kalemine çevirir (düzenleme için). */
function quoteItemToForm(it: Quote['items'][number], quote: Quote): FormItem {
  const consignment =
    it.lineKind === 'sale' && it.stockSource && it.stockSource !== 'business';
  const untracked = it.lineKind === 'sale' && !it.plateId && !it.newMaterial && it.stockSource === 'third_party_untracked';
  // Stoğa onayda girecek malzemenin tarifi (taslak teklif): yeniden "yeni malzeme" taslağı olur.
  const nm = it.newMaterial ?? null;
  const form: FormItem = {
    lineKind: it.lineKind,
    plateId: it.plateId ?? undefined,
    material: nm
      ? {
          templateId: nm.templateId,
          label: it.itemName ?? 'Malzeme',
          measurementType: (nm.measurementType ?? it.billingUnit ?? 'area') as NewMaterialDraft['measurementType'],
          widthMm: nm.widthMm,
          heightMm: nm.heightMm,
          quantityInStock: nm.quantityInStock,
          ownerCustomerId: nm.ownerCustomerId,
          ownerLabel: nm.ownerCustomerId ? 'müşterinin malı' : 'işletme stoğu',
          addedAt: nm.addedAt,
          warehouseId: nm.warehouseId,
        }
      : undefined,
    // Serbest (stoksuz) kalem: plakasız, tarifsiz kaydedilmiş satış kalemi; ürün türü saklıysa geri gelir.
    adhoc: it.lineKind === 'sale' && !it.plateId && !nm,
    freeWork: it.lineKind === 'processing' && !it.plateId && !nm && !!it.itemName?.trim(),
    adhocTemplateId: it.templateId ?? undefined,
    nameAuto: it.nameAuto ?? undefined,
    // Hizmet kalemi
    serviceTypeId: it.serviceTypeId ?? undefined,
    serviceTierId: it.serviceTierId ?? undefined,
    measureValue: it.measureValue != null ? Number(it.measureValue) : undefined,
    minimumMode: it.minimumMode ?? undefined,
    consumeWhole: it.consumeWhole ?? undefined,
    itemName:
      it.itemName && it.templateId && !it.nameAuto && it.billingUnit === 'area'
        ? withoutSizeSuffix(it.itemName, Number(it.widthMm), Number(it.heightMm))
        : it.itemName ?? undefined,
    description: it.description,
    machineId: it.machineId ?? undefined,
    quantity: Number(it.quantity),
    unitPrice: Number(it.unitPrice),
    // Kaydedilen tarih (ISO) → tarih input'u için YYYY-MM-DD.
    itemDate: it.itemDate ? String(it.itemDate).slice(0, 10) : undefined,
    billingUnit: it.billingUnit,
    widthMm: it.widthMm != null ? Number(it.widthMm) : undefined,
    heightMm: it.heightMm != null ? Number(it.heightMm) : undefined,
    lengthMeters: it.lengthMeters != null ? Number(it.lengthMeters) : undefined,
    durationMinutes:
      it.durationMinutes != null ? Number(it.durationMinutes) : undefined,
    stockSource: it.stockSource,
    commissionPercent:
      it.commissionPercent != null ? Number(it.commissionPercent) : undefined,
    ownerCustomerId: consignment ? quote.ownerCustomerId ?? undefined : undefined,
    ownerSettlement: it.ownerSettlement ?? undefined,
    ownerAmount: it.ownerAmount != null ? Number(it.ownerAmount) : undefined,
    untracked: untracked || undefined,
    ownerFilterId: consignment && !untracked ? quote.ownerCustomerId ?? undefined : undefined,
    ownerMode: consignment && !untracked ? 'customer' : 'auto',
  };
  form.pricing = storedStrategy(it, form, quote.buyerCustomerId, quote.currency);
  return form;
}

function NewQuoteForm({
  onDone,
  onCancel,
  editQuote,
  copyFrom,
}: {
  /** Kaydedildi; tek adımda dönüştürüldüyse sonuç da gelir. */
  onDone: (saved?: Quote) => void;
  /** Kaydetmeden kapat (başlıktaki ✕ / Vazgeç). */
  onCancel: () => void;
  editQuote?: Quote;
  /** Eski tekliften kopya: yeni teklif onun müşterisi, kalemleri ve fiyat ayarlarıyla dolu açılır. */
  copyFrom?: QuoteCopy;
}) {
  // Formu dolduran teklif: düzenlenen ya da kopyalanan. (Tarih, teslim günü ve klasör seçimi kopyaya geçmez.)
  const seed = editQuote ?? copyFrom?.quote;
  // Teklifin birimi: kayıtlı teklifteki, yenisinde işletmenin ana birimi. Katalog ve ücretler ₺ tutulur, buna çevrilir.
  const { qm: money, setCurrency } = useQuoteCurrency(seed?.currency);
  const currency = money.currency;
  const sym = currencySymbol(currency);
  // Silinmiş müşteri kopyaya gelmez, alıcı yeniden seçilir.
  const seedBuyer = copyFrom && seed?.buyerCustomer?.deletedAt ? undefined : seed?.buyerCustomer;
  // Müşterinin yanıt bekleyen değişiklik isteği: düzenlemede kabul edilir ya da yerine yeni teklif verilir.
  const replaces = copyFrom?.replaces;
  const request = replaces ?? (editQuote && revisionPending(editQuote) ? editQuote : undefined);
  const [acceptRevision, setAcceptRevision] = useState(true);
  const [replyNote, setReplyNote] = useState('');
  // Corel/klasör seçenekleri yalnız sistem sahibinin açtığı işletmede görünür.
  const corel = useAuth().hasFeature('corel');
  // Yeni teklifte ilk alana (alıcı arama) odaklan; düzenlemede odak değişmez.
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!seed)
      rootRef.current?.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [buyerCustomerId, setBuyer] = useState(editQuote?.buyerCustomerId ?? seedBuyer?.id ?? '');
  // Alıcının adı — seçicide alıcının malzemelerini en üstte gruplamak için.
  const [buyerName, setBuyerName] = useState(
    seedBuyer?.name ?? '',
  );
  const [quoteNote, setQuoteNote] = useState(seed?.note ?? '');
  // 🛠️ İşin yapıldığı makine (yalnız rapor/kuyruk); istenirse kalem kalem.
  const [machineId, setMachineId] = useState<string | null>(seed?.machineId ?? null);
  const [machinePerLine, setMachinePerLine] = useState(() => !!(copyFrom?.items ?? editQuote?.items)?.some((i) => i.machineId));
  // Geriye dönük giriş: teklif tarihi, kaydederken ilerletme ve klasör.
  const [quoteDate, setQuoteDate] = useState(() => isoDay(editQuote?.quoteDate) ?? todayStr());
  // 📅 Müşteriye söz verilen gün: işlere geçer, müşteri görmez.
  const [promisedDate, setPromisedDate] = useState(editQuote?.promisedDate ?? '');
  const [finalizeMode, setFinalizeMode] = useState<'none' | 'convert' | 'complete'>('none');
  const [skipFolders, setSkipFolders] = useState(editQuote?.skipFolders ?? false);
  const [modeTouched, setModeTouched] = useState(!!editQuote);
  const backdated = !!quoteDate && quoteDate < todayStr();
  // Geçmiş bir tarih seçilince önerilen ayarlar (kullanıcı dokunmadıysa):
  // doğrudan tamamlanmış olarak ekle + klasör açma.
  const changeQuoteDate = (v: string) => {
    setQuoteDate(v);
    if (modeTouched) return;
    const past = !!v && v < todayStr();
    setFinalizeMode(past ? 'complete' : 'none');
    setSkipFolders(past);
  };
  // Hangi kalemin "yeni malzeme" paneli açık (kalem sırası).
  const [materialPanel, setMaterialPanel] = useState<number | null>(null);
  // Stoksuz kalemde ürün türü bulucusu açık olan kalem.
  const [adhocPick, setAdhocPick] = useState<number | null>(null);
  // Kalemler sıra numarasıyla çizilir. Silme, geri alma ve sürüklemede numaralar kayar: nesil değişince satırlar
  // yeniden kurulur (seçicinin açık/kapalı hâli başka kaleme geçmesin) ve açık paneller kalemini izler.
  const [lineGen, setLineGen] = useState(0);
  const shiftLines = (move: (open: number | null) => number | null) => {
    setLineGen((g) => g + 1);
    setMaterialPanel(move);
    setAdhocPick(move);
    setSelected(new Set());
  };
  const { data: allTemplates } = useMaterialTemplates();
  const [items, setItems] = useState<FormItem[]>(
    () => copyFrom?.items ?? editQuote?.items.map((it) => quoteItemToForm(it, editQuote)) ?? [],
  );
  // Seçilen plakaların önbelleği (sahibe göre filtreli dropdown'lardan gelenler de
  // dahil) — canlı tutar/m² önizlemesi ve AREA ebat alanları için.
  const [plateCache, setPlateCache] = useState<Record<string, Plate>>(() => {
    const seeded: Record<string, Plate> = Object.fromEntries((copyFrom?.plates ?? []).map((p) => [p.id, p]));
    for (const it of editQuote?.items ?? []) {
      const p = (it as unknown as { plate?: Plate }).plate;
      if (p) seeded[p.id] = p;
    }
    return seeded;
  });
  // Satış kaleminde malzeme seçilince "işleme kalemi olarak da ekleyelim mi?" sorusu.
  const [askFor, setAskFor] = useState<{ index: number; plateId: string } | null>(null);
  // Süreyle/m² ile işleme: varsayılan saatlik ve m² ücreti, asgari süre.
  const { data: baseCutPricing } = useCutPricing();
  const cutPricing = useMemo(() => cutPricingIn(baseCutPricing, money), [baseCutPricing, money]);
  const minMinutes = cutPricing?.minMinutes ?? 0;
  // Asgari fiyatlandırma (Ayarlar › Fiyatlandırma): teklif genelinde ya da kalem kalem kapatılır.
  const [minimumOff, setMinimumOff] = useState(seed?.minimumOff ?? false);
  const allMins: Minimums = {
    minMinutes,
    minArea: cutPricing?.minArea,
    minMeters: cutPricing?.minMeters,
    minPieces: cutPricing?.minPieces,
  };
  // Toplam fiyat: kalemlere fiyat yazılmaz, tek tutar girilir (kalemlerin kendi fiyatı yalnız iç dağılımın ağırlığıdır).
  const [totalOnly, setTotalOnly] = useState(!!seed?.totalOnly);
  const [totalText, setTotalText] = useState(seed?.totalOnly ? String(Number(seed.subtotal)) : '');
  const totalPrice = Math.round((Number(totalText.replace(',', '.')) || 0) * 100) / 100;
  const anyMinimum = [minMinutes, allMins.minArea, allMins.minMeters, allMins.minPieces].some((v) => Number(v) > 0);
  // Kalemin canlı tutarı (sunucuyla aynı kural; asgari tercihine göre).
  const linePreview = (it: FormItem) =>
    quoteLinePreview(it, getPlate(it.plateId), minimumSkipped(it.minimumMode, minimumOff) ? {} : allMins);
  // Birimin asgarisi ("en az 1 m²"); asgari yoksa boş.
  const minimumText = (unit: MeasurementType): string | null => {
    const v =
      unit === 'time' ? minMinutes : unit === 'area' ? allMins.minArea : unit === 'length' ? allMins.minMeters : unit === 'piece' ? allMins.minPieces : 0;
    if (!(Number(v) > 0)) return null;
    const u = unit === 'time' ? 'dk' : unit === 'area' ? 'm²' : unit === 'length' ? 'm' : 'adet';
    return `en az ${formatNumber(Number(v))} ${u}`;
  };
  // Toplu uygulama: seçili kalemler ve fiyatlandırma türü.
  const [selected, setSelected] = useState<Set<number>>(() => new Set());

  const cachePlate = (p?: Plate) =>
    p && setPlateCache((c) => (c[p.id] ? c : { ...c, [p.id]: p }));
  const getPlate = (id?: string): Plate | undefined =>
    id ? plateCache[id] : undefined;

  // Kalem satırı açık mı: eklenen kalem açık gelir, kayıttan gelen kapalı (malzemesi eksikse açık).
  const isLineOpen = (it: FormItem) => it.open ?? !lineReady(it);
  /** Aynı malzeme: ürün türü; yoksa ad. */
  const materialKeyOf = (it: FormItem): string => {
    if (it.lineKind === 'service') return it.serviceTypeId ? `s:${it.serviceTypeId}` : 'n:';
    const p = getPlate(it.plateId);
    if (p) return materialKey(p);
    const t = it.adhocTemplateId ?? it.material?.templateId;
    return t ? `t:${t}` : `n:${bareMaterialName(it.itemName ?? '').toLocaleLowerCase('tr')}`;
  };
  // Açık kalem, alanları değişirken yerinden oynamaz: grubu kapanınca yeniden belirlenir.
  const groupKeyOf = (it: FormItem) => it.heldKey ?? materialKeyOf(it);
  const newLineNo = useRef(0);
  const fresh = (): Pick<FormItem, 'open' | 'heldKey'> => ({ open: true, heldKey: `yeni:${++newLineNo.current}` });
  const withOpen = (it: FormItem, open: boolean): FormItem => ({ ...it, open, heldKey: open ? groupKeyOf(it) : undefined });
  const [grouped, setGrouped] = useState(() => readGrouped());
  const toggleGrouped = () => {
    setGrouped(!grouped);
    writeGrouped(!grouped);
  };
  const [closedKinds, setClosedKinds] = useState<Set<LineKind>>(() => new Set());
  const sections = groupLines(items.map((it) => ({ kind: it.lineKind, key: groupKeyOf(it) })));
  // Ekrandaki sıra numarası (gruplama açıkken kayıttaki sıradan farklı olabilir).
  const shownOrder = grouped ? sections.flatMap((x) => x.indexes) : items.map((_, i) => i);
  const lineNo = (i: number) => shownOrder.indexOf(i) + 1;
  const toggleLine = (i: number, open: boolean) => setItems((l) => l.map((x, k) => (k === i ? withOpen(x, open) : x)));
  const toggleAll = (open: boolean) => {
    setItems((l) => l.map((x) => withOpen(x, open)));
    if (open) setClosedKinds(new Set());
  };
  // Eklenen kalem kendi bölümüne girer: bölüm açılır ve kalem ekrana gelir.
  const linesRef = useRef<HTMLDivElement>(null);
  const [reveal, setReveal] = useState<{ i: number } | null>(null);
  const revealLine = (i: number, kind: LineKind) => {
    setClosedKinds((c) => withKind(c, kind, false));
    setReveal({ i });
  };
  const revealNo = reveal ? lineNo(reveal.i) : 0;
  useEffect(() => {
    if (!reveal || !revealNo) return;
    const t = window.setTimeout(() => linesRef.current?.querySelector(`[data-line="${revealNo}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 400);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reveal]);
  const { data: usableStrategies } = useQuery({ queryKey: ['price-strategies', 'usable'], queryFn: fetchUsableStrategies, staleTime: 60_000 });

  // Halihazırda üretim kuyruğunda (PENDING/IN_PROGRESS — başlatılmamış olsa bile)
  // olan plakaların id'leri: kaleme eklenince sarı uyarı gösterilir (engellenmez).
  // Yalnız plaka kimlikleri istenir (bütün kuyruk değil); ['queue', ...]
  // altında olduğundan kuyruğu değiştiren işlemler bunu da tazeler.
  const { data: queuePlateIds } = useQuery({
    queryKey: ['queue', 'plate-ids'],
    queryFn: fetchQueuePlateIds,
  });
  const queuedPlateIds = new Set(queuePlateIds ?? []);

  // Teklife toplu işleme eklemek için stok kaynağı:
  //  - 'owner'    → yalnızca ALICI müşteriye ait (konsinye) stok (varsayılan),
  //  - 'business' → işletmenin kendi stoğu (müşterinin konsinyesi yoksa da seçilebilsin).
  // Not: bir malzemenin "müşteri adına" görünmesi için stoğa MÜŞTERİYE AİT olarak
  // girilmiş olması gerekir (Stok ekleme → Sahiplik: Müşteriye ait).
  const [stockSource, setStockSource] = useState<'owner' | 'business'>('owner');
  const [stockSearch, setStockSearch] = useState('');
  // Arama sunucuda (yazma bitince): ilk 100 kalemin dışındakiler de bulunur.
  const stockTerm = useDebounced(stockSearch.trim());
  const stockKey = ['plates', 'quote-stock', stockSource, buyerCustomerId, stockTerm];
  const { data: buyerPlatesData } = useQuery({
    queryKey: stockKey,
    enabled: !!buyerCustomerId,
    queryFn: () =>
      // NOT: limit backend'de en fazla 100'dür (Max(100)); 200 istenirse uç 400
      // döndürüp paneli boş bırakıyordu ("müşterinin malzemeleri görünmüyor").
      stockSource === 'owner'
        ? fetchPlates({
            ownerCustomerId: buyerCustomerId,
            search: stockTerm || undefined,
            page: 1,
            limit: 100,
          })
        : fetchPlates({ owner: 'business', search: stockTerm || undefined, page: 1, limit: 100 }),
    // Yalnız arama değişirken önceki liste kalır (başka alıcının/kaynağın
    // malzemeleri seçilemesin).
    placeholderData: keepWhileSearching(stockKey),
  });
  const [selStock, setSelStock] = useState<Set<string>>(new Set());
  const ownerStockAll = buyerPlatesData?.items ?? [];
  const ownerStock = ownerStockAll;
  // İki seviyeli gruplama: ÜRÜN TÜRÜ → AYNI MALZEME → parçalar. Aynı malzemenin
  // onlarca parçası tek başlık altında toplanır, liste okunabilir kalır.
  const stockGroups = groupPlates(ownerStock);
  // Varsayılan olarak alt gruplar kapalı; başlığa tıklayınca parçalar açılır.
  const [openMaterials, setOpenMaterials] = useState<Set<string>>(new Set());
  const toggleMaterial = (key: string) =>
    setOpenMaterials((s) => {
      const n = new Set(s);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
  // Henüz teklife eklenmemiş (seçilebilir) filtreli malzemeler.
  const selectableStock = ownerStock.filter(
    (p) => !items.some((x) => x.plateId === p.id),
  );
  const allStockSelected =
    selectableStock.length > 0 &&
    selectableStock.every((p) => selStock.has(p.id));

  // Bir dizi plakayı işleme kalemi olarak ekler (tekilleştirir): tabaka (AREA)
  // ebattan, şerit/rulo vb. kendi ölçü birimiyle.
  const addStockPlates = (plates: typeof ownerStockAll) => {
    const chosen = plates.filter((p) => !items.some((x) => x.plateId === p.id));
    if (!chosen.length) return;
    chosen.forEach(cachePlate);
    setItems((it) => [
      ...it,
      ...chosen.map((p) => {
        const mt = (p.measurementType ?? 'area') as MeasurementType;
        return {
          lineKind: 'processing' as const,
          plateId: p.id,
          quantity: 1,
          unitPrice: 0,
          billingUnit: mt,
          // Tabaka: en/boy; şerit (LENGTH): kalan uzunluk (metre) ön-dolar,
          // yükseklik KULLANILMAZ. Diğer tiplerde ölçü girilmez.
          ...(mt === 'area'
            ? { widthMm: Number(p.widthMm), heightMm: Number(p.heightMm) }
            : mt === 'length'
              ? { lengthMeters: Number(p.quantityInStock) || undefined }
              : {}),
        };
      }),
    ]);
    setSelStock(new Set());
  };
  const addSelectedStock = () =>
    addStockPlates(ownerStockAll.filter((p) => selStock.has(p.id)));
  // Tek tıkla: arama sonucundaki (filtreli) tüm malzemeleri ekle.
  const addAllFilteredStock = () => addStockPlates(ownerStock);
  // Tümünü seç / seçimi temizle (yalnızca seçilebilir/filtreli olanlar).
  const toggleSelectAllStock = () =>
    setSelStock((s) => {
      const n = new Set(s);
      if (allStockSelected) selectableStock.forEach((p) => n.delete(p.id));
      else selectableStock.forEach((p) => n.add(p.id));
      return n;
    });

  const createMut = useMutation({
    mutationFn: ({ overwrite, ...input }: CreateQuoteInput & { overwrite?: boolean }) =>
      editQuote
        ? updateQuote(editQuote.id, { ...input, seenItemId: overwrite ? undefined : editQuote.items[0]?.id })
        : createQuote(input),
    onSuccess: (res) => onDone(res),
    // Form açıkken başka biri aynı teklifi düzenlediyse onun yazdıkları sessizce silinmez; bu formdaki de kaybolmaz.
    onError: async (err, input) => {
      const body = (err as { response?: { data?: { code?: string } } })?.response?.data;
      if (body?.code !== 'QUOTE_CHANGED') return;
      const ok = await confirmDialog({
        title: 'Teklif bu arada değişti',
        message:
          'Siz düzenlerken başka biri bu teklifi kaydetti. Sizinkini kaydederseniz onun yaptığı değişiklikler silinir. Vazgeçerseniz form açık kalır; yeni hâline listeden bakabilirsiniz.',
        confirmText: 'Benimkini kaydet',
        danger: true,
      });
      if (ok) createMut.mutate({ ...input, overwrite: true });
    },
  });


  const addItem = (lineKind: LineKind) => {
    const ui = fresh();
    setItems((it) => [
      ...it,
      lineKind === 'sale'
        ? { ...ui, lineKind, plateId: '', quantity: 1, unitPrice: 0, stockSource: 'business' }
        : lineKind === 'service'
          ? { ...ui, lineKind, quantity: 1, unitPrice: 0 }
          : { ...ui, lineKind, plateId: '', quantity: 1, unitPrice: 0, billingUnit: 'area' },
    ]);
    revealLine(items.length, lineKind);
  };

  /** Kalemi hemen altına kopyalar (ölçüsü değiştirilmek üzere açık gelir). */
  const duplicate = (i: number) => {
    setItems((l) => [...l.slice(0, i + 1), { ...withOpen(l[i], true), priceLocked: false }, ...l.slice(i + 1)]);
    shiftLines((open) => indexAfterInsert(open, i + 1));
    revealLine(i + 1, items[i].lineKind);
  };

  // Aynı malzemeyi işleme kalemi olarak ekler (satış kalemindeki soruya "Evet" yanıtı). İşlenen malzeme
  // satış kaleminin ebadındadır: 150×300 tabakadan 150×120 satıldıysa işleme de 150×120 (adediyle).
  const addProcessingForPlate = (plateId: string, from?: FormItem) => {
    const area = !from || (from.billingUnit ?? 'area') === 'area';
    const ui = fresh();
    revealLine(items.length, 'processing');
    setItems((it) => [
      ...it,
      {
        ...ui,
        lineKind: 'processing',
        plateId,
        quantity: area && from ? Number(from.quantity) || 1 : 1,
        unitPrice: 0,
        billingUnit: 'area',
        widthMm: area ? from?.widthMm : undefined,
        heightMm: area ? from?.heightMm : undefined,
        itemDate: from?.itemDate,
      },
    ]);
  };

  // "Yeni malzemeli işleme": stokta olmayan / müşterinin getirdiği malzeme için
  // boş bir işleme kalemi ekler ve malzeme panelini açar.
  const addNewMaterialLine = () => {
    const ui = fresh();
    revealLine(items.length, 'processing');
    setItems((it) => [
      ...it,
      { ...ui, lineKind: 'processing', plateId: '', quantity: 1, unitPrice: 0, billingUnit: 'area' },
    ]);
    setMaterialPanel(items.length);
  };

  // Panelden gelen yeni malzemeyi kaleme bağlar; ölçü/birim malzemeden gelir.
  const attachMaterial = (i: number, d: NewMaterialDraft) => {
    const it = items[i];
    if (!it) return;
    const unit: MeasurementType = d.measurementType === 'weight' ? 'piece' : d.measurementType;
    const base: Partial<FormItem> = {
      material: d,
      plateId: '',
      adhoc: false,
      ownerMode: 'auto',
      ownerFilterId: undefined,
      ownerCustomerId: undefined,
      billingUnit: unit,
      itemName: undefined,
      widthMm: unit === 'area' ? d.widthMm : undefined,
      heightMm: unit === 'area' ? d.heightMm : undefined,
    };
    if (unit === 'area') base.quantity = 1;
    if (it.lineKind === 'processing' && unit === 'length') base.lengthMeters = d.quantityInStock;
    if (it.lineKind === 'sale' && (unit === 'length' || unit === 'piece')) base.quantity = d.quantityInStock ?? 1;
    patch(i, base);
    setMaterialPanel(null);
  };

  // Stoksuz kalemde ürün türünden malzeme tarifi: ad, ölçü birimi türden gelir;
  // ebat (örn. 100×200) kalemde elle yazılır. Stok hareketi OLMAZ.
  const pickAdhocTemplate = (i: number, templateId: string, known?: (typeof allTemplates extends (infer T)[] | undefined ? T : never)) => {
    const t = known ?? allTemplates?.find((x) => x.id === templateId);
    if (!t) return;
    const unit = (t.measurementType === 'weight' ? 'piece' : t.measurementType) as MeasurementType;
    patch(i, {
      adhocTemplateId: templateId,
      itemName: stripNamePlaceholders(t.name) || t.name,
      // Ad türden üretilir (kaydedilmez); ad kutusu elle değiştirilirse serbest ad olur.
      nameAuto: true,
      billingUnit: unit,
      quantity: 1,
      linkedProcessing: false,
    });
    setAdhocPick(null);
  };

  // Stoksuz kalemi "işleme olarak da belirt": aynı malzemeyle (ürün türü +
  // özel ebat) bir işleme kalemi ekler; malzeme teklif onaylanınca stoğa
  // girer ve işleme onu kullanır.
  const addProcessingFromAdhoc = (i: number) => {
    const it = items[i];
    const t = allTemplates?.find((x) => x.id === it?.adhocTemplateId);
    if (!it || !t) return;
    const unit = (t.measurementType === 'weight' ? 'piece' : t.measurementType) as MeasurementType;
    const draft: NewMaterialDraft = {
      templateId: t.id,
      label: t.name,
      measurementType: unit,
      widthMm: unit === 'area' ? it.widthMm : undefined,
      heightMm: unit === 'area' || unit === 'length' ? it.heightMm : undefined,
      quantityInStock: unit === 'area' ? 1 : Number(it.quantity) || 1,
      ownerLabel: 'işletme stoğu',
      addedAt: it.itemDate ?? (quoteDate || undefined),
    };
    const ui = fresh();
    revealLine(items.length, 'processing');
    setItems((all) => [
      ...all.map((x, idx) => (idx === i ? { ...x, linkedProcessing: true } : x)),
      {
        ...ui,
        lineKind: 'processing' as const,
        plateId: '',
        quantity: 1,
        unitPrice: 0,
        billingUnit: unit,
        widthMm: draft.widthMm,
        heightMm: unit === 'area' ? draft.heightMm : undefined,
        lengthMeters: unit === 'length' ? Number(it.quantity) || undefined : undefined,
        itemDate: it.itemDate,
        material: draft,
      },
    ]);
  };

  // Hazır şablon: malzemeler bugünkü hâliyle getirilir (ad, ebat ve konsinye sahibi oradan gelir).
  const applyTemplate = async (tpl: QuoteTemplate) => {
    const saved = tpl.items as QuoteItemInput[];
    const ids = [...new Set(saved.map((x) => x.plateId).filter((v): v is string => !!v))];
    const found = await mapLimit(ids, 4, async (id) => {
      const [plate, levels] = await Promise.all([fetchPlate(id), fetchPlateStockLevels(id)]);
      return withOwners(plate, levels);
    });
    const plates = new Map(found.flatMap((r) => (r.status === 'fulfilled' ? [[r.value.id, r.value] as const] : [])));
    plates.forEach((p) => cachePlate(p));
    const { lines, missing } = linesFromTemplate(saved, plates, plateOwnerCustomerId);
    // Konsinye malzemenin komisyonu şablonda yoksa ayardaki oran (malzemeyi elle seçmekle aynı).
    for (const l of lines) {
      if (l.ownerCustomerId && l.commissionPercent == null && l.plateId) {
        const pricing = await fetchPlatePricing(l.plateId).catch(() => null);
        if (pricing?.commissionPercent) l.commissionPercent = pricing.commissionPercent;
      }
    }
    // Şablondaki fiyatlar ₺ saklanır.
    const priced = lines.map((l) => (Number(l.unitPrice) ? { ...l, unitPrice: money.fromBase(Number(l.unitPrice)) } : l));
    setItems((it) => [...it, ...priced]);
    setQuoteNote((n) => (tpl.note && !n.trim() ? tpl.note : n));
    toast.success(`"${tpl.name}" şablonundan ${lines.length} kalem eklendi.`);
    if (missing) toast.warning(`${missing} kalemin malzemesi stokta bulunamadı`, 'O kalemlerde yeni malzeme seçin.');
  };

  /** Birim değişti: yazılı fiyatlar kurla çarpılır (rakamlar aynı kalacaksa 1). Stratejiyle hesaplananlar yeniden hesap ister. */
  const changeCurrency = (next: string, factor: number) => {
    const of = (n: number) => roundPrice(n * factor);
    if (factor !== 1) {
      setItems((list) => list.map((it) => (Number(it.unitPrice) ? { ...it, unitPrice: of(Number(it.unitPrice)) } : it)));
      setTotalText((t) => (totalPrice ? String(Math.round(totalPrice * factor * 100) / 100) : t));
    }
    setTargetText('');
    setTargetOpen(false);
    setAppliedTarget(null);
    setCurrency(next);
  };

  // Alanı değişen kalem o an nasılsa öyle kalır: malzemesi seçilince kendiliğinden kapanmaz, başka gruba atlamaz.
  const patch = (i: number, p: Partial<FormItem>) =>
    setItems((it) => it.map((x, idx) => (idx === i ? { ...(x.open === undefined ? withOpen(x, isLineOpen(x)) : x), ...p } : x)));
  const remove = (i: number) => {
    const gone = items[i];
    setItems((it) => it.filter((_, idx) => idx !== i));
    shiftLines((open) => indexAfterRemove(open, i));
    // 13 Kalem hemen kalkar; 5 sn içinde "Geri al" ile aynı sıraya geri döner.
    if (gone)
      undoToast(`${lineNo(i)}. kalem kaldırıldı`, {
        commit: () => undefined,
        undo: () => {
          setItems((it) => {
            const n = [...it];
            n.splice(Math.min(i, n.length), 0, gone);
            return n;
          });
          shiftLines((open) => indexAfterInsert(open, i));
        },
      });
  };

  // Toplu uygulama: seçili kalemler ve her birinin malzeme birimi.
  const bulkContext = (it: FormItem) => ({
    materialUnit: getPlate(it.plateId)?.measurementType ?? it.material?.measurementType,
    totalOnly,
    round: roundPrice,
  });
  const bulkLines = items.filter((_, i) => selected.has(i)).map((it) => ({ it, c: bulkContext(it) }));
  /** Seçilenlerin kopyaları sona eklenir ve seçili gelir: hemen ölçüleri toplu değiştirilebilsin. */
  const copySelected = () => {
    const copies = bulkLines.map(({ it }): FormItem => ({ ...withOpen(it, false), priceLocked: false }));
    setItems((l) => [...l, ...copies]);
    setSelected(new Set(copies.map((_, k) => items.length + k)));
    setClosedKinds(new Set());
    toast.success(`${copies.length} kalem kopyalandı; kopyalar seçili.`);
  };
  const removeSelected = () => {
    const gone = items.map((it, i) => ({ it, i })).filter(({ i }) => selected.has(i));
    setItems((l) => l.filter((_, i) => !selected.has(i)));
    shiftLines(() => null);
    undoToast(`${gone.length} kalem kaldırıldı`, {
      commit: () => undefined,
      undo: () => {
        setItems((l) => {
          const n = [...l];
          for (const { it, i } of gone) n.splice(Math.min(i, n.length), 0, it);
          return n;
        });
        shiftLines(() => null);
      },
    });
  };
  const toggleMany = (indexes: number[], on: boolean) =>
    setSelected((sel) => {
      const n = new Set(sel);
      for (const i of indexes) {
        if (on) n.add(i);
        else n.delete(i);
      }
      return n;
    });
  /** Bölüm ve grup başlığındaki seçim kutusu (tek kalemlik teklifte gerekmez). */
  const pickOf = (indexes: number[], label: string) =>
    items.length > 1
      ? { label, state: indexes.every((i) => selected.has(i)) ? ('all' as const) : indexes.some((i) => selected.has(i)) ? ('some' as const) : ('none' as const), onChange: (on: boolean) => toggleMany(indexes, on) }
      : undefined;

  // Plaka seçimi (sahibe göre filtreli olabilir): seçilen plakayı önbelleğe al,
  // satış kaleminde işleme-kalemi sorusunu tetikle.
  const onPlatePick = (i: number, lineKind: FormItem['lineKind'], plateId: string, plate?: Plate) => {
    cachePlate(plate);
    // Tabaka satışı tamamen ebattan hesaplandığından adet 1'e sabitlenir.
    const areaSale = lineKind === 'sale' && plate?.measurementType === 'area';
    const p: Partial<FormItem> = { plateId };
    if (areaSale) p.quantity = 1;
    const line = items[i];
    const fits = !plate || unitFits(line?.billingUnit, plate.measurementType ?? 'area');
    // Kopyalanan kalemde yalnız malzeme değişir: konuşulan ölçü ve fiyat kalır, güncel fiyat kalemin altında yazar.
    const keep = !!line?.copied && fits;
    if (lineKind === 'sale' && !fits) {
      // Metreyle satılan malzemeye tabakadan kalan m² birimi ve ebadı uymaz.
      p.billingUnit = undefined;
      p.widthMm = undefined;
      p.heightMm = undefined;
    }
    // Satış kaleminde sahip, seçilen malzemenin GERÇEK sahibinden gelir: müşteri
    // malzemesi karışık ("Tümü") listeden seçilse de konsinye sayılır ve tutarı
    // sahibinin borcundan düşer. Aksi halde aynı müşterinin ikinci, üçüncü
    // malzemesi "işletme stoğu" gibi kaydolup carisine hiç yansımıyordu.
    if (lineKind === 'sale') {
      p.ownerCustomerId =
        line?.ownerMode === 'business' ? undefined : plateOwnerCustomerId(plate, line?.ownerMode === 'customer' ? line.ownerFilterId : undefined);
    }
    // #2 İşleme kaleminde faturalama birimi, seçilen malzemenin ölçüm tipinden
    // gelir: şeritte (LENGTH) METRE, tabakada (AREA) en/boy. Şeritte kalan uzunluk
    // (metre) ön-doldurulur ve yükseklik/ebat KULLANILMAZ (yükseklik = uzunluk
    // karışıklığını önler).
    if (lineKind === 'processing' && plate && items[i]?.billingUnit === 'time') {
      // Süreyle fiyatlanan iş süreyle kalır; en/boy kullanılan parçadır.
      p.lengthMeters = undefined;
    } else if (lineKind === 'processing' && plate) {
      const mt = (plate.measurementType ?? 'area') as MeasurementType;
      p.billingUnit = mt;
      if (keep && line.billingUnit === mt) {
        // ölçü eski tekliften
      } else if (mt === 'length') {
        p.lengthMeters = Number(plate.quantityInStock) || undefined;
        p.widthMm = undefined;
        p.heightMm = undefined;
      } else if (mt === 'area') {
        p.widthMm = plate.widthMm != null ? Number(plate.widthMm) : undefined;
        p.heightMm = plate.heightMm != null ? Number(plate.heightMm) : undefined;
        p.lengthMeters = undefined;
      } else {
        p.widthMm = undefined;
        p.heightMm = undefined;
        p.lengthMeters = undefined;
      }
    }
    patch(i, p);
    if (lineKind === 'sale') {
      setAskFor(plateId ? { index: i, plateId } : null);
      // Satış fiyatı otomatik: perakende fiyat × (1 + kâr%). Konsinye
      // satışta komisyon oranı da ayarlardaki varsayılandan gelir.
      if (plateId) {
        fetchPlatePricing(plateId)
          .then((pricing) => {
            const next: Partial<FormItem> = {};
            if (pricing.suggestedUnitPrice != null && !keep && money.rate) {
              next.unitPrice = money.fromBase(pricing.suggestedUnitPrice);
            }
            if (p.ownerCustomerId && pricing.commissionPercent && !(keep && line.commissionPercent != null)) {
              next.commissionPercent = pricing.commissionPercent;
            }
            if (Object.keys(next).length) patch(i, next);
          })
          .catch(() => undefined);
      }
    }
  };

  // #1 Sahip (konsinye) filtresi değişince o kalemin plakasını sıfırla (sahibin
  // malzemeleri yeniden listelenir). Kalemin sahibi malzeme seçilince belirlenir.
  const onOwnerPick = (i: number, ownerId: string) =>
    patch(i, {
      ownerFilterId: ownerId || undefined,
      ownerCustomerId: undefined,
      plateId: '',
    });

  /** Satılan malın kaynağı değişince malzeme seçimi sıfırlanır; stoksuzlar arasında yazılanlar kalır. */
  const pickSource = (i: number, source: SaleSource) => {
    const it = items[i];
    const free = source !== 'stock';
    patch(i, {
      adhoc: free,
      untracked: source === 'owner' || undefined,
      plateId: '',
      // Aynı teklifte tek sahip olur: önceki kalemde seçilmişse hazır gelir.
      ownerCustomerId: source === 'owner' ? distinctOwners[0] : undefined,
      ownerSettlement: source === 'owner' ? 'commission_percent' : undefined,
      ownerAmount: undefined,
      ownerFilterId: undefined,
      ownerMode: 'auto',
      itemName: free ? it.itemName ?? '' : undefined,
      billingUnit: free ? it.billingUnit ?? 'area' : undefined,
      ...(free && it.adhoc ? {} : { quantity: 1 }),
    });
  };

  // Tek teklifte tek malzeme sahibi (satış modeli gereği).
  const distinctOwners = [
    ...new Set(
      items
        .filter((it) => it.lineKind === 'sale' && it.ownerCustomerId)
        .map((it) => it.ownerCustomerId as string),
    ),
  ];
  const ownerConflict = distinctOwners.length > 1;
  // Başka müşterinin stokta kayıtlı olmayan malı alıcının kendisine satılamaz.
  const ownerIsBuyer = items.some((it) => it.untracked && !!it.ownerCustomerId && it.ownerCustomerId === buyerCustomerId);
  const { data: saleOwner } = useQuery({
    queryKey: ['customers', 'one', distinctOwners[0]],
    queryFn: () => fetchCustomer(distinctOwners[0]),
    enabled: distinctOwners.length === 1 && items.some((it) => it.untracked),
  });

  const canSubmit =
    buyerCustomerId &&
    items.length > 0 &&
    items.every(lineReady) &&
    (totalOnly ? totalPrice > 0 && !distinctOwners.length : items.every((it) => strategyBlock(it, buyerCustomerId, currency) === 'none')) &&
    !ownerConflict &&
    !ownerIsBuyer;

  // Hizmet kataloğu (hizmet kalemleri ve kombinasyon indirimi).
  const { data: baseCatalog } = useQuery({
    queryKey: ['service-catalog', 'active'],
    queryFn: () => fetchServiceCatalog(true),
    staleTime: 60_000,
  });
  const serviceCatalog = useMemo(() => catalogIn(baseCatalog, money), [baseCatalog, money]);
  // Bu teklifte kombinasyon indirimi kaldırıldı mı (kendiliğinden eklenen satır).
  const [discountOff, setDiscountOff] = useState(seed?.discountOff ?? false);

  // Teklif henüz oluşturulmadan satır tutarları + genel toplam (canlı tahmin).
  const lineSum = items.reduce(
    (sum, it) => sum + linePreview(it)
        .lineTotal,
    0,
  );
  const subTotal = totalOnly ? totalPrice : lineSum;
  // Kombinasyon indirimi (sunucuyla aynı kural): paketteki hizmetlerin hepsi teklifteyse.
  const bundleHit =
    !totalOnly && serviceCatalog && items.some((it) => it.serviceTypeId)
      ? bestBundle(
          serviceCatalog.bundles,
          items.map((it) => ({ serviceTypeId: it.serviceTypeId, lineTotal: linePreview(it).lineTotal })),
        )
      : null;
  const discount = bundleHit && !discountOff ? bundleHit.amount : 0;
  // KDV ve vade (docs/MALI.md). KDV kapalı işletmede toplam eskisi gibi kalem toplamıdır.
  const { hasFeature: hasFinanceFeature } = useAuth();
  const { data: storedFinance } = useQuery({
    queryKey: ['settings', 'finance'],
    queryFn: fetchFinanceSettings,
    staleTime: 60_000,
  });
  // Gelişmiş mali özellikler kapalıyken KDV hiç sunulmaz (docs/MALI.md); yalnız vade alanı kalır.
  const finance = hasFinanceFeature('advancedFinance') ? storedFinance : undefined;
  const [vatEdit, setVatEdit] = useState<Partial<VatChoice>>(() => {
    if (!seed) return {};
    const first = seed.items.find((i) => i.vatRate != null);
    return {
      ...(seed.vatMode ? { mode: seed.vatMode } : {}),
      ...(first ? { rate: Number(first.vatRate), tenths: Number(first.withholdingTenths ?? 0) } : {}),
      ...(seed.paymentTermDays ? { termDays: String(seed.paymentTermDays) } : {}),
    };
  });
  const vat: VatChoice = { ...defaultVatChoice(finance), ...vatEdit };
  const vatLines = totalOnly
    ? [{ amount: totalPrice, discountable: true }]
    : items.map((it) => ({
        amount: linePreview(it).lineTotal,
        // Kombinasyon indirimi yalnız hizmet kalemlerine paylaştırılır.
        discountable: discount > 0 ? !!it.serviceTypeId : true,
      }));
  const vatDoc =
    finance?.vatEnabled && vat.mode !== 'none'
      ? computeVatDocument(
          vat.mode,
          vatLines.map((l) => ({ amount: l.amount, vatRate: vat.rate, withholdingTenths: vat.tenths, discountable: l.discountable })),
          discount,
        )
      : null;
  const grandTotal = vatDoc ? vatDoc.grandTotal : subTotal - discount;

  // 🎯 Nihai fiyat: KDV hariç toplam istenen tutara getirilir (sabit kalemler değişmez).
  /** Verilen kalemlerin KDV hariç toplamı (yukarıdaki toplamla aynı kural: asgariler, kombinasyon indirimi, KDV biçimi). */
  const netTotalOf = (list: FormItem[]): number => {
    const totals = list.map((it) => linePreview(it).lineTotal);
    const sum = totals.reduce((a, b) => a + b, 0);
    const off =
      serviceCatalog && !discountOff
        ? bestBundle(serviceCatalog.bundles, list.map((it, i) => ({ serviceTypeId: it.serviceTypeId, lineTotal: totals[i] })))?.amount ?? 0
        : 0;
    if (!(finance?.vatEnabled && vat.mode !== 'none')) return Math.round((sum - off) * 100) / 100;
    return computeVatDocument(
      vat.mode,
      list.map((it, i) => ({
        amount: totals[i],
        vatRate: vat.rate,
        withholdingTenths: vat.tenths,
        discountable: off > 0 ? !!it.serviceTypeId : true,
      })),
      off,
    ).netTotal;
  };
  const netTotal = netTotalOf(items);
  const [targetOpen, setTargetOpen] = useState(false);
  const [targetText, setTargetText] = useState('');
  // Uygulanan nihai fiyat: ölçü/adet sonradan değişirse fiyatlar kendiliğinden oynamaz, yeniden uygulama önerilir.
  const [appliedTarget, setAppliedTarget] = useState<{ value: number; total: number } | null>(null);
  const targetDrift = !!appliedTarget && Math.abs(netTotal - appliedTarget.total) >= 0.005;
  const targetRef = useRef<HTMLDivElement>(null);
  // Panel kapanınca form kısalır ve yukarı kaçardı: kaydet düğmesi ekranda kalsın, form kapandı sanılmasın.
  const targetWasOpen = useRef(false);
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (targetWasOpen.current && !targetOpen && root && root.getBoundingClientRect().bottom < window.innerHeight) {
      root.scrollIntoView({ block: 'end', behavior: 'instant' });
    }
    targetWasOpen.current = targetOpen;
  }, [targetOpen]);
  const openTarget = (value?: number) => {
    if (value != null) setTargetText(String(value));
    setTargetOpen(true);
    requestAnimationFrame(() => targetRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
  };
  const itemName = (it: FormItem): string => {
    const p = getPlate(it.plateId);
    if (p) return usedPlateName(p, it.widthMm, it.heightMm, it.billingUnit ?? p.measurementType);
    if (it.adhoc && it.adhocTemplateId) return adhocDisplayName(it, allTemplates?.find((t) => t.id === it.adhocTemplateId));
    return it.itemName || it.material?.label || (it.lineKind === 'service' ? 'Hizmet seçilmedi' : 'Malzeme seçilmedi');
  };
  /** Kaleme özel makine satırı ("Kalemlere ayrı makine seç" açıkken). */
  const lineMachine = (it: FormItem, i: number) =>
    machinePerLine && (
      <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
        <span>🛠️ Makine</span>
        <MachineSelect
          className="input !w-full sm:!w-64"
          label={`${lineNo(i)}. kalemin makinesi`}
          emptyLabel="Teklifin makinesi"
          value={it.machineId}
          onChange={(id) => patch(i, { machineId: id ?? undefined })}
        />
      </div>
    );
  /** Toplam fiyata geçilince o ana kadarki kalem toplamı hazır gelir; kalem kaleme dönünce kalem fiyatları durur. */
  const changeMode = (v: boolean) => {
    if (v && !totalText && lineSum > 0) setTotalText(String(Math.round((lineSum - discount) * 100) / 100));
    if (v) {
      setTargetOpen(false);
      setAppliedTarget(null);
    }
    setTotalOnly(v);
  };
  /** Kopyalanan kalemde: seçilecek malzeme ya da farklıysa güncel fiyat. */
  const copiedNote = (it: FormItem, i: number, unit?: MeasurementType) =>
    it.copied && (
      <CopiedLineNote item={it} unit={unit} catalog={serviceCatalog} cutPricing={cutPricing} onApply={(unitPrice) => patch(i, { unitPrice })} hidePrice={totalOnly} />
    );
  /** Kalemin açık satırda gösterilen hesabı: "0,5 m² × ₺1.200,00". Toplam fiyatlı teklifte ve ölçü eksikken boş. */
  const lineCalc = (it: FormItem): string => {
    const p = linePreview(it);
    if (totalOnly || !Number(it.unitPrice)) return '';
    if (p.unit === 'time' && it.lineKind !== 'service')
      return p.billedMinutes != null ? `${formatNumber(p.billedMinutes)} dk × ${money.unit(it.unitPrice)}/saat` : '';
    const m = p.billedMeasure ?? p.measure;
    return m != null ? `${formatNumber(m)} ${UNIT_LABEL[p.unit]} × ${money.unit(it.unitPrice)}` : '';
  };
  /** Kapalı satırda görünen uyarılar. */
  const lineChips = (it: FormItem, i: number): LineChip[] => {
    const p = linePreview(it);
    const out: LineChip[] = [];
    if (!lineReady(it)) out.push({ text: it.lineKind === 'service' ? 'hizmet seçin' : it.untracked && !it.ownerCustomerId ? 'malın sahibini seçin' : 'malzeme seçin', tone: 'warn' });
    if (!totalOnly && !Number(it.unitPrice)) out.push({ text: 'birim fiyat yok', tone: 'warn' });
    if (!totalOnly && it.copied && Number(it.unitPrice)) out.push({ text: 'birim fiyatı kontrol edin', tone: 'warn' });
    if (!totalOnly && p.unit === 'time' && it.lineKind === 'processing' && p.billedMinutes == null) out.push({ text: 'süre yok', tone: 'warn' });
    if (!totalOnly && strategyBlock(it, buyerCustomerId, currency) !== 'none') out.push({ text: 'fiyatı hesaplayın', tone: 'warn' });
    if (it.plateId && queuedPlateIds.has(it.plateId)) out.push({ text: 'üretim kuyruğunda', tone: 'warn' });
    if (askFor?.index === i && askFor.plateId === it.plateId) out.push({ text: 'işleme de eklensin mi?', tone: 'info' });
    if (!totalOnly && (p.billedMeasure != null || (p.billedMinutes != null && p.billedMinutes > Number(it.durationMinutes ?? 0))))
      out.push({ text: `asgari ${p.billedMeasure != null ? `${formatNumber(p.billedMeasure)} ${UNIT_LABEL[p.unit]}` : `${formatNumber(p.billedMinutes!)} dk`}`, tone: 'info' });
    if (it.untracked && it.ownerCustomerId) out.push({ text: `${saleOwner?.name ?? 'müşteri'} malı · stoksuz`, tone: 'info' });
    else if (it.ownerCustomerId && it.lineKind === 'sale') out.push({ text: `müşteri malzemesi %${formatNumber(Number(it.commissionPercent) || 0)}`, tone: 'info' });
    if (it.priceLocked && !totalOnly) out.push({ text: '🔒 fiyat sabit', tone: 'info' });
    return out;
  };
  const lineUnit = (it: FormItem): MeasurementType => it.billingUnit ?? getPlate(it.plateId)?.measurementType ?? (it.adhoc ? 'area' : 'piece');
  const bareName = (it: FormItem): string =>
    it.lineKind === 'service' ? itemName(it) : bareMaterialName(getPlate(it.plateId)?.name ?? itemName(it));
  /** `inGroup`: malzemenin adı grubun başlığında; satırda ölçü yazar. */
  const lineRow = (i: number, handle: ReactNode, inGroup: boolean): ReactNode => {
    const it = items[i];
    const { size, count } = lineSizeParts(it, lineUnit(it));
    const note = it.description && !isLineOpen(it) ? `“${it.description}”` : '';
    const title = inGroup ? size || count || 'Ölçü yok' : bareName(it);
    const meta = [!inGroup && size, (size || !inGroup) && count, note].filter(Boolean).join(' · ');
    return (
      <LineRow
        showKind={!grouped}
        kind={it.lineKind}
        no={lineNo(i)}
        handle={handle}
        checked={selected.has(i)}
        onCheck={(on) =>
          setSelected((sel) => {
            const n = new Set(sel);
            if (on) n.add(i);
            else n.delete(i);
            return n;
          })
        }
        title={title}
        faded={!lineReady(it)}
        meta={meta}
        calc={lineCalc(it)}
        total={totalOnly ? null : money.format(linePreview(it).lineTotal)}
        chips={isLineOpen(it) ? [] : lineChips(it, i)}
        open={isLineOpen(it)}
        onToggle={() => toggleLine(i, !isLineOpen(it))}
      >
        {lineBody(it, i)}
      </LineRow>
    );
  };
  const lineList = (indexes: number[], inGroup: boolean) => (
    <SortableList
      controlled
      className="divide-y divide-slate-100 dark:divide-slate-700"
      items={indexes.map((i) => ({ i }))}
      getId={lineId}
      onReorder={(ids) => {
        const order = reorderWithin(items.length, ids.map(Number));
        setItems((it) => order.map((k) => it[k]).filter(Boolean));
        shiftLines((open) => indexAfterReorder(open, order.map(String)));
      }}
      render={({ i }, handle) => lineRow(i, handle, inGroup)}
    />
  );
  const sumOf = (indexes: number[]) => (totalOnly ? null : money.format(indexes.reduce((s, i) => s + linePreview(items[i]).lineTotal, 0)));
  const groupMeta = (kind: LineKind, indexes: number[]) => {
    const all = indexes.map((i) => linePreview(items[i]));
    const area = all.every((p) => p.unit === 'area') ? all.reduce((s, p) => s + (p.measure ?? 0), 0) : 0;
    return `${indexes.length} ${kind === 'sale' ? 'parça' : 'iş'}${area ? ` · ${formatNumber(area)} m²` : ''}`;
  };

  /** Açık kalemin alanları. Az kullanılanlar alttaki küçük düğmelerdedir (LineExtras). */
  const lineBody = (item: FormItem, i: number): ReactNode => {
    const no = lineNo(i);
    // Kalem notu cari ekstrede satış açıklamasına eklenir.
    const noteField = (
            <Field label="Kalem notu (ekstrede görünür, opsiyonel)">
              <input
                className="input"
                placeholder="Örn. özel kesim / iskonto sebebi…"
                value={item.description ?? ''}
                onChange={(e) => patch(i, { description: e.target.value || undefined })}
              />
            </Field>
    );
    if (item.lineKind === 'service') {
      return (
        <div key={lineGen} className="space-y-2">
          <ServiceLineCard item={item} catalog={serviceCatalog} onChange={(p) => patch(i, p)} hidePrice={totalOnly} />
          {copiedNote(item, i, item.billingUnit)}
          {lineMachine(item, i)}
          <LineExtras
            no={no}
            extras={[{ id: 'not', label: item.description ? `Not: ${item.description}` : 'Not ekle', active: !!item.description, pinned: true, content: noteField }]}
            locked={item.priceLocked}
            onLock={totalOnly ? undefined : () => patch(i, { priceLocked: !item.priceLocked })}
            onCopy={() => duplicate(i)}
            onRemove={() => remove(i)}
          />
        </div>
      );
    }
        const plate = getPlate(item.plateId);
        const preview = linePreview(item);
        // Satış kaleminin ölçü birimi: serbest kalemde kalemin billingUnit'i,
        // plaka seçilmişse plakanın ölçüm tipi. Adet/ebat alanlarını bu belirler.
        // (Stoktaki malzemede kalemde seçilen fiyatlandırma türü önce gelir: tabaka adetle de satılır.)
        const saleUnit: MeasurementType | undefined = item.adhoc
          ? item.billingUnit ?? 'area'
          : item.billingUnit ?? plate?.measurementType;
        // Tabaka (m²) malzeme: onayda tamamı mı yalnız kesilen parça mı düşülecek.
        const sheet =
          plate?.measurementType === 'area'
            ? { w: plate.widthMm, h: plate.heightMm }
            : item.material && item.material.measurementType === 'area'
              ? { w: item.material.widthMm, h: item.material.heightMm }
              : null;
        const minText = totalOnly ? null : minimumText(preview.unit);
        const isLengthSale = item.lineKind === 'sale' && saleUnit === 'length';
        const isAreaSale = item.lineKind === 'sale' && saleUnit === 'area';
        // #7 Bu teklifte başka bir kaleme zaten eklenmiş plakalar (seçicide ayrı
        // renkte gösterilir; aynı özellikli tabakaları ayırt etmek için).
        const otherPlateIds = new Set(
          items
            .filter((_, idx) => idx !== i)
            .map((x) => x.plateId)
            .filter((v): v is string => !!v),
        );
    const adhocTemplate = item.adhocTemplateId ? allTemplates?.find((t) => t.id === item.adhocTemplateId) : undefined;
    const time = item.lineKind === 'processing' && item.billingUnit === 'time';
    // En × boy yalnız ölçüsü ebattan gelen kalemde yazılır (tabaka satışında adetle satılsa da kesilen ebat için).
    const sized = item.adhoc ? (item.billingUnit ?? 'area') === 'area' : item.lineKind === 'sale' ? plate?.measurementType === 'area' || (isAreaSale && !!item.material) : item.billingUnit === 'area' || time;
    const sourceSelect = (
      <div className="space-y-1">
              <select
                className="input"
                value={item.ownerMode ?? 'auto'}
                onChange={(e) =>
                  patch(i, {
                    ownerMode: e.target.value as FormItem['ownerMode'],
                    ownerFilterId: undefined,
                    ownerCustomerId: undefined,
                    plateId: '',
                  })
                }
              >
                <option value="auto">
                  {item.lineKind === 'processing'
                    ? 'Alıcının malzemeleri (varsayılan)'
                    : 'Tümü (alıcının kendi malzemeleri hariç)'}
                </option>
                <option value="business">İşletme stoğu</option>
                <option value="customer">Müşteri malzemesi (aratın)</option>
              </select>
              {item.ownerMode === 'customer' && (
                <CustomerPicker
                  placeholder="Sahibini aratarak malzemeyi bulun…"
                  onChange={(id) => onOwnerPick(i, id)}
                />
              )}
      </div>
    );
    const extras: LineExtra[] = [
      { id: 'not', label: item.description ? `Not: ${item.description}` : 'Not ekle', active: !!item.description, pinned: true, content: noteField },
      {
        id: 'tarih',
        label: item.itemDate ? `Tarih: ${formatDate(item.itemDate)}` : 'Tarih',
        active: !!item.itemDate,
        content: (
            <Field label="Tamamlanma / işlenme tarihi">
              <input
                className="input"
                type="date"
                max={todayStr()}
                value={item.itemDate ?? ''}
                onChange={(e) => patch(i, { itemDate: e.target.value || undefined })}
              />
              <span className="mt-0.5 block text-[11px] text-slate-400">
                {item.itemDate ? (
                  <button
                    type="button"
                    className="underline"
                    onClick={() => patch(i, { itemDate: undefined })}
                  >
                    temizle (teklif tarihi geçerli olsun)
                  </button>
                ) : (
                  `boşsa teklif tarihi (${formatDate(quoteDate)})`
                )}
              </span>
            </Field>
        ),
      },
    ];
    if (item.lineKind === 'sale' && !item.adhoc && plate)
      extras.push({
        id: 'tur',
        label: `Fiyat: ${saleUnit === 'area' ? 'm² ile' : saleUnit === 'length' ? 'metre ile' : 'adet ile'}`,
        content: (
            <Field label="Fiyatlandırma türü" className="sm:max-w-xs">
              <select
                className="input"
                value={saleUnit ?? 'piece'}
                onChange={(e) => {
                  const unit = e.target.value as MeasurementType;
                  // Tabaka m² ile satılırken tutar ebattan gelir: adet 1.
                  patch(i, { billingUnit: unit, ...(unit === 'area' && plate.measurementType === 'area' ? { quantity: 1 } : {}) });
                }}
              >
                <option value="area">m² ile</option>
                <option value="length">metre ile</option>
                <option value="piece">adet ile</option>
              </select>
            </Field>
        ),
      });
    if (sheet && !item.adhoc)
      extras.push({
        id: 'fire',
        label: (item.consumeWhole ?? true) ? 'Fire: tamamı düşer' : 'Fire: yalnız kesilen düşer',
        active: item.consumeWhole === false,
        content: (
          <div className="space-y-2">
            {(item.billingUnit ?? 'area') === 'area' && (
            <SheetDiagram
              sheetWidthMm={sheet.w}
              sheetHeightMm={sheet.h}
              cutWidthMm={item.widthMm ?? sheet.w}
              cutHeightMm={item.heightMm ?? sheet.h}
              quantity={Number(item.quantity) || 1}
            />
            )}
            <ConsumeChoice
              sheetWidthMm={sheet.w}
              sheetHeightMm={sheet.h}
              cutWidthMm={item.widthMm}
              cutHeightMm={item.heightMm}
              quantity={Number(item.quantity) || 1}
              whole={item.consumeWhole ?? true}
              onChange={(whole) => patch(i, { consumeWhole: whole })}
            />
          </div>
        ),
      });
    if (!totalOnly && item.lineKind === 'sale' && item.plateId)
      extras.push({
        id: 'kar',
        label: 'Alış ve kâr',
        startOpen: !Number(item.unitPrice),
        content: (
            <div className="space-y-1 rounded-lg bg-slate-50 px-2 py-1.5 dark:bg-slate-800/60">
              <SalePricingNote
                plateId={item.plateId}
                unitPrice={money.toBase(Number(item.unitPrice) || 0)}
                onPriceSuggested={(p) => money.rate && patch(i, { unitPrice: money.fromBase(p) })}
              />
              {/* Satın alınan (işletmenin) malzemede alışa göre kâr. */}
              {!item.ownerCustomerId && isOwnStock(item) && (
                <ProfitNote
                  plateId={item.plateId}
                  unitPrice={money.toBase(Number(item.unitPrice) || 0)}
                  measure={preview.measure}
                />
              )}
              <AveragePriceNote plateId={item.plateId} />
            </div>
        ),
      });
    if (!totalOnly && item.adhoc && adhocTemplate)
      extras.push({
        id: 'oneri',
        label: 'Fiyat önerisi',
        startOpen: !Number(item.unitPrice),
        content: (
<AdhocPricePanel
                        templateId={adhocTemplate.id}
                        categoryId={adhocTemplate.categoryId}
                        billingUnit={item.billingUnit ?? 'area'}
                        onApply={(price) => patch(i, { unitPrice: price })}
                      />
        ),
      });
    if (item.lineKind === 'processing' && !totalOnly && (item.pricing || usableStrategies?.length))
      extras.push({
        id: 'strateji',
        label: item.pricing ? `Strateji: ${item.pricing.name}` : 'Fiyat stratejisi',
        active: !!item.pricing,
        startOpen: !!item.pricing,
        content: (
            <LineStrategyPanel item={item} preview={preview} customerId={buyerCustomerId} onChange={(p) => patch(i, p)} />
        ),
      });
    if (minText)
      extras.push({
        id: 'asgari',
        label: minimumSkipped(item.minimumMode, minimumOff) ? 'Asgari uygulanmaz' : `Asgari: ${minText}`,
        active: !!item.minimumMode,
        content: (
            <MinimumChoice
              value={item.minimumMode}
              quoteOff={minimumOff}
              minimumText={minText}
              onChange={(v) => patch(i, { minimumMode: v })}
            />
        ),
      });
    if (!item.adhoc && !item.material && item.plateId)
      extras.push({ id: 'kaynak', label: 'Malzeme kaynağı', content: <Field label="Malzeme kaynağı (değişince malzeme yeniden seçilir)">{sourceSelect}</Field> });

    return (
      <div key={lineGen} className="space-y-2">
          {copiedNote(item, i, item.lineKind === 'sale' ? saleUnit : item.billingUnit)}
          {item.lineKind === 'sale' && !item.plateId && !item.material && materialPanel !== i && (
            <SaleSourcePicker
              value={item.untracked ? 'owner' : item.adhoc ? 'free' : 'stock'}
              onChange={(source) => pickSource(i, source)}
            />
          )}
          {/* Yeni malzeme: stokta yok / müşterinin getirdiği; teklif kaydedilince
              geliş tarihiyle stoğa girer ve bu kalemde kullanılır. */}
          {!item.adhoc && materialPanel === i && (
            <QuickMaterialPanel
              buyerId={buyerCustomerId}
              buyerName={buyerName}
              defaultDate={item.itemDate ?? quoteDate}
              initial={item.material}
              onSave={(d) => attachMaterial(i, d)}
              onCancel={() => setMaterialPanel(null)}
            />
          )}
          {!item.adhoc && materialPanel !== i && item.material && (
            <SelectedCard
              title={`🆕 ${item.material.label}`}
              subtitle={draftSummary(item.material)}
              titleHint="Yeni malzemeyi düzenlemek için karta tıklayın"
              actionLabel="Düzenle"
              onChange={() => setMaterialPanel(i)}
            />
          )}
          {!item.adhoc && materialPanel !== i && !item.material && !item.plateId && (
            <Field label={item.lineKind === 'sale' ? 'Malzeme kaynağı (işletme stoğu / konsinye sahibi)' : 'Malzeme kaynağı (filtre)'}>{sourceSelect}</Field>
          )}
          {item.untracked && (
            <UntrackedOwnerField ownerId={item.ownerCustomerId} buyerId={buyerCustomerId} onPick={(id) => patch(i, { ownerCustomerId: id || undefined })} />
          )}
          {/* Stoksuz kalemde "işe özel malzeme": ürün türünden (marka/renk/kalınlık)
              seçilir, ebat kalemde yazılır; stoğa girmez, yalnız tarif eder. */}
          {item.adhoc && (
            <div className="space-y-2">
              {adhocPick === i ? (
                <TemplateFinder
                  templates={allTemplates ?? []}
                  selectedId={item.adhocTemplateId}
                  onPick={(id) => pickAdhocTemplate(i, id)}
                  onCreated={(res) => pickAdhocTemplate(i, res.template.id, res.template)}
                  createLabel="Ürün türünü kaydet ve kullan"
                  createHint="Aradığınız ürün türü kayıtlı değil. Alanlar aramanızdan dolduruldu; kaydedince bu kalemde kullanılır."
                />
              ) : item.adhocTemplateId && allTemplates?.some((x) => x.id === item.adhocTemplateId) ? (
                (() => {
                  const t = allTemplates!.find((x) => x.id === item.adhocTemplateId)!;
                  return (
                    <div className="space-y-2">
                      <SelectedCard
                        title={stripNamePlaceholders(t.name) || t.name}
                        subtitle={`${t.category?.name ?? ''} · stoksuz: stoktan düşülmez`}
                        titleHint="Başka ürün türü seçmek için karta tıklayın"
                        onChange={() => setAdhocPick(i)}
                      />
                    </div>
                  );
                })()
              ) : (
                <button type="button" className="btn-secondary btn-sm" onClick={() => setAdhocPick(i)}>
                  📋 Ürün türünden seç (marka / renk / kalınlık)
                </button>
              )}
            </div>
          )}

          <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:items-start">
            {item.adhoc && (
              <Field label="Malzeme adı (serbest)" required className="col-span-3 sm:flex-[3_1_14rem]">
                <input
                  className="input"
                  placeholder="Örn. 3mm Pleksi levha"
                  value={item.itemName ?? ''}
                  onChange={(e) => patch(i, { itemName: e.target.value, nameAuto: false })}
                />
              </Field>
            )}
            {!item.adhoc && materialPanel !== i && !item.material && (
              <div className={`col-span-3 min-w-0 ${item.plateId ? 'sm:flex-[3_1_18rem]' : 'sm:basis-full'}`}>
          <Field
            label={
              item.freeWork ? 'Malzeme / plaka (isteğe bağlı)' : item.ownerCustomerId ? 'Sahibin malzemesi / plaka' : 'Malzeme / plaka'
            }
            required={!item.freeWork}
          >
            {item.lineKind === 'sale' ? (
              <SalePlatePicker
                businessOnly={item.ownerMode === 'business'}
                ownerCustomerId={
                  item.ownerMode === 'business' ? undefined : item.ownerFilterId
                }
                excludeOwnerCustomerId={buyerCustomerId || undefined}
                value={item.plateId ?? ''}
                selectedPlate={getPlate(item.plateId)}
                highlightIds={otherPlateIds}
                onPick={(plateId, p) =>
                  onPlatePick(i, item.lineKind, plateId, p)
                }
              />
            ) : (
            <PlatePicker
              // Kaynak: 'business' → yalnızca işletme stoğu; 'customer' → seçilen
              // sahibin malzemeleri; 'auto' → TÜMÜ (işletme şeritleri dahil) —
              // işlemede alıcının malzemeleri EN ÜSTTE gruplanır (#5).
              businessOnly={item.ownerMode === 'business'}
              ownerCustomerId={
                item.ownerMode === 'business' ? undefined : item.ownerFilterId
              }
              // İşleme kaleminde alıcının malzemeleri listenin EN ÜSTÜNDE.
              preferOwnerName={
                (item.ownerMode ?? 'auto') === 'auto'
                  ? buyerName || undefined
                  : undefined
              }
              value={item.plateId ?? ''}
              selectedPlate={getPlate(item.plateId)}
              highlightIds={otherPlateIds}
              onPick={(plateId, p) => onPlatePick(i, item.lineKind, plateId, p)}
            />
            )}
          </Field>
              </div>
            )}
            {item.adhoc && (
              <Field label="Fiyatlama birimi" className="col-span-3 sm:flex-[1_1_6rem]">
                <select
                  className="input"
                  value={item.billingUnit ?? 'area'}
                  onChange={(e) =>
                    patch(i, {
                      billingUnit: e.target.value as QuoteItemInput['billingUnit'],
                      quantity: 1,
                    })
                  }
                >
                  <option value="area">m²</option>
                  <option value="length">metre</option>
                  <option value="piece">adet</option>
                </select>
              </Field>
            )}
            {item.lineKind === 'processing' && (
              <Field label="Ücret birimi" className="col-span-3 sm:flex-[1_1_6rem]">
                <select
                  className="input"
                  value={item.billingUnit}
                  onChange={(e) => {
                    const unit = e.target.value as QuoteItemInput['billingUnit'];
                    // Birim seçilince Ayarlar › Fiyatlandırma'daki ücret hazır gelir:
                    // süre → saatlik, m² → m² ücreti, metre → metre ücreti, adet → adet ücreti
                    // (tanımlıysa).
                    const rate =
                      unit === 'time'
                        ? cutPricing?.hourlyRate
                        : unit === 'area'
                          ? cutPricing?.areaRate
                          : unit === 'length'
                            ? cutPricing?.meterRate
                            : unit === 'piece'
                              ? cutPricing?.pieceRate
                              : undefined;
                    patch(i, {
                      billingUnit: unit,
                      ...(rate ? { unitPrice: rate } : {}),
                    });
                  }}
                >
                  <option value="area">m²</option>
                  <option value="time">süre</option>
                  <option value="length">metre</option>
                  <option value="piece">adet</option>
                </select>
              </Field>
            )}
            {time && (
              <Field label="Süre (dk)" className="sm:flex-[1_1_5rem]">
                <NumberInput className="input" inputMode="decimal" min={0} placeholder="dk" value={item.durationMinutes ?? ''} onChange={(e) => patch(i, { durationMinutes: num(e.target.value) })} />
              </Field>
            )}
            {item.lineKind === 'processing' && item.billingUnit === 'length' && (
              <Field label="Uzunluk (metre)" className="sm:flex-[1_1_6rem]">
                <NumberInput className="input" inputMode="decimal" placeholder="metre" value={item.lengthMeters ?? ''} onChange={(e) => patch(i, { lengthMeters: Number(e.target.value) })} />
              </Field>
            )}
            {sized && (
              <>
                <Field label={time ? 'Kullanılan en' : 'En (mm)'} className="sm:flex-[1_1_5rem]">
                  <NumberInput className="input" inputMode="numeric" placeholder="en (mm)" value={item.widthMm ?? ''} onChange={(e) => patch(i, { widthMm: num(e.target.value) })} />
                </Field>
                <Field label={time ? 'Kullanılan boy' : 'Boy (mm)'} className="sm:flex-[1_1_5rem]">
                  <NumberInput className="input" inputMode="numeric" placeholder="boy (mm)" value={item.heightMm ?? ''} onChange={(e) => patch(i, { heightMm: num(e.target.value) })} />
                </Field>
              </>
            )}
            {/* Stoktaki tabakanın m² satışında adet yoktur (tutar ebattan); metreyle satışta metre adet alanında taşınır. */}
            {isLengthSale ? (
              <Field label="Uzunluk (metre)" className="sm:flex-[1_1_6rem]">
                <NumberInput className="input" inputMode="decimal" min={0} step="0.01" placeholder="Uzunluk (m)" value={item.quantity} onChange={(e) => patch(i, { quantity: Number(e.target.value) })} />
              </Field>
            ) : (
              (!isAreaSale || item.adhoc) && (
                <Field label="Adet" className="sm:flex-[1_1_4rem]">
                  <NumberInput className="input" inputMode="decimal" placeholder="Adet" value={item.quantity} onChange={(e) => patch(i, { quantity: Number(e.target.value) })} />
                </Field>
              )
            )}
            {!totalOnly && <Field
              className={`${isAreaSale && !item.adhoc ? '' : 'col-span-3'} sm:flex-[1_1_8rem]`}
              label={
                item.lineKind === 'sale'
                  ? saleUnit === 'area'
                    ? `Birim fiyat (${sym}/m²)`
                    : saleUnit === 'length'
                      ? `Birim fiyat (${sym}/metre)`
                      : `Birim fiyat (${sym})`
                  : `Birim ücret (${sym})`
              }
            >
              <NumberInput
                money
                className={`input ${
                  !Number(item.unitPrice)
                    ? 'border-amber-400 bg-amber-50 dark:border-amber-500 dark:bg-amber-900/20'
                    : ''
                }`}
                inputMode="decimal"
                value={item.unitPrice}
                onChange={(e) => patch(i, { unitPrice: Number(e.target.value) })}
              />
              {!Number(item.unitPrice) && (
                <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-400">
                  ⚠ Birim fiyat 0 — bu kalem ücretsiz sayılır.
                </p>
              )}
            </Field>}
          </div>
          {item.lineKind === 'sale' && plate?.measurementType === 'area' && !(Number(item.widthMm) === Number(plate.widthMm) && Number(item.heightMm) === Number(plate.heightMm)) && (
            <button type="button" className="btn-ghost btn-sm" onClick={() => patch(i, { widthMm: plate.widthMm, heightMm: plate.heightMm })}>
              Tamamını sat ({formatNumber(plate.widthMm)} × {formatNumber(plate.heightMm)} mm)
            </button>
          )}
          {!item.adhoc && materialPanel !== i && !item.material && !item.plateId && (
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => setMaterialPanel(i)}
            title="Aradığınız malzeme stokta yoksa buradan tanımlayın; ürün türü de yoksa kaydedilir"
          >
            ➕ Stokta yok mu? Yeni malzeme ekle
          </button>
          )}
          {item.adhoc && item.adhocTemplateId && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-2 py-1.5 text-xs dark:bg-slate-800/50">
              <span className="min-w-0 flex-1 basis-48 text-slate-500">
                Satırda görünen ad: <b className="text-slate-700 dark:text-slate-200">{adhocDisplayName(item, allTemplates?.find((t) => t.id === item.adhocTemplateId))}</b>
                {item.nameAuto ? (
                  <span className="ml-1 text-emerald-700 dark:text-emerald-400">· türden otomatik</span>
                ) : (
                  <button type="button" className="ml-1 underline" onClick={() => patch(i, { nameAuto: true })}>
                    türden üret
                  </button>
                )}
              </span>
              {/* Müşterinin malı stoğa işletme malı olarak girmesin. */}
              {!item.untracked && <button
                type="button"
                className="btn-secondary btn-sm"
                disabled={
                  item.linkedProcessing ||
                  ((item.billingUnit ?? 'area') === 'area' && !(item.widthMm && item.heightMm))
                }
                title={
                  (item.billingUnit ?? 'area') === 'area' && !(item.widthMm && item.heightMm)
                    ? 'Önce ebadı (en × boy) yazın'
                    : 'Aynı malzemeyle bir işleme kalemi ekler; malzeme teklif onaylanınca stoğa girer ve işlenir'
                }
                onClick={() => addProcessingFromAdhoc(i)}
              >
                {item.linkedProcessing ? '✓ İşleme kalemi eklendi' : '⚙ İşleme olarak da belirt'}
              </button>}
            </div>
          )}

          {/* Bu plaka halihazırda üretim kuyruğunda mı? Engellenmez, ama sarı ve
              belirgin bir uyarı gösterilir (başlat'a basılmamış olsa bile). */}
          {item.plateId && queuedPlateIds.has(item.plateId) && (
            <div
              role="alert"
              className="rounded-lg border-2 border-amber-400 bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-900"
            >
              ⚠️ Bu ürün halihazırda üretim kuyruğunda (başlatılmamış olsa bile).
              Yine de teklife ekleyebilirsiniz — mükerrer işleme olmadığından emin
              olun.
            </div>
          )}

          {item.lineKind === 'sale' &&
            askFor &&
            askFor.index === i &&
            askFor.plateId === item.plateId && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-blue-50 p-2 text-sm dark:bg-blue-950/40">
                <span className="min-w-0 flex-1 basis-56 text-blue-900 dark:text-blue-200">
                  Bu malzemeyi işleme (kesim/üretim) kalemi olarak da ekleyelim mi?
                </span>
                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    className="btn-primary btn-sm"
                    onClick={() => {
                      addProcessingForPlate(item.plateId!, item);
                      setAskFor(null);
                    }}
                  >
                    Evet, ekle
                  </button>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => setAskFor(null)}
                  >
                    Hayır
                  </button>
                </div>
              </div>
            )}

          {item.lineKind === 'processing' && item.billingUnit === 'time' && (
            <p className="text-xs text-slate-500">
              {!totalOnly && 'Birim fiyat saatliktir.'}
              {!totalOnly && minMinutes > 0 && ` İş en az ${minMinutes} dk üzerinden ücretlendirilir.`} En/boy,
              tabakanın kullanılan parçası: stoktan o kadarı düşülür
              {corel && ' ve takım yolu klasörüne parça dosyası (u1350x1000) yazılır'}. Tamamı
              kullanıldıysa tabakanın ölçüsü kalsın.
            </p>
          )}

          {/* Konsinye komisyonu (yalnızca sahip seçiliyse) — sahibe yansımaz,
              işletme geliri olarak kalır. */}
          {item.untracked && !totalOnly && (
            <OwnerShareBox
              item={item}
              lineTotal={preview.lineTotal}
              buyerName={buyerName}
              ownerTotal={items.reduce((t, x) => (x.ownerCustomerId && x.ownerCustomerId === item.ownerCustomerId && x.lineKind === 'sale' ? t + ownerShare(x, linePreview(x).lineTotal) : t), 0)}
              plusVat={!!finance?.vatEnabled && vat.mode === 'excluded'}
              onChange={(p) => patch(i, p)}
            />
          )}
          {item.lineKind === 'sale' && !item.untracked && item.ownerCustomerId && (
            <Field label="İşletme komisyonu % (sahibe görünmez, gelir)" className="sm:max-w-xs">
              <NumberInput
                className="input"
                inputMode="decimal"
                min={0}
                max={100}
                value={item.commissionPercent ?? 0}
                onChange={(e) =>
                  patch(i, { commissionPercent: Number(e.target.value) })
                }
              />
            </Field>
          )}

          {/* #D Komisyon geliri önizlemesi (konsinye satış) */}
          {!totalOnly && item.lineKind === 'sale' && !item.untracked && item.ownerCustomerId && (
            <div className="flex items-center justify-between text-xs text-emerald-700 dark:text-emerald-400">
              <span>
                Komisyon geliriniz (%{Number(item.commissionPercent) || 0})
              </span>
              <span className="font-semibold">
                {money.format(
                  (preview.lineTotal * (Number(item.commissionPercent) || 0)) / 100,
                )}
              </span>
            </div>
          )}
          {/* Artık eşleştirme: parça daha küçük bir stok artığına sığıyorsa öner. */}
          {sheet && (item.lineKind === 'sale' || item.lineKind === 'processing') && !item.adhoc && item.plateId && (
            <OffcutHint
              plateId={item.plateId}
              widthMm={item.widthMm}
              heightMm={item.heightMm}
              customerId={item.lineKind === 'processing' ? buyerCustomerId || undefined : undefined}
              onPick={(plate) => {
                const keep = { widthMm: item.widthMm, heightMm: item.heightMm };
                onPlatePick(i, item.lineKind, plate.id, plate);
                patch(i, keep);
              }}
            />
          )}

          {lineMachine(item, i)}
          <LineExtras
            no={no}
            extras={extras}
            locked={item.priceLocked}
            onLock={totalOnly ? undefined : () => patch(i, { priceLocked: !item.priceLocked })}
            onCopy={() => duplicate(i)}
            onRemove={() => remove(i)}
          />
      </div>
    );
  };


  // #D Tahmini kâr (yalnızca MALZEME SATIŞLARINDAN): konsinye ise komisyon geliri,
  // işletmenin kendi malıysa satış tutarının tamamı (maliyet ayrı/giderde tutulur).
  const estimatedSalesProfit = items.reduce((sum, it) => {
    if (it.lineKind !== 'sale') return sum;
    const line = linePreview(it).lineTotal;
    return sum + line - ownerShare(it, line);
  }, 0);
  const hasSale = !totalOnly && items.some((it) => it.lineKind === 'sale');

  // Gönder düğmesi neden pasif? Kullanıcıya eksik olanı söyle.
  const strategyLineNo = items.findIndex((it) => strategyBlock(it, buyerCustomerId, currency) !== 'none');
  const strategyHint =
    strategyLineNo < 0
      ? null
      : strategyBlock(items[strategyLineNo], buyerCustomerId, currency) === 'stale'
        ? `${lineNo(strategyLineNo)}. kalemde hesaptan sonra bir şey değişti: fiyat stratejisini yeniden hesaplayın ya da kaldırın.`
        : `${lineNo(strategyLineNo)}. kalemde fiyat stratejisi seçili ama hesaplanmadı: fiyatı hesaplayın ya da stratejiyi kaldırın.`;
  const submitHint = !buyerCustomerId
    ? 'Önce alıcı müşteriyi seçin.'
    : items.length === 0
      ? 'En az bir satış veya işleme kalemi ekleyin.'
      : items.some((it) => it.untracked && !it.ownerCustomerId)
        ? 'Müşterinin malı olan kalemde malın sahibini seçin.'
      : ownerIsBuyer
        ? 'Malın sahibi teklifin alıcısı olamaz; başka müşteri seçin.'
      : !items.every(lineReady)
        ? 'Her kalemde malzeme seçin ya da yeni malzeme ekleyin (serbest kalemde malzeme adını yazın).'
        : ownerConflict
          ? 'Farklı sahiplerin malzemeleri aynı teklifte olamaz.'
          : !totalOnly
            ? strategyHint
            : distinctOwners.length
              ? 'Müşteriye ait (konsinye) malzemenin satışı toplam fiyatlı teklifte olamaz: “Kalem kalem” seçin.'
              : totalPrice > 0
                ? null
                : 'Üstteki “Toplam” alanına teklifin fiyatını yazın.';

  const submit = async () => {
    // Birim fiyatı 0 olan kalem(ler) varsa (ücretsiz) kullanıcıdan onay al.
    const zeroCount = items.filter((it) => !Number(it.unitPrice)).length;
    if (
      !totalOnly &&
      zeroCount > 0 &&
      !(await confirmDialog({
        title: 'Ücretsiz kalem var',
        message: `${zeroCount} kalemin birim fiyatı 0 (ücretsiz). Devam etmek istediğinize emin misiniz?`,
        confirmText: 'Yine de kaydet',
        cancelText: 'Fiyatları düzelt',
        danger: false,
      }))
    ) {
      return;
    }
    // #1 Sahibi olan SATIŞ kalemleri konsinye kabul edilir: satış tutarı
    // (komisyon hariç) sahibe yansır, borcundan düşülür. Komisyon işletme
    // geliridir, sahibe görünmez. Tek teklif = tek sahip.
    const ownerCustomerId = distinctOwners[0];
    const mapped: QuoteItemInput[] = items.map((it) => {
      // ownerMode/ownerFilterId/adhoc yalnızca arayüz durumu — gönderilmez.
      const {
        ownerCustomerId: oid,
        ownerMode: _mode,
        ownerFilterId: _filter,
        adhoc,
        untracked,
        adhocTemplateId: _tpl,
        linkedProcessing: _linked,
        priceLocked: _locked,
        copied: _copied,
        open: _open,
        heldKey: _held,
        pricing,
        freeWork: _free,
        material,
        ...rest
      } = it;
      const base: QuoteItemInput = {
        ...rest,
        strategy: it.lineKind === 'processing' && !totalOnly ? strategyInput(pricing) : undefined,
        plateId: it.plateId || undefined,
        machineId: machinePerLine ? it.machineId || undefined : undefined,
        // Yeni malzeme: tarifi teklifte durur, teklif ONAYLANINCA stoğa eklenir (geliş tarihiyle);
        // o zamana kadar kalemde ürün türünün adı görünür.
        newMaterial: material ? draftToInput(material) : undefined,
        itemName: material && !it.plateId ? material.label : rest.itemName,
        // Stoksuz kalemin ürün türü (fiyat önerisi ve düzenleme için saklanır).
        templateId: adhoc ? _tpl : undefined,
      };
      // #5 Serbest (stoksuz) kalem: plaka yok; ad + billingUnit gönderilir,
      // stok kaynağı/sahip uygulanmaz. Ürün türü seçildiyse ad ürün türünü ve
      // özel ebadı (örn. 100×200) taşır.
      if (adhoc) {
        return {
          ...base,
          nameAuto: !!_tpl && !!it.nameAuto,
          itemName: adhocDisplayName(it, allTemplates?.find((t) => t.id === _tpl)),
          ...(untracked && oid
            ? {
                stockSource: 'third_party_untracked' as const,
                ownerSettlement: it.ownerSettlement ?? 'commission_percent',
                commissionPercent: it.ownerSettlement === 'manual_amount' ? undefined : clampPercent(it.commissionPercent),
                ownerAmount: it.ownerSettlement === 'manual_amount' ? Math.max(0, Number(it.ownerAmount) || 0) : undefined,
              }
            : { stockSource: undefined, ownerSettlement: undefined, commissionPercent: undefined, ownerAmount: undefined }),
        };
      }
      if (it.lineKind === 'sale' && oid) {
        return {
          ...base,
          stockSource: 'consignment_tracked',
          ownerSettlement: 'commission_percent',
          commissionPercent: clampPercent(it.commissionPercent),
          ownerAmount: undefined,
        };
      }
      return base;
    });
    createMut.mutate({
      buyerCustomerId,
      ownerCustomerId: ownerCustomerId || undefined,
      machineId: machineId || undefined,
      currency,
      // Düzenlemede silinen not boş metin gider; gönderilmezse eski not kalırdı.
      note: quoteNote.trim() || (editQuote ? '' : undefined),
      // Teklif tarihi yalnız geçmişe girildiyse gönderilir (bugünse kayıt anı
      // geçerli); geriye dönük kayıtta klasör ve ilerletme seçimi de gider.
      quoteDate: quoteDate || undefined,
      promisedDate: promisedDate || null,
      skipFolders,
      finalize: !editQuote || backdated ? (finalizeMode === 'none' ? undefined : finalizeMode) : undefined,
      totalPrice: totalOnly ? totalPrice : undefined,
      discountOff: discountOff || undefined,
      minimumOff: minimumOff || undefined,
      ...(replaces
        ? { replacesId: replaces.id, replyNote: replyNote.trim() || undefined }
        : request && acceptRevision
          ? { acceptRevision: true }
          : {}),
      ...(finance?.vatEnabled
        ? { vatMode: vat.mode }
        : {}),
      paymentTermDays: vat.termDays !== '' ? Math.max(0, Math.round(Number(vat.termDays) || 0)) : undefined,
      items:
        finance?.vatEnabled && vat.mode !== 'none'
          ? mapped.map((it) => ({ ...it, vatRate: vat.rate, withholdingTenths: vat.tenths || undefined }))
          : mapped,
    });
  };

  // Sayı alanı yardımcısı: boş → undefined, değilse sayı.
  const num = (v: string) => (v ? Number(v) : undefined);

  useLeaveGuard(rootRef);
  return (
    <QuoteMoneyProvider value={money}>
    <div ref={rootRef} className="card scroll-mb-20 space-y-4 md:scroll-mb-4">
      {!editQuote && <UsageLimitNotice kind="quote" />}
      {/* Form başlığı: ne yapıldığı + canlı özet (kalem sayısı, tahmini toplam) */}
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-slate-900">
            {editQuote ? `${editQuote.quoteNo} düzenleniyor` : replaces ? `${replaces.quoteNo} yerine yeni teklif` : copyFrom ? `Yeni teklif (${copyFrom.from} kopyası)` : 'Yeni teklif'}
          </h2>
          <p className="text-sm text-slate-500">
            {items.length} kalem · {totalOnly ? 'toplam' : 'tahmini toplam'}{' '}
            <span className="font-semibold text-slate-800">{money.format(grandTotal)}</span>
          </p>
        </div>
        <button
          type="button"
          className="btn-ghost btn-sm shrink-0"
          onClick={onCancel}
          aria-label="Formu kapat"
          title="Kaydetmeden kapat"
        >
          ✕
        </button>
      </div>

      {request && (
        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          <p className="text-xs font-semibold">✏️ Müşterinin isteği</p>
          <p className="whitespace-pre-line break-words">“{request.customerDecisionNote || 'Not yazılmamış'}”</p>
          {replaces ? (
            <label className="block">
              <span className="label">Müşteriye açıklama (isteğe bağlı)</span>
              <input className="input" maxLength={500} value={replyNote} onChange={(e) => setReplyNote(e.target.value)} placeholder="Örn. 5 mm yerine 3 mm ile fiyatladık" />
            </label>
          ) : (
            <label className="flex min-h-[36px] items-center gap-2">
              <input type="checkbox" checked={acceptRevision} onChange={(e) => setAcceptRevision(e.target.checked)} />
              Kaydedince müşteri “isteğiniz kabul edildi” yazısını görsün
            </label>
          )}
        </div>
      )}

      {replaces ? (
        <p className="text-sm">
          <span className="label">Alıcı müşteri</span>
          <b>{replaces.buyerCustomer?.name ?? '—'}</b>
        </p>
      ) : (
      <Field label="Alıcı müşteri (ara)" required>
        <CustomerPicker
          onChange={(id, name) => {
            setBuyer(id);
            setBuyerName(name ?? '');
          }}
          initialName={seedBuyer?.name}
        />
      </Field>
      )}

      <QuotePriceMode totalOnly={totalOnly} onMode={changeMode} value={totalText} onValue={setTotalText} vatMode={finance?.vatEnabled ? vat.mode : 'none'}>
        <QuoteCurrencyField hasPrices={items.some((it) => Number(it.unitPrice) > 0) || totalPrice > 0} onChange={changeCurrency} />
      </QuotePriceMode>

      <QuoteMachineField value={machineId} onChange={setMachineId} perLine={machinePerLine} onPerLine={setMachinePerLine} />

      <QuotePromisedField value={promisedDate} onChange={setPromisedDate} items={items} machineId={machineId} perLine={machinePerLine} />

      {/* Teklif tarihi + geriye dönük kayıt: eski bir işi sisteme sonradan girerken
          gerçek tarih yazılır; kaydederken tek adımda tamamlanmış eklenebilir ve
          bugün için klasör oluşturulmaz. */}
      <div className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Teklif tarihi" className="w-44 shrink-0">
            <input
              className="input"
              type="date"
              max={todayStr()}
              value={quoteDate}
              onChange={(e) => changeQuoteDate(e.target.value)}
            />
          </Field>
          <div className="flex flex-wrap gap-1 pb-0.5 text-xs">
            {[
              ['Bugün', 0],
              ['Dün', 1],
              ['1 hafta önce', 7],
              ['1 ay önce', 30],
            ].map(([label, ago]) => {
              const d = new Date();
              d.setDate(d.getDate() - Number(ago));
              const v = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
              return (
                <button
                  key={String(label)}
                  type="button"
                  className={`min-h-[36px] rounded-lg px-2.5 font-medium ${
                    quoteDate === v
                      ? 'bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                  onClick={() => changeQuoteDate(v)}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {(backdated || !editQuote) && (
          <div
            className={`space-y-2 rounded-lg p-2 text-sm ${
              backdated
                ? 'border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30'
                : 'bg-slate-50 dark:bg-slate-800/50'
            }`}
          >
            {backdated && (
              <p className="font-semibold text-amber-900 dark:text-amber-200">
                🕘 Geriye dönük kayıt: {formatDate(quoteDate)} tarihli iş giriliyor.
              </p>
            )}
            <div className="space-y-1" role="radiogroup" aria-label="Kaydederken">
              <span className="label">Kaydederken</span>
              {(
                [
                  ['none', 'Yalnız teklif olarak kaydet (sonra kabul/dönüştür)'],
                  ['convert', 'Kabul et ve satış / işlemeye dönüştür'],
                  ['complete', 'Kabul et, dönüştür ve işlemeleri TAMAMLANMIŞ ekle (kalem tarihleriyle)'],
                ] as const
              ).map(([v, label]) => (
                <label key={v} className="flex min-h-[32px] cursor-pointer items-center gap-2 text-xs">
                  <input
                    type="radio"
                    name="finalize"
                    checked={finalizeMode === v}
                    onChange={() => {
                      setFinalizeMode(v);
                      setModeTouched(true);
                    }}
                  />
                  <span className={finalizeMode === v ? 'font-semibold' : ''}>{label}</span>
                </label>
              ))}
            </div>
            {corel && (
              <label className="flex min-h-[32px] cursor-pointer items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={skipFolders}
                  onChange={(e) => {
                    setSkipFolders(e.target.checked);
                    setModeTouched(true);
                  }}
                />
                <span>
                  <b>Klasör açılmasın</b> — dükkân bilgisayarı bu iş için bugüne klasör oluşturmaz
                  (istersen sonradan teklif kartından, işin gerçek gününe istenir)
                </span>
              </label>
            )}
          </div>
        )}
      </div>

      {/* Stoktan toplu işleme ekleme: müşterinin (konsinye) VEYA işletme stoğundan,
          MALZEME TÜRÜNE (kategori) göre gruplu, checkbox ile toplu seçim (parça+tam). */}
      {buyerCustomerId && (
        <div className="space-y-2 rounded-xl border border-slate-300 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/40">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              📦 Stoktan işleme ekle — parça + tam ({buyerPlatesData?.meta?.total ?? ownerStockAll.length})
            </p>
            <span className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={addNewMaterialLine}
                title="Stokta olmayan / müşterinin getirdiği malzemeyi geliş tarihiyle ekle"
              >
                ➕ Yeni malzeme ekle
              </button>
              <button
                type="button"
                className="btn-success btn-sm"
                disabled={selectableStock.length === 0}
                onClick={addAllFilteredStock}
                title="Görünen tüm malzemeleri tek tıkla ekle"
              >
                ⚡ Tümünü işleme ekle ({selectableStock.length})
              </button>
            </span>
          </div>

          {/* Kaynak: müşterinin konsinye stoğu / işletme stoğu */}
          <div ref={slideTabs} className="flex flex-wrap gap-1 text-xs" role="group" aria-label="Stok kaynağı">
            {(['owner', 'business'] as const).map((src) => (
              <button
                key={src}
                type="button"
                aria-pressed={stockSource === src}
                onClick={() => {
                  setStockSource(src);
                  setSelStock(new Set());
                }}
                className={`min-h-[36px] rounded-lg px-3 font-medium ${
                  stockSource === src
                    ? 'bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                }`}
              >
                {src === 'owner' ? 'Müşterinin malzemeleri' : 'İşletme stoğu'}
              </button>
            ))}
          </div>

          <SearchInput
            placeholder="Malzeme ara (ad, marka, renk)…"
            value={stockSearch}
            onChange={setStockSearch}
          />
          {(buyerPlatesData?.meta?.total ?? 0) > ownerStockAll.length && (
            <p className="text-xs text-slate-500">
              İlk {ownerStockAll.length} malzeme gösteriliyor; daraltmak için arayın.
            </p>
          )}
          {selectableStock.length > 0 && (
            <label className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={allStockSelected}
                onChange={toggleSelectAllStock}
              />
              Tümünü seç ({selectableStock.length})
            </label>
          )}

          {/* Ürün türü → aynı malzeme → parçalar (iki seviyeli, katlanabilir) */}
          <div className="max-h-80 space-y-2 overflow-y-auto overscroll-contain">
            {stockGroups.map((g) => (
              <div key={g.category}>
                <p
                  className={`mb-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${groupChipClass(g.category)}`}
                >
                  {g.category} ({g.count})
                </p>
                <div className="space-y-1">
                  {g.materials.map((m) => {
                    const open = openMaterials.has(m.key) || m.plates.length === 1;
                    const free = m.plates.filter(
                      (p) => !items.some((x) => x.plateId === p.id),
                    );
                    const allPicked =
                      free.length > 0 && free.every((p) => selStock.has(p.id));
                    return (
                      <div
                        key={m.key}
                        className="rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900/40"
                      >
                        {/* Alt kategori başlığı: aynı malzemenin tüm parçaları */}
                        <div className="flex items-center gap-2 px-2 py-1">
                          <input
                            type="checkbox"
                            title="Bu malzemenin tüm parçalarını seç"
                            aria-label={`${m.label}: tüm parçaları seç`}
                            disabled={free.length === 0}
                            checked={allPicked}
                            onChange={() =>
                              setSelStock((s) => {
                                const n = new Set(s);
                                if (allPicked) free.forEach((p) => n.delete(p.id));
                                else free.forEach((p) => n.add(p.id));
                                return n;
                              })
                            }
                          />
                          <button
                            type="button"
                            className="flex min-h-[32px] min-w-0 flex-1 items-center gap-1 text-left text-sm"
                            onClick={() => toggleMaterial(m.key)}
                            aria-expanded={m.plates.length > 1 ? open : undefined}
                          >
                            <span className="truncate font-medium">{m.label}</span>
                            <span className="shrink-0 text-xs text-slate-400">
                              {m.plates.length} parça
                            </span>
                            {m.plates.length > 1 && (
                              <span className="shrink-0 text-xs text-slate-400">
                                <Chevron side open={open} />
                              </span>
                            )}
                          </button>
                        </div>

                        {open && (
                          <div className="space-y-1 border-t border-slate-100 px-2 py-1 dark:border-slate-700">
                            {m.plates.map((p) => {
                              const already = items.some((x) => x.plateId === p.id);
                              const partial = isPartialSheet(p);
                              const rem = plateRemainingLabel(p);
                              return (
                                <label
                                  key={p.id}
                                  className={`flex min-w-0 items-center gap-2 py-0.5 pl-4 text-sm ${already ? 'opacity-50' : ''}`}
                                >
                                  <input
                                    type="checkbox"
                                    disabled={already}
                                    checked={already || selStock.has(p.id)}
                                    onChange={(e) =>
                                      setSelStock((s) => {
                                        const n = new Set(s);
                                        if (e.target.checked) n.add(p.id);
                                        else n.delete(p.id);
                                        return n;
                                      })
                                    }
                                  />
                                  <span className="min-w-0 flex-1 truncate text-slate-600 dark:text-slate-300">
                                    {p.name}
                                  </span>
                                  {(p.measurementType ?? 'area') === 'area' && (
                                    <span
                                      className={`shrink-0 rounded px-1 py-0.5 text-[10px] font-semibold ${
                                        partial
                                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200'
                                          : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                                      }`}
                                    >
                                      {partial ? '✂ parça' : 'tam'}
                                    </span>
                                  )}
                                  {rem && (
                                    <span
                                      className={
                                        partial
                                          ? 'shrink-0 text-xs font-semibold text-amber-700 dark:text-amber-400'
                                          : 'shrink-0 text-xs text-slate-400'
                                      }
                                    >
                                      {rem}
                                    </span>
                                  )}
                                  {already && (
                                    <span className="shrink-0 text-xs text-slate-400">
                                      (eklendi)
                                    </span>
                                  )}
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
            {!ownerStock.length && (
              <p className="text-xs text-slate-500">
                {stockSource === 'owner'
                  ? 'Bu müşteriye ait (konsinye) stokta malzeme yok. Malzeme, Stok ekleme ekranında “Sahiplik: Müşteriye ait” seçilerek girildiğinde burada görünür. Dilerseniz “İşletme stoğu” sekmesinden seçin.'
                  : 'İşletme stoğunda uygun malzeme bulunamadı.'}
              </p>
            )}
          </div>

          <button
            type="button"
            className="btn-primary btn-sm w-full sm:w-auto"
            disabled={selStock.size === 0}
            onClick={addSelectedStock}
          >
            Seçilenleri işleme kalemi ekle ({selStock.size})
          </button>
        </div>
      )}

      {ownerConflict && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
        >
          Tek teklifte yalnızca tek malzeme sahibi olabilir. Farklı sahiplerin
          malzemelerini ayrı tekliflerde satın.
        </p>
      )}

      {/* Müşteri grubu / sadakat indirimi: birim fiyatlara tek tıkla uygulanır. */}
      {!totalOnly && <CustomerDiscountBanner
        customerId={buyerCustomerId || undefined}
        onApply={(pct, summary) => {
          setItems((it) => it.map((x) => ({ ...x, unitPrice: discounted(x.unitPrice, pct) })));
          setQuoteNote((n) => [n.trim(), `Müşteri indirimi %${pct} uygulandı (${summary}).`].filter(Boolean).join('\n'));
        }}
      />}

      {/* Hazır şablonlar: kalemleri tek tıkla doldur / bu teklifi şablon yap. */}
      <QuoteTemplateBar
        items={currency === LEDGER_CURRENCY ? items : items.map((it) => ({ ...it, unitPrice: roundPrice(money.toBase(Number(it.unitPrice) || 0)) }))}
        note={quoteNote}
        onApply={(tpl) => void applyTemplate(tpl)}
      />

      {/* Kalemler: tür → aynı malzeme → tek satırlık kalem; basınca alanları açılır. ⠿ ile grup içinde sıralanır. */}
      <div ref={linesRef} className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <span className="flex items-center gap-3">
          <h3 className="text-sm font-semibold text-slate-700">
            Kalemler{items.length > 0 && <span className="ml-1.5 font-normal text-slate-500">{items.length}</span>}
          </h3>
          {items.length > 1 && (
            <label className="flex min-h-[36px] cursor-pointer items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={selected.size === items.length}
                ref={(el) => {
                  if (el) el.indeterminate = selected.size > 0 && selected.size < items.length;
                }}
                onChange={() => setSelected(selected.size === items.length ? new Set() : new Set(items.map((_, i) => i)))}
              />
              Tümünü seç
            </label>
          )}
          </span>
          {items.length > 0 && (
            <span className="flex items-center gap-1">
              <button type="button" className="btn-ghost btn-sm" onClick={() => toggleAll(!items.every(isLineOpen))}>
                {items.every(isLineOpen) ? 'Tümünü kapat' : 'Tümünü aç'}
              </button>
              {items.length > 1 && (
                <button
                  type="button"
                  className="btn-ghost btn-sm"
                  aria-pressed={grouped}
                  title="Açıkken kalemler türe ve malzemeye göre toplanır; kapalıyken teklifteki sırasıyla durur ve serbestçe sürüklenir"
                  onClick={toggleGrouped}
                >
                  Gruplama: {grouped ? 'açık' : 'kapalı'}
                </button>
              )}
            </span>
          )}
        </div>
        {items.length === 0 && (
          <p className="rounded-xl border border-dashed border-slate-300 px-3 py-4 text-center text-sm text-slate-500">
            Henüz kalem yok. Aşağıdan satış, işleme ya da hizmet kalemi ekleyin
            {buyerCustomerId ? ' veya yukarıdaki stok listesinden toplu seçin.' : '.'}
          </p>
        )}
        {grouped
          ? sections.map((sec) => (
              <LineSectionBox
                key={sec.kind}
                kind={sec.kind}
                count={sec.indexes.length}
                hint={[...new Set(sec.indexes.map((i) => bareName(items[i])))].join(', ')}
                total={sumOf(sec.indexes)}
                pick={pickOf(sec.indexes, `${KIND_LABEL[sec.kind]} kalemlerinin tümünü seç`)}
                open={!closedKinds.has(sec.kind)}
                onToggle={() => setClosedKinds((c) => withKind(c, sec.kind, !c.has(sec.kind)))}
              >
                {sec.groups.map((g) => {
                  const many = g.indexes.length > 1;
                  // Açık kalemin malzemesi değişmiş olabilir: başlık gruba gerçekten ait bir kalemden gelir.
                  const named = g.indexes.find((i) => materialKeyOf(items[i]) === g.key) ?? g.indexes[0];
                  return (
                    <LineGroupBox key={g.key} title={many ? bareName(items[named]) : undefined} meta={groupMeta(sec.kind, g.indexes)} total={sumOf(g.indexes)} pick={pickOf(g.indexes, `${bareName(items[named])} kalemlerini seç`)}>
                      {lineList(g.indexes, many)}
                    </LineGroupBox>
                  );
                })}
              </LineSectionBox>
            ))
          : items.length > 0 && <LineGroupBox>{lineList(items.map((_, i) => i), false)}</LineGroupBox>}
      </div>

      {/* Hizmet kombinasyonu indirimi: kalemlerin altında ayrı satır (kaldırılabilir). */}
      {bundleHit && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed px-3 py-2 text-sm ${
            discountOff
              ? 'border-slate-300 text-slate-400 dark:border-slate-600'
              : 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200'
          }`}
        >
          <span className={discountOff ? 'line-through' : ''}>{bundleLabel(bundleHit.bundle)}</span>
          <span className="flex items-center gap-2">
            <span className="font-semibold">−{money.format(bundleHit.amount)}</span>
            <button type="button" className="btn-ghost btn-sm" onClick={() => setDiscountOff((v) => !v)}>
              {discountOff ? 'Geri al' : 'Kaldır'}
            </button>
          </span>
        </div>
      )}

      {/* Asgari fiyatlandırma: bu teklifte tümüyle kapat (kalemdeki tercih ezer). */}
      {!totalOnly && (anyMinimum || minimumOff) && items.some((it) => it.lineKind !== 'service') && (
        <label className="flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700">
          <input type="checkbox" checked={minimumOff} onChange={(e) => setMinimumOff(e.target.checked)} />
          <span>
            Bu teklifte asgari fiyatlandırma uygulanmasın
            <span className="block text-xs text-slate-500">
              Asgari süre / m² / metre / adet; tek tek kalemlerde ayrıca “uygula / uygulama” seçilebilir.
            </span>
          </span>
        </label>
      )}

      <VatPanel finance={finance} value={vat} onChange={(v) => setVatEdit(v)} lines={vatLines} discount={discount} />

      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <button type="button" className="btn-secondary" onClick={() => addItem('sale')}>
          <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden />
          + Satış kalemi
        </button>
        <button type="button" className="btn-secondary" onClick={() => addItem('processing')}>
          <span className="h-2 w-2 rounded-full bg-indigo-500" aria-hidden />
          + İşleme kalemi
        </button>
        <button
          type="button"
          className="btn-secondary"
          onClick={addNewMaterialLine}
          title="Stokta olmayan malzemeyi tanımla; teklif onaylanınca stoğa girer"
        >
          <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden />
          + Yeni malzemeli işleme
        </button>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => addItem('service')}
          title="Harf büküm, harf yapıştırma, montaj … (Hizmetler'den); onaylanınca kuyruğa düşer"
        >
          <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden />
          + Hizmet kalemi
        </button>
      </div>

      {/* #2 Teklif (tümü) notu — cari ekstrede satış açıklamasına eklenir. */}
      <Field label="Teklif notu (ekstrede görünür, opsiyonel)">
        <textarea
          className="input min-h-[60px] py-2"
          placeholder="Tüm teklif için not… (örn. teslim koşulu, anlaşma)"
          value={quoteNote}
          onChange={(e) => setQuoteNote(e.target.value)}
        />
      </Field>

      {targetOpen && !totalOnly && items.length > 0 && (
        <div ref={targetRef}>
          <TargetPricePanel
            rows={items.map((it) => {
              const p = linePreview(it);
              return {
                name: itemName(it),
                unitPrice: Number(it.unitPrice) || 0,
                unitLabel: UNIT_LABEL[p.unit],
                measure: p.billedMeasure ?? p.measure ?? 0,
                locked: !!it.priceLocked,
              };
            })}
            currentTotal={netTotal}
            target={targetText}
            onTarget={setTargetText}
            totalOf={(prices) => netTotalOf(items.map((it, i) => ({ ...it, unitPrice: prices[i] })))}
            onToggleLock={(i) => patch(i, { priceLocked: !items[i].priceLocked })}
            onApply={(prices, value, total) => {
              setItems((its) => its.map((it, i) => (it.priceLocked ? it : { ...it, unitPrice: prices[i] ?? it.unitPrice })));
              setAppliedTarget({ value, total });
              setTargetOpen(false);
            }}
            onClose={() => setTargetOpen(false)}
          />
        </div>
      )}

      {/* Genel toplam + kaydet: kaydırırken ekranın altında sabit kalır (telefonda alt menünün üstünde). */}
      <div className="sticky bottom-[calc(env(safe-area-inset-bottom)-3rem)] z-20 -mx-3 space-y-2 border-t border-blue-200 bg-blue-50/95 px-3 py-2.5 shadow-[0_-6px_16px_-10px_rgba(15,23,42,0.35)] backdrop-blur dark:border-blue-900 dark:bg-slate-900/95 md:-bottom-4">
      {/* Toplu uygulama: en az iki kalem seçilince çıkar; alt çubukta olduğundan kaydırınca ekranda kalır. */}
      {selected.size >= 2 && (
        <BulkLinesBar
          key={currency}
          count={selected.size}
          common={{
            widthMm: commonOf(bulkLines.map(({ it }) => it.widthMm)),
            heightMm: commonOf(bulkLines.map(({ it }) => it.heightMm)),
            quantity: commonOf(bulkLines.map(({ it }) => Number(it.quantity))),
            unitPrice: commonOf(bulkLines.map(({ it }) => Number(it.unitPrice))),
          }}
          symbol={sym}
          totalOnly={totalOnly}
          today={todayStr()}
          totals={(v) => ({
            before: money.format(bulkLines.reduce((t, { it }) => t + linePreview(it).lineTotal, 0)),
            after: money.format(bulkLines.reduce((t, { it, c }) => t + linePreview(applyBulk(it, v, c)).lineTotal, 0)),
          })}
          skipped={(v) => bulkSkipped(bulkLines, v)}
          locked={bulkLines.every(({ it }) => it.priceLocked)}
          onApply={(v) => {
            setItems((its) => its.map((it, i) => (selected.has(i) ? applyBulk(it, v, bulkContext(it)) : it)));
            toast.success(`${selected.size} kaleme uygulandı.`);
          }}
          onCopy={copySelected}
          onLock={() => {
            const on = !bulkLines.every(({ it }) => it.priceLocked);
            setItems((its) => its.map((it, i) => (selected.has(i) ? { ...it, priceLocked: on } : it)));
          }}
          onRemove={removeSelected}
          onClear={() => setSelected(new Set())}
        />
      )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300" title={CALC_HINT}>
                {totalOnly ? 'Genel toplam' : 'Genel toplam (tahmini)'} · {items.length} kalem
              </span>
              <span className="text-xl font-bold tabular-nums text-slate-900 dark:text-white" aria-live="polite">
                <AnimatedNumber value={grandTotal} format={(v) => money.format(v)} duration={350} />
              </span>
              <Approx amount={grandTotal} currency={currency} />
            </div>
            {(discount > 0 || (hasSale && estimatedSalesProfit > 0)) && (
              <p className="text-xs text-slate-500">
                {discount > 0 && <>indirim −{money.format(discount)}</>}
                {discount > 0 && hasSale && estimatedSalesProfit > 0 && ' · '}
                {hasSale && estimatedSalesProfit > 0 && (
                  <span className="text-emerald-700 dark:text-emerald-400">
                    satıştan tahmini kâr {money.format(estimatedSalesProfit)}
                  </span>
                )}
              </p>
            )}
          </div>
          <div className="flex w-full gap-2 sm:w-auto">
            {items.length > 0 && !totalOnly && (
              <button
                type="button"
                className="btn-secondary shrink-0 !px-3"
                aria-expanded={targetOpen}
                title="Teklifin KDV hariç toplamını belirleyin; sabit olmayan kalemlerin fiyatı ona göre değişir"
                onClick={() => (targetOpen ? setTargetOpen(false) : openTarget())}
              >
                🎯 <span className="max-[419px]:sr-only">Nihai fiyat</span>
              </button>
            )}
            <button type="button" className="btn-secondary flex-1 sm:flex-none" onClick={onCancel}>
              Vazgeç
            </button>
            <button
              ref={magnetic}
              type="button"
              className="btn-primary flex-[2] sm:min-w-[200px] sm:flex-none"
              disabled={!canSubmit || createMut.isPending}
              onClick={submit}
            >
              {createMut.isPending && <Spinner />}
              {editQuote ? 'Teklifi Güncelle' : 'Teklif Oluştur'}
            </button>
          </div>
        </div>
        {appliedTarget && !targetDrift && !targetOpen && (
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400" role="status">
            ✓ Nihai fiyat uygulandı: KDV hariç toplam {money.format(netTotal)}. Kaydetmek için “{editQuote ? 'Teklifi Güncelle' : 'Teklif Oluştur'}”a basın.
          </p>
        )}
        {appliedTarget && targetDrift && !targetOpen && (
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-amber-800 dark:text-amber-300" role="status">
            <span>
              Nihai fiyat {money.format(appliedTarget.value)} idi, KDV hariç toplam şimdi {money.format(netTotal)}.
            </span>
            <button type="button" className="min-h-[32px] font-semibold underline" onClick={() => openTarget(appliedTarget.value)}>
              Yeniden uygula
            </button>
            <button type="button" className="min-h-[32px] underline" onClick={() => setAppliedTarget(null)}>
              Böyle kalsın
            </button>
          </p>
        )}
        {submitHint && !createMut.isPending && (
          <p className="text-center text-xs text-slate-500 sm:text-right">{submitHint}</p>
        )}
        {createMut.isError && (
          <p role="alert" className="text-sm text-red-600">
            {(createMut.error as { response?: { data?: { message?: string } } })
              ?.response?.data?.message ??
              (editQuote ? 'Teklif güncellenemedi.' : 'Teklif oluşturulamadı.')}
          </p>
        )}
      </div>
    </div>
    </QuoteMoneyProvider>
  );
}
