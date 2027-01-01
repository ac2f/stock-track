import { telHref, waLink } from '../../lib/phone';
import type { TextKind } from '../../lib/textFormat';
import { FormatInput } from '../../components/ui/FormatInput';
import { priceWithVat } from '../../lib/vatCalc';
import { ledgerAmountOf, VatIncludedField } from '../payments/VatIncludedField';
import { flipList } from '../../components/motion/flipList';
import { Collapse } from '../../components/motion/Collapse';
import { slideTabs } from '../../components/motion/slideTabs';
import { UsageLimitNotice } from '../../components/UsageLimitNotice';
import { Can } from '../../components/Can';
import { DOC_DISCLAIMER } from '../../lib/disclaimer';
import { useLeaveGuard } from '../../hooks/useLeaveGuard';
import { useUrlState } from '../../hooks/useUrlState';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  addCustomerLedgerEntry,
  createCustomer,
  deleteCustomer,
  deleteCustomerLedgerEntry,
  fetchCustomer,
  fetchCustomerStatement,
  fetchCustomers,
  setCustomerActive,
  issuePortalLink,
  revokePortalLink,
  settleCustomerDebt,
  updateCustomer,
  type CreateCustomerInput,
  type CustomerFilters,
  type UpdateCustomerInput,
  SEGMENT_LABELS,
} from '../../api/customers.api';
import { downloadFile } from '../../api/documents.api';
import { downloadCustomerData } from '../../api/compliance.api';
import { customerOrigin } from '../../api/system.api';
import { PdfViewer } from '../../components/PdfViewer';
import { useBankAccounts, useDisplaySettings, useStaff } from '../../hooks/useReferenceData';
import { useAuth } from '../../context/AuthContext';
import { useListDensity, DensityToggle } from '../../context/DensityContext';
import { Pagination } from '../../components/Pagination';
import { confirmDialog } from '../../components/ConfirmDialog';
import { PageHeader } from '../../components/ui/PageHeader';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingBlock, Spinner, SkeletonLines } from '../../components/ui/Loading';
import { Filters } from '../../components/ui/Filters';
import { SearchInput } from '../../components/ui/SearchInput';
import { DateRangeFilter } from '../../components/ui/DateRangeFilter';
import { usePageSize } from '../../hooks/usePageSize';
import { useUrlParam } from '../../hooks/useUrlParam';
import { formatDate, formatMoney, isoDay, todayIso } from '../../lib/format';
import { BalanceText, CurrencySelect } from '../../components/Money';
import { useMoney } from '../../hooks/useMoney';
import { addTo, balancesOf, balancesText, LEDGER_CURRENCY, otherOf, type Balances } from '../../lib/money';
import { PaymentSplitPanel, usePaymentSplit } from '../payments/PaymentSplit';
import { nameSlug, statementFileName } from '../../lib/statementFileName';
import { OwnerMaterialsPanel } from './OwnerMaterialsPanel';
import { DiscountPanel } from './DiscountPanel';
import { PendingHint, PendingJobsCard, useShowPending } from './PendingJobsCard';
import { StatementDaily } from './StatementDaily';
import { StickyCustomerBar, useStatementView, type StatementCommand } from './StickyCustomerBar';
import { DOC_DETAIL_LABELS, type DocDetail } from '../../api/settings.api';
import { StatementView } from './StatementView';
import { toast } from '../../lib/toast';
import type { Customer, CustomerLedgerEntry, CustomerSegment, PaymentMethod } from '../../types';
import {
  CustomerNetworkWarnings,
  PhoneNetworkNotice,
  usePhoneLookup,
} from '../../components/network/PhoneNetwork';
import { NumberInput } from '../../components/ui/NumberInput';
import { changedFields } from '../../lib/changedFields';

const EMPTY: CreateCustomerInput = { name: '' };

/** Bakiye rengi: borç kırmızı, alacak yeşil, sıfır soluk. */
function balanceTone(balance: number): string {
  if (balance > 0) return 'text-red-600';
  if (balance < 0) return 'text-emerald-600';
  return 'text-slate-400';
}

function balanceLabel(balance: number): string {
  if (balance > 0) return 'borç';
  if (balance < 0) return 'alacak';
  return 'bakiye yok';
}


const METHOD_OPTIONS: { value: PaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Nakit' },
  { value: 'bank_transfer', label: 'Havale/EFT' },
  { value: 'card', label: 'Kart' },
];

function NewCustomerForm({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<CreateCustomerInput>(EMPTY);

  // Aynı telefon başka işletmede kayıtlıysa bilgileri öner (boş alanlara otomatik yüklenir,
  // kullanıcı değiştirebilir/geri alabilir) ve borç uyarılarını göster.
  const lookup = usePhoneLookup(form.phone);
  const [applied, setApplied] = useState<{ phone: string; before: Partial<CreateCustomerInput> } | null>(null);
  const suggestion = lookup.data?.suggestion ?? null;
  const applySuggestion = (overwrite: boolean) => {
    if (!suggestion) return;
    const take = (cur: string | undefined, next: string | null) => (next && (overwrite || !cur) ? next : cur);
    setApplied({
      phone: lookup.phone,
      before: {
        name: form.name,
        companyName: form.companyName,
        email: form.email,
        address: form.address,
        taxNumber: form.taxNumber,
      },
    });
    setForm((f) => ({
      ...f,
      name: take(f.name, suggestion.name) ?? f.name,
      companyName: take(f.companyName, suggestion.companyName),
      email: take(f.email, suggestion.email),
      address: take(f.address, suggestion.address),
      taxNumber: take(f.taxNumber, suggestion.taxNumber),
    }));
  };
  // Öneri geldiğinde boş alanlar kendiliğinden dolar (bir telefon için bir kez).
  useEffect(() => {
    if (suggestion && (!applied || applied.phone !== lookup.phone)) applySuggestion(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggestion?.name, lookup.phone]);

  const createMut = useMutation({
    mutationFn: createCustomer,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customers'] });
      onClose();
    },
  });

  // Enter ile de kaydedilir (ad boşken ya da kayıt sürerken değil).
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!form.name || createMut.isPending) return;
    createMut.mutate(form);
  };

  const guardRef = useRef<HTMLFormElement>(null);
  useLeaveGuard(guardRef); // (kaydedilmemiş değişiklik: çıkarken sorulur)
  return (
    <form ref={guardRef} className="card space-y-4" onSubmit={submit} noValidate>
      <div>
        <h2 className="text-base font-semibold">Yeni müşteri</h2>
        <p className="text-xs text-slate-500">
          Yalnızca ad zorunlu; diğer bilgiler sonradan "Düzenle" ile eklenebilir.
        </p>
      </div>
      <UsageLimitNotice kind="customer" />
      {createMut.error && (
        <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700">
          {(createMut.error as { response?: { data?: { message?: string } } })
            ?.response?.data?.message ?? 'Müşteri oluşturulamadı.'}
        </p>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="label">
            Ad Soyad / Ünvan <span className="text-red-600">*</span>
          </span>
          <input autoComplete="off"
            className="input"
            placeholder="Ad Soyad"
            autoFocus
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </label>
        <label className="block">
          <span className="label">Firma</span>
          <input autoComplete="off"
            className="input"
            placeholder="Firma Adı"
            value={form.companyName ?? ''}
            onChange={(e) => setForm({ ...form, companyName: e.target.value || undefined })}
          />
        </label>
        <label className="block">
          <span className="label">Telefon</span>
          <FormatInput kind="phone" autoComplete="off" spellCheck={false}
            className="input"
            type="tel"
            inputMode="tel"
            placeholder="Telefon"
            value={form.phone ?? ''}
            onChange={(e) => setForm({ ...form, phone: e.target.value || undefined })}
          />
        </label>
        <div className="sm:col-span-2 empty:hidden">
          <PhoneNetworkNotice
            lookup={lookup.data}
            applied={!!applied && applied.phone === lookup.phone}
            onApply={() => applySuggestion(true)}
            onUndo={() => {
              if (applied) setForm((f) => ({ ...f, ...applied.before }));
              setApplied({ phone: '', before: {} });
            }}
          />
        </div>
        <label className="block">
          <span className="label">E-posta</span>
          <FormatInput kind="email" autoComplete="off" spellCheck={false}
            className="input"
            type="email"
            inputMode="email"
            placeholder="E-posta"
            value={form.email ?? ''}
            onChange={(e) => setForm({ ...form, email: e.target.value || undefined })}
          />
        </label>
        <label className="block sm:col-span-2">
          <span className="label">Adres</span>
          <input autoComplete="off"
            className="input"
            placeholder="Adres"
            value={form.address ?? ''}
            onChange={(e) => setForm({ ...form, address: e.target.value || undefined })}
          />
        </label>
        <label className="block">
          <span className="label">Vergi No</span>
          <FormatInput kind="tax" autoComplete="off" spellCheck={false}
            className="input"
            inputMode="numeric"
            placeholder="Vergi No"
            value={form.taxNumber ?? ''}
            onChange={(e) => setForm({ ...form, taxNumber: e.target.value || undefined })}
          />
        </label>
        <label className="block">
          <span className="label">Açılış bakiyesi (varsa mevcut borç)</span>
          <NumberInput
            money
            className="input"
            inputMode="decimal"
            placeholder="Açılış Bakiyesi"
            value={form.openingBalance ?? ''}
            onChange={(e) =>
              setForm({
                ...form,
                openingBalance: e.target.value ? Number(e.target.value) : undefined,
              })
            }
          />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          className="btn-primary"
          disabled={!form.name || createMut.isPending}
        >
          Kaydet
        </button>
        <button type="button" className="btn-secondary" onClick={onClose}>
          İptal
        </button>
      </div>
    </form>
  );
}

/**
 * Cari listesi + borç durumuna göre filtreleme ve sıralama.
 */
export function CustomersListPage() {
  const [pageSize, setPageSize] = usePageSize('customers', 20);
  // Ekranda düzenlenen (taslak) filtreler ile SORGULANAN filtreler ayrıdır:
  // liste yalnızca "Sorgula" ile çalışır, sayfa açılır açılmaz tüm cariler
  // dökülmez.
  // Sorgulanan filtreler adres çubuğunda (run=1 ile): yenileyince / geri gelince / paylaşınca aynı liste
  // yeniden sorgulanır; adreste yoksa liste "Sorgula" denene kadar boştur.
  const [inUrl, setInUrl] = useUrlState<CustomerFilters & { run?: boolean }>(
    { page: 1, limit: pageSize, sort: 'balance', status: 'active' },
    { keys: ['search', 'status', 'hasDebt', 'minDebt', 'from', 'to', 'sort', 'page', 'run'], numbers: ['minDebt'] },
  );
  const applied = useMemo<CustomerFilters | null>(() => {
    if (!inUrl.run) return null;
    const { run: _run, ...f } = inUrl;
    return f;
  }, [inUrl]);
  const setApplied = (v: CustomerFilters | null | ((f: CustomerFilters | null) => CustomerFilters | null)) => {
    const next = typeof v === 'function' ? v(applied) : v;
    setInUrl(next ? { ...next, run: true } : { page: 1, limit: pageSize, sort: 'balance', status: 'active' });
  };
  const [draft, setDraft] = useState<CustomerFilters>(() => {
    const { run: _run, ...f } = inUrl;
    return f;
  });

  const runQuery = (patch: Partial<CustomerFilters> = {}) => {
    const next = { ...draft, ...patch, page: 1 };
    setDraft(next);
    setApplied(next);
  };
  const changePageSize = (n: number) => {
    setPageSize(n);
    setDraft((f) => ({ ...f, limit: n, page: 1 }));
    setApplied((f) => (f ? { ...f, limit: n, page: 1 } : f));
  };
  const [showForm, setShowForm] = useState(false);
  // Hızlı aramadan gelen "ekstresini aç" isteği: satır çizilince açılır.
  const [openId, setOpenId] = useState<string | null>(null);
  const { mini, toggle: toggleMini } = useListDensity();

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ['customers', applied],
    queryFn: () => fetchCustomers(applied!),
    // Sorgula'ya basılmadan hiçbir istek atılmaz.
    enabled: applied !== null,
    // Sıralama/süzgeç değişirken eski liste yerinde kalır; satırlar yeni yerlerine kayar (10).
    placeholderData: keepPreviousData,
  });

  // Hızlı arama (Ctrl+K) bağlantıları — kullanıcının kendi isteği olduğundan
  // sorgu burada çalıştırılır:
  //   ?new=1            → yeni müşteri formu
  //   ?q=Ad&open=<id>   → adı arar ve o müşterinin ekstresini açar
  //   ?debt=1           → yalnızca borçlular, borca göre
  useUrlParam('new', () => setShowForm(true));
  useUrlParam('q', (q) => runQuery({ search: q || undefined, status: undefined }));
  useUrlParam('open', (id) => setOpenId(id));
  useUrlParam('debt', () => runQuery({ hasDebt: true, sort: 'balance', status: undefined }));

  // Yalnız ?open geldiyse (arama yoksa) müşterinin adıyla sorgula.
  useEffect(() => {
    if (!openId || applied) return;
    let cancelled = false;
    fetchCustomer(openId)
      .then((c) => {
        if (!cancelled) runQuery({ search: c.name, status: undefined });
      })
      .catch(() => {
        if (!cancelled) setOpenId(null);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId, applied]);

  // Aranan müşteri sonuçlarda yoksa bekleyen isteği bırak.
  useEffect(() => {
    if (!openId || !data || isFetching) return;
    if (!data.items.some((c) => c.id === openId)) setOpenId(null);
  }, [openId, data, isFetching]);

  const set = (patch: Partial<CustomerFilters>) =>
    setDraft((f) => ({ ...f, ...patch, page: 1 }));
  const goPage = (page: number) => {
    setDraft((f) => ({ ...f, page }));
    setApplied((f) => (f ? { ...f, page } : f));
  };
  const meta = data?.meta;

  const activeCount =
    (draft.from || draft.to ? 1 : 0) +
    (draft.hasDebt ? 1 : 0) +
    (draft.status !== 'active' ? 1 : 0) +
    (draft.sort && draft.sort !== 'balance' ? 1 : 0);
  // Filtreleri sıfırla (arama metni kalır). Liste zaten sorgulanmışsa yeni
  // hali hemen görünsün; sorgulanmamışsa yine Sorgula beklenir.
  const clearFilters = () => {
    const patch: Partial<CustomerFilters> = {
      from: undefined,
      to: undefined,
      hasDebt: undefined,
      status: 'active',
      sort: 'balance',
    };
    if (applied) runQuery(patch);
    else set(patch);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Müşteriler / Cari"
        icon="👥"
        subtitle="Müşteriyi arayıp Sorgula'ya basın; bakiye, ekstre ve portal linki satırdan açılır."
        actions={
          <>
            <DensityToggle mini={mini} onToggle={toggleMini} />
            {!showForm && (
              <Can module="customers" level="write">
                <button
                  className="btn-primary"
                  data-hotkey="n"
                  title="Yeni müşteri (N)"
                  onClick={() => setShowForm(true)}
                >
                  + Yeni Müşteri
                </button>
              </Can>
            )}
          </>
        }
      />

      {showForm && (
        <Can module="customers" level="write">
          <NewCustomerForm onClose={() => setShowForm(false)} />
        </Can>
      )}

      <Filters
        search={
          <SearchInput
            placeholder="Ara (ad, firma, telefon)…"
            value={draft.search ?? ''}
            onChange={(v) => set({ search: v || undefined })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') runQuery();
            }}
            enterKeyHint="search"
          />
        }
        activeCount={activeCount}
        onClear={clearFilters}
      >
        <DateRangeFilter
          value={{ from: draft.from, to: draft.to }}
          onChange={(r) => set({ from: r.from, to: r.to })}
          fromLabel="Kayıt başlangıç"
          toLabel="Kayıt bitiş"
        />
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3 text-sm">
            <input
              type="checkbox"
              checked={!!draft.hasDebt}
              onChange={(e) => set({ hasDebt: e.target.checked || undefined })}
            />
            Yalnızca borçlular
          </label>
          <label className="block min-w-[10rem]">
            <span className="label">Durum</span>
            <select
              className="input"
              value={draft.status ?? ''}
              onChange={(e) => set({ status: (e.target.value || undefined) as CustomerFilters['status'] })}
            >
              <option value="active">Kullanılanlar</option>
              <option value="inactive">Pasife alınanlar</option>
              <option value="">Hepsi</option>
            </select>
          </label>
          <label className="block min-w-[10rem]">
            <span className="label">Sıralama</span>
            <select
              className="input"
              value={draft.sort}
              onChange={(e) =>
                set({ sort: e.target.value as CustomerFilters['sort'] })
              }
            >
              <option value="balance">Borca göre</option>
              <option value="name">Ada göre</option>
              <option value="recent">Son hareket</option>
            </select>
          </label>
        </div>
      </Filters>

      {/* Liste yalnızca burada çalışır — sayfa açılışında sorgu atılmaz.
          Düğmeler filtre kutusunun dışında: telefonda filtreler kapalıyken de
          görünür kalsın. */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          className="btn-primary flex-1 sm:flex-none sm:px-6"
          disabled={isFetching}
          onClick={() => runQuery()}
        >
          {isFetching ? 'Sorgulanıyor…' : '🔍 Sorgula'}
        </button>
        <button
          className="btn-secondary"
          title="Filtresiz, borca göre tüm cariler"
          onClick={() => runQuery({ search: undefined, hasDebt: undefined })}
        >
          Tümünü listele
        </button>
        <button
          className="btn-ghost"
          title="Aramayı ve filtreleri sıfırla, listeyi boşalt"
          onClick={() => {
            const cleared: CustomerFilters = {
              page: 1,
              limit: pageSize,
              sort: 'balance',
              status: 'active',
            };
            setDraft(cleared);
            setApplied(null);
          }}
        >
          Temizle
        </button>
      </div>

      {applied === null ? (
        <EmptyState always
          icon="🔒"
          title={
            <>
              Aramak istediğiniz müşteriyi yazıp <b>Sorgula</b>'ya basın.
            </>
          }
          hint="Liste, siz sorgulayana kadar boş kalır. Ekran müşteriye dönükken diğer cariler görünmesin diye böyledir."
          action={
            <button
              className="btn-secondary btn-sm"
              onClick={() => runQuery({ hasDebt: true, sort: 'balance', status: undefined })}
            >
              ⚠ Borçluları listele
            </button>
          }
        />
      ) : isLoading ? (
        <LoadingBlock rows={3} />
      ) : (
        <div ref={flipList} className="space-y-2">
          {meta && data?.items.length ? (
            <div className="flex items-center justify-between gap-2 px-1 text-xs text-slate-500">
              <span>
                {meta.total} müşteri
                {applied.hasDebt ? ' · yalnızca borçlular' : ''}
                {applied.search ? ` · "${applied.search}"` : ''}
              </span>
              {isFetching && <Spinner className="text-blue-600" />}
            </div>
          ) : null}
          {data?.items.map((c) => (
            <CustomerRow
              key={c.id}
              customer={c}
              mini={mini}
              autoOpen={c.id === openId}
              onAutoOpened={() => setOpenId(null)}
            />
          ))}
          {!data?.items.length && (
            <EmptyState
              compact
              icon="🔍"
              title="Kayıt bulunamadı."
              hint="Aramayı kısaltın, yazımı kontrol edin ya da filtreleri temizleyin."
              action={
                <>
                  {activeCount > 0 && (
                    <button className="btn-secondary btn-sm" onClick={clearFilters}>
                      Filtreleri temizle
                    </button>
                  )}
                  {!showForm && (
                    <Can module="customers" level="write">
                      <button
                        className="btn-primary btn-sm"
                        onClick={() => setShowForm(true)}
                      >
                        Yeni müşteri ekle
                      </button>
                    </Can>
                  )}
                </>
              }
            />
          )}

          {meta && (
            <div className="pt-2">
              <Pagination
                page={meta.page}
                pageCount={meta.pageCount}
                total={meta.total}
                pageSize={pageSize}
                onPage={goPage}
                onPageSize={changePageSize}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Cari bilgilerini düzenleme (ad, firma, telefon, e-posta, adres, VKN). */
function EditCustomerForm({
  customer,
  onDone,
}: {
  customer: Customer;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const [form, setForm] = useState<UpdateCustomerInput>({
    name: customer.name,
    companyName: customer.companyName,
    phone: customer.phone,
    email: customer.email,
    address: customer.address,
    taxNumber: customer.taxNumber,
    paymentTermDays: customer.paymentTermDays,
    creditLimit: customer.creditLimit,
    segment: customer.segment ?? null,
    discountPercent: customer.discountPercent ?? null,
    notifyEmail: customer.notifyEmail ?? true,
    notifyWhatsapp: customer.notifyWhatsapp ?? true,
  });
  const [opened] = useState(form);
  // Telefon değişirse (ya da kayıtlı numara için) diğer işletmelerdeki borç uyarısı ve
  // aynı kişi önerisi görünür; düzenleme formunda bilgiler elle yüklenir.
  const lookup = usePhoneLookup(form.phone ?? undefined);
  const [applied, setApplied] = useState(false);
  const [before, setBefore] = useState<UpdateCustomerInput | null>(null);
  const mut = useMutation({
    mutationFn: () => updateCustomer(customer.id, changedFields(opened, form)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customers'] });
      qc.invalidateQueries({ queryKey: ['customer-network'] });
      onDone();
    },
  });
  const { isShopAdmin, hasFeature } = useAuth();
  const activeMut = useMutation({
    mutationFn: () => setCustomerActive(customer.id, customer.isActive === false),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customers'] });
      onDone();
    },
  });
  const delMut = useMutation({
    mutationFn: () => deleteCustomer(customer.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customers'] });
      onDone();
    },
  });

  // #3 Silme kolay olmasın: düzenle sekmesinin içinde, iki kez onay sorar.
  async function handleDelete() {
    if (
      !(await confirmDialog({
        title: 'Müşteri silinsin mi?',
        message: `"${customer.name}" silinecek. Hiç hareketi (satış, tahsilat, teklif, iş, cari kayıt) yoksa tamamen silinir. Hareketi varsa MALİ KAYITLAR SİLİNMEZ: kişisel bilgileri (ad, telefon, e-posta, adres, vergi no) temizlenir, kayıt "Silinmiş müşteri" olarak arşivlenir; tutarlar ve cari hareketler raporlarda kalır. Devam edilsin mi?`,
        confirmText: 'Devam et',
        danger: true,
      }))
    ) {
      return;
    }
    if (
      !(await confirmDialog({
        title: 'Son onay',
        message: `"${customer.name}" için kişisel bilgiler geri alınamaz biçimde silinecek. Emin misiniz?`,
        confirmText: 'Sil / anonimleştir',
        danger: true,
      }))
    ) {
      return;
    }
    delMut.mutate();
  }

  const set = (k: keyof UpdateCustomerInput, v: string) =>
    setForm((f) => ({ ...f, [k]: v || (k === 'name' ? '' : null) }));
  const field = (
    label: string,
    k: keyof UpdateCustomerInput,
    extra: { kind?: TextKind; required?: boolean } = {},
  ) => (
    <label className="block">
      <span className="label">
        {label}
        {extra.required && <span className="text-red-600"> *</span>}
      </span>
      <FormatInput
        kind={extra.kind ?? 'name'}
        className="input"
        value={(form[k] as string) ?? ''}
        onChange={(e) => set(k, e.target.value)}
      />
    </label>
  );
  const guardRef = useRef<HTMLDivElement>(null);
  useLeaveGuard(guardRef); // (kaydedilmemiş değişiklik: çıkarken sorulur)
  return (
    <div ref={guardRef} className="mt-3 space-y-3 rounded-xl border border-slate-200 p-3">
      <h4 className="text-sm font-semibold">Bilgileri düzenle</h4>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {field('Ad / Ünvan', 'name', { required: true })}
        {field('Firma', 'companyName')}
        {field('Telefon', 'phone', { kind: 'phone' })}
        {field('E-posta', 'email', { kind: 'email' })}
        {field('Vergi No', 'taxNumber', { kind: 'tax' })}
        {field('Adres', 'address', { kind: 'lines' })}
        {hasFeature('advancedFinance') && (
          <label className="block">
            <span className="label">Kredi limiti (boş = sınırsız)</span>
            <NumberInput
              money
              className="input"
              inputMode="decimal"
              min={0}
              step="0.01"
              placeholder="Sınırsız"
              value={form.creditLimit ?? ''}
              onChange={(e) => setForm({ ...form, creditLimit: e.target.value === '' ? null : Number(e.target.value) })}
            />
            <span className="mt-1 block text-xs text-slate-400">
              Satış bu tutarı aşacaksa uyarılır; yalnız işletme yöneticisi aşabilir.
            </span>
          </label>
        )}
        <fieldset className="block sm:col-span-2">
          <span className="label">Müşteri bildirimleri (iş durumu, randevu, ödeme hatırlatma)</span>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={form.notifyEmail ?? true} onChange={(e) => setForm({ ...form, notifyEmail: e.target.checked })} /> E-posta gönderilsin
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={form.notifyWhatsapp ?? true} onChange={(e) => setForm({ ...form, notifyWhatsapp: e.target.checked })} /> WhatsApp gönderilsin
            </label>
          </div>
          <span className="mt-1 block text-xs text-slate-400">Müşteri mesajdaki bağlantıdan da vazgeçebilir; bu işaret kaldırılırsa o kanaldan hiç mesaj gitmez.</span>
        </fieldset>
        <label className="block">
          <span className="label">Varsayılan vade (gün; boş = işletme varsayılanı)</span>
          <NumberInput
            className="input"
            inputMode="numeric"
            min={0}
            max={720}
            placeholder="İşletme varsayılanı"
            value={form.paymentTermDays ?? ''}
            onChange={(e) =>
              setForm({ ...form, paymentTermDays: e.target.value === '' ? null : Math.round(Number(e.target.value)) })
            }
          />
        </label>
        <label className="block">
          <span className="label">Müşteri grubu (fiyat listesi)</span>
          <select
            className="input"
            value={form.segment ?? ''}
            onChange={(e) => setForm({ ...form, segment: (e.target.value || null) as CustomerSegment | null })}
          >
            <option value="">Grup yok</option>
            {(Object.keys(SEGMENT_LABELS) as CustomerSegment[]).map((k) => (
              <option key={k} value={k}>
                {SEGMENT_LABELS[k]}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-xs text-slate-400">Grubun indirimi Ayarlar › Müşteri grupları'ndan.</span>
        </label>
        <label className="block">
          <span className="label">Özel liste indirimi (%; boş = grubun indirimi)</span>
          <NumberInput
            className="input"
            inputMode="decimal"
            min={0}
            max={60}
            step="0.5"
            placeholder="Grubun indirimi"
            value={form.discountPercent ?? ''}
            onChange={(e) => setForm({ ...form, discountPercent: e.target.value === '' ? null : Number(e.target.value) })}
          />
        </label>
      </div>
      <PhoneNetworkNotice
        lookup={lookup.data}
        currentCustomerId={customer.id}
        applied={applied}
        onApply={() => {
          const s = lookup.data?.suggestion;
          if (!s) return;
          setBefore({ ...form });
          setApplied(true);
          setForm((f) => ({
            ...f,
            name: s.name || f.name,
            companyName: s.companyName ?? f.companyName,
            email: s.email ?? f.email,
            address: s.address ?? f.address,
            taxNumber: s.taxNumber ?? f.taxNumber,
          }));
        }}
        onUndo={() => {
          if (before) setForm(before);
          setApplied(false);
        }}
      />
      {mut.isError && (
        <p className="text-xs text-red-600">Güncellenemedi.</p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          className="btn-primary"
          disabled={!form.name || mut.isPending}
          onClick={() => mut.mutate()}
        >
          Kaydet
        </button>
        <button className="btn-secondary" onClick={onDone}>
          Vazgeç
        </button>
      </div>

      {!customer.anonymizedAt && (
        <Can module="customers" level="write">
          <div className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
            <p className="text-xs text-slate-500">
              {customer.isActive === false
                ? 'Bu müşteri pasif: teklif ve satışta seçilemez, müşteri limitinden düşülmüştür. Kayıtları ve bakiyesi durur.'
                : 'Artık çalışmadığınız müşteriyi pasife alın: listelerde ve seçimlerde görünmez, müşteri limitinizde yer açılır. Hiçbir kaydı silinmez; istediğinizde geri açarsınız.'}
            </p>
            <button className="btn-secondary btn-sm" disabled={activeMut.isPending} onClick={() => activeMut.mutate()}>
              {customer.isActive === false ? 'Yeniden kullanıma aç' : 'Pasife al'}
            </button>
          </div>
        </Can>
      )}

      {/* #3 Tehlikeli bölge: müşteriyi kalıcı sil (iki onay). */}
      <div className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3 dark:border-red-900/60 dark:bg-red-950/30">
        <p className="text-xs font-semibold text-red-700 dark:text-red-300">⚠ Tehlikeli bölge</p>
        <p className="text-xs text-red-600 dark:text-red-300">
          Hareketi olmayan müşteri silinir. Satış/tahsilat/cari kaydı olan müşteri
          anonimleştirilir: kişisel bilgileri silinir, mali kayıtlar korunur (yasal saklama).
        </p>
        {delMut.isError && (
          <p className="text-xs text-red-700">
            {(delMut.error as { response?: { data?: { message?: string } } })
              ?.response?.data?.message ?? 'Silinemedi. Tekrar deneyin.'}
          </p>
        )}
        {isShopAdmin && (
          <button className="btn-secondary btn-sm mr-2" onClick={() => void downloadCustomerData(customer.id)}>
            Müşteri verisini indir (KVKK)
          </button>
        )}
        <button
          className="btn-danger btn-sm"
          disabled={delMut.isPending}
          onClick={handleDelete}
        >
          {delMut.isPending ? 'İşleniyor…' : 'Müşteriyi sil / anonimleştir'}
        </button>
      </div>
    </div>
  );
}

/**
 * 🔗 Müşteri portal linki paneli: link üret → kopyala / WhatsApp'tan gönder /
 * iptal et. Link, uygulamanın kendi adresi üzerinden kurulur; yerel sunucuda merkezin adresiyle.
 */
function PortalLinkPanel({ customer }: { customer: Customer }) {
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const issueMut = useMutation({
    mutationFn: () => issuePortalLink(customer.id),
    onSuccess: (res) => {
      setLink(`${customerOrigin()}/portal/${res.token}`);
      setCopied(false);
    },
  });
  const revokeMut = useMutation({
    mutationFn: () => revokePortalLink(customer.id),
    onSuccess: () => setLink(null),
  });

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      toast.success('Bağlantı kopyalandı');
    } catch {
      // Pano izni yoksa metni seçili input üzerinden elle kopyalasın.
      setCopied(false);
      toast.warning('Kopyalanamadı', 'Bağlantıyı kutudan seçip elle kopyalayın.');
    }
  };

  const waHref = link
    ? waLink(customer.phone, `Merhaba ${customer.name}, güncel hesap ekstrenizi buradan görüntüleyebilirsiniz: ${link}`)
    : '#';

  return (
    <div className="mt-3 space-y-2 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-700">
      <h4 className="text-sm font-semibold">🔗 Müşteri portal linki</h4>
      <p className="text-xs text-slate-500">
        Müşteri bu linkle borcunu ve ekstresini kendisi görüntüler (giriş gerekmez).
        Link üretmek eskisini geçersiz kılar; "İptal et" tüm erişimi kapatır.
      </p>
      {issueMut.isError && (
        <p className="text-xs text-red-600">Link üretilemedi. Tekrar deneyin.</p>
      )}
      {link && (
        <input
          className="input font-mono text-xs md:text-xs"
          readOnly
          value={link}
          aria-label="Portal linki"
          onFocus={(e) => e.target.select()}
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button
          className={link ? 'btn-secondary btn-sm' : 'btn-primary btn-sm'}
          disabled={issueMut.isPending}
          onClick={() => issueMut.mutate()}
        >
          {issueMut.isPending ? 'Üretiliyor…' : link ? 'Yeni link üret' : 'Link üret'}
        </button>
        {link && (
          <>
            <button className="btn-primary btn-sm" onClick={copy}>
              {copied ? '✓ Kopyalandı' : 'Kopyala'}
            </button>
            <a
              className="btn-success btn-sm"
              href={waHref}
              target="_blank"
              rel="noreferrer"
            >
              WhatsApp
            </a>
            <button
              className="btn-danger-soft btn-sm"
              disabled={revokeMut.isPending}
              onClick={async () => {
                if (
                  await confirmDialog({
                    message: 'Portal erişimi iptal edilsin mi? Link geçersizleşir.',
                    confirmText: 'İptal et',
                    danger: true,
                  })
                ) {
                  revokeMut.mutate();
                }
              }}
            >
              İptal et
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** Listelenen hareketlerin birim birim borç ya da ödeme toplamı. */
const periodTotal = (rows: CustomerLedgerEntry[], type: 'debit' | 'credit'): Balances =>
  rows.reduce<Balances>((b, e) => (e.entryType === type ? addTo(b, e.currency ?? LEDGER_CURRENCY, Number(e.amount)) : b), {});

/** Tek cari satırı: bakiye + ekstre + düzenle/sil. */
function CustomerRow({
  customer,
  mini,
  autoOpen,
  onAutoOpened,
}: {
  customer: Customer;
  mini?: boolean;
  /** Hızlı aramadan gelindi: ekstreyi açıp satırı görünür alana kaydır. */
  autoOpen?: boolean;
  onAutoOpened?: () => void;
}) {
  const [openStatement, setOpenStatement] = useState(false);
  const [command, setCommand] = useState<StatementCommand>();
  const [openMaterials, setOpenMaterials] = useState(false);
  const [editing, setEditing] = useState(false);
  const [portalOpen, setPortalOpen] = useState(false);
  const [flash, setFlash] = useState(false);
  const rowRef = useRef<HTMLDivElement>(null);
  const balances = balancesOf(customer);
  const balance = useMoney().valueOf(balances);

  useEffect(() => {
    if (!autoOpen) return;
    setOpenStatement(true);
    setFlash(true);
    onAutoOpened?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpen]);
  // Vurgulanan satır görünür alana kayar; vurgu birkaç saniyede söner.
  useEffect(() => {
    if (!flash) return;
    const raf = requestAnimationFrame(() =>
      rowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    );
    const t = window.setTimeout(() => setFlash(false), 2500);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(t);
    };
  }, [flash]);

  const passive = customer.isActive === false && (
    <span className="ml-2 rounded bg-slate-200 px-1.5 py-0.5 text-xs font-normal text-slate-700 dark:bg-slate-700 dark:text-slate-200">Pasif</span>
  );

  const actions = (
    <div className={`flex flex-wrap items-center gap-2 ${mini ? '' : 'mt-3'}`}>
      <button
        className={openStatement ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}
        aria-expanded={openStatement}
        onClick={() => setOpenStatement((o) => !o)}
      >
        {openStatement ? 'Kapat' : 'Ekstre'}
      </button>
      <Can module="stock">
        <button
          className={openMaterials ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}
          title="Müşterinin sizdeki malzemesi: ne geldi, ne kullanıldı, ne kaldı"
          aria-expanded={openMaterials}
          onClick={() => setOpenMaterials((o) => !o)}
        >
          📦 Malzemesi
        </button>
      </Can>
      <Can module="payments" level="write">
        <Link
          className="btn-secondary btn-sm"
          to={`/payments?customer=${customer.id}`}
          title="Bu müşteriden tahsilat al"
        >
          💰 Tahsilat
        </Link>
      </Can>
      <button
        className={portalOpen ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}
        title="Müşteri portal linki (borç/ekstre görüntüleme)"
        aria-expanded={portalOpen}
        onClick={() => setPortalOpen((p) => !p)}
      >
        🔗 Portal
      </button>
      <button
        className={editing ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}
        aria-expanded={editing}
        onClick={() => setEditing((e) => !e)}
      >
        {editing ? 'Vazgeç' : 'Düzenle'}
      </button>
    </div>
  );

  return (
    <div
      ref={rowRef}
      className={`card scroll-mt-3 transition-shadow ${mini ? '!p-2' : ''} ${
        flash ? 'ring-2 ring-blue-400' : ''
      }`}
    >
      {mini ? (
        // Mini görünüm: ad, bakiye ve düğmeler tek satırda (sığmazsa sarılır).
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          {/* En az ~10rem: dar ekranda ad tek harfe düşmez, düğmeler alt satıra iner. */}
          <div className="min-w-[10rem] flex-1">
            <h3 className="truncate font-semibold">
              {customer.name}
              {passive}
              {customer.companyName ? (
                <span className="ml-2 text-xs font-normal text-slate-500">
                  {customer.companyName}
                </span>
              ) : customer.phone ? (
                <a
                  href={telHref(customer.phone)}
                  className="ml-2 text-xs font-normal text-blue-600 hover:underline"
                >
                  {customer.phone}
                </a>
              ) : null}
            </h3>
          </div>
          <span className={`whitespace-nowrap font-bold ${balanceTone(balance)}`}>
            <BalanceText balances={balances} className="text-left sm:text-right" />
            <PendingHint totals={customer.pendingTotals} />
          </span>
          {actions}
        </div>
      ) : (
        <>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h3 className="break-words font-semibold">
                {customer.name}
                {passive}
              </h3>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-500">
                {customer.companyName && (
                  <span className="min-w-0 break-words">🏢 {customer.companyName}</span>
                )}
                {customer.phone && (
                  <a
                    href={telHref(customer.phone)}
                    className="inline-flex min-h-[28px] items-center text-blue-600 hover:underline"
                    title="Ara"
                  >
                    📞 {customer.phone}
                  </a>
                )}
                {!customer.companyName && !customer.phone && <span>—</span>}
              </div>
            </div>
            <div className="shrink-0 text-right">
              <div className={`text-lg font-bold leading-tight ${balanceTone(balance)}`}>
                <BalanceText balances={balances} className="text-right" />
              </div>
              <div className="text-xs text-slate-500">{balanceLabel(balance)}</div>
              <PendingHint totals={customer.pendingTotals} />
            </div>
          </div>
          {actions}
        </>
      )}
      <Collapse open={portalOpen}>
        <PortalLinkPanel customer={customer} />
      </Collapse>
      <Collapse open={editing}>
        <EditCustomerForm customer={customer} onDone={() => setEditing(false)} />
      </Collapse>
      {openStatement && (
        <StickyCustomerBar
          card={rowRef}
          customerId={customer.id}
          name={customer.name}
          balances={balances}
          pending={customer.pendingTotals}
          onCommand={(name) => setCommand((c) => ({ name, n: (c?.n ?? 0) + 1 }))}
          onClose={() => {
            setOpenStatement(false);
            rowRef.current?.scrollIntoView({ block: 'start' });
          }}
        />
      )}
      {(openStatement || editing) && customer.phone && (
        <div className="mt-3 empty:hidden">
          <CustomerNetworkWarnings customerId={customer.id} />
        </div>
      )}
      <Collapse open={openStatement}>
        <CustomerStatement customerId={customer.id} customerName={customer.name} command={command} />
      </Collapse>
      <Collapse open={openMaterials}>
        <OwnerMaterialsPanel customer={customer} />
      </Collapse>
    </div>
  );
}

const SOURCE_LABELS: Record<string, string> = {
  opening: 'Açılış',
  processing: 'İşleme',
  sale: 'Satış',
  quote: 'Teklif',
  payment: 'Ödeme',
  discount: 'İndirim',
  manual_adjustment: 'Manuel',
};

/** Ekstrede hareket kaynağı rozet renkleri. */
const SOURCE_BADGES: Record<string, string> = {
  opening: 'bg-slate-100 text-slate-700',
  processing: 'bg-blue-100 text-blue-800',
  sale: 'bg-indigo-100 text-indigo-800',
  quote: 'bg-blue-100 text-blue-800',
  payment: 'bg-emerald-100 text-emerald-800',
  discount: 'bg-amber-100 text-amber-800',
  manual_adjustment: 'bg-purple-100 text-purple-800',
};

/** Elle girildiği için ekstreden geri alınabilen hareket kaynakları. */
const REVERSIBLE_SOURCES = ['payment', 'discount', 'manual_adjustment'];
/** Çalışan bir hareketi kaç gün içinde geri alabilir (Sahip için sınır yok). */
const UNDO_WINDOW_DAYS = 3;

/**
 * Bir ekstre satırının geri alınıp alınamayacağı (backend de aynı kuralı
 * uygular; burada yalnızca düğmeyi göstermek/gizlemek için).
 */
function undoBlockReason(
  entry: CustomerLedgerEntry,
  isAdmin: boolean,
): string | null {
  if (!REVERSIBLE_SOURCES.includes(entry.sourceType)) {
    return 'Bu hareket işleme/satış/açılış kaydından doğar; ilgili kaydı silin.';
  }
  if (entry.sourceType === 'manual_adjustment' && !isAdmin) {
    return 'Elle girilen hareketi yalnızca işletme yöneticisi geri alabilir.';
  }
  if (isAdmin) return null;
  const created = entry.createdAt ? new Date(entry.createdAt).getTime() : null;
  if (
    created == null ||
    Date.now() - created > UNDO_WINDOW_DAYS * 24 * 60 * 60 * 1000
  ) {
    return `Yalnızca son ${UNDO_WINDOW_DAYS} gün içinde girilen hareketler geri alınabilir; işletme yöneticisine başvurun.`;
  }
  return null;
}

/**
 * #8b Cari ekstre: hareketler tarihe göre kronolojik; yürüyen bakiye yeniden
 * hesaplanır. Geçmiş tarihli borç/ödeme eklenebilir (description ödeme yerini taşır).
 */
function CustomerStatement({
  customerId,
  customerName,
  command,
}: {
  customerId: string;
  customerName: string;
  /** Üstteki sabit çubuktan gelen istek (PDF aç, indirim yap). */
  command?: StatementCommand;
}) {
  const qc = useQueryClient();
  const { isShopAdmin } = useAuth();
  // "Geri al" düğmeleri varsayılan olarak GİZLİDİR: ekstre ekranı müşteriye
  // gösterildiğinde "borcum siliniyor" gibi yanlış anlaşılmasın. Ayarlar ›
  // Görünüm'den açılır.
  const { data: display } = useDisplaySettings();
  const showUndo = display?.showLedgerUndo === true;
  // Ayrıntı düzeyi: seçilmezse işletme ayarı (Ayarlar › Görünüm); PDF/CSV de ekrandakiyle aynı çıkar.
  const [detail, setDetail] = useState<DocDetail>();
  const [view, setView] = useStatementView();
  const [showPending, setShowPending] = useShowPending();
  const today = todayIso();
  const { main } = useMoney();
  const [entryCurrencyPick, setEntryCurrency] = useState('');
  const entryCurrency = entryCurrencyPick || main;
  const [entryType, setEntryType] = useState<'debit' | 'credit'>('debit');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today);
  const [desc, setDesc] = useState('');

  // Dönem seçimi: varsayılan olarak borcun en son kapandığı andan bugüne.
  // "Tümü" tüm geçmişi, tarih alanları serbest aralığı gösterir (kapanmadan
  // önceki döneme de bakılabilir).
  const [scope, setScope] = useState<'since-settlement' | 'all'>(
    'since-settlement',
  );
  const [rangeFrom, setRangeFrom] = useState('');
  const [rangeTo, setRangeTo] = useState('');
  // Yalnız arayüz: "Tarih aralığı seç…" seçildi ama henüz tarih girilmedi.
  const [customPicked, setCustomPicked] = useState(false);
  // Ekstre PDF penceresi (görüntüle / indir / yazdır).
  const [pdfOpen, setPdfOpen] = useState(false);
  useEffect(() => {
    if (command?.name === 'pdf') setPdfOpen(true);
  }, [command]);
  const isCustom = customPicked || !!rangeFrom || !!rangeTo;
  const statementQuery = {
    ...(rangeFrom ? { from: rangeFrom } : {}),
    ...(rangeTo ? { to: rangeTo } : {}),
    ...(rangeFrom ? {} : { scope }),
    ...(detail ? { detail } : {}),
  };
  // CSV/PDF bağlantıları da ekrandakiyle aynı dönemi çıkarsın.
  const statementParams = (() => {
    const params = new URLSearchParams(
      Object.entries({ ...statementQuery, view: view === 'daily' ? view : undefined, pending: showPending ? undefined : 'hide' }).filter(([, v]) => v) as [string, string][],
    );
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  })();

  const { data: statement, isLoading: statementLoading } = useQuery({
    queryKey: ['ledger', customerId, statementQuery],
    queryFn: () => fetchCustomerStatement(customerId, statementQuery),
  });
  // Yetkili bakiye backend'den (settle bunu esas alır); ledger toplamıyla
  // ıraksarsa bile borç kapatma doğru çalışsın.
  const { data: freshCustomer } = useQuery({
    queryKey: ['customers', 'one', customerId],
    queryFn: () => fetchCustomer(customerId),
  });
  const addMut = useMutation({
    mutationFn: () =>
      addCustomerLedgerEntry(customerId, {
        entryType,
        currency: entryCurrency,
        amount: Number(amount),
        occurredAt: date,
        description: desc || undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ledger', customerId] });
      qc.invalidateQueries({ queryKey: ['customers'] });
      qc.invalidateQueries({ queryKey: ['customers', 'one', customerId] });
      setAmount('');
      setDesc('');
      setDate(todayIso());
    },
  });

  // Yanlış girilen hareketi geri al (ödeme/indirim/manuel). Ödemeye bağlı
  // hareketlerde ödemenin kendisi de silinir → ödeme geçmişini de tazele.
  const [undoingId, setUndoingId] = useState<string | null>(null);
  const undoMut = useMutation({
    mutationFn: (entryId: string) =>
      deleteCustomerLedgerEntry(customerId, entryId),
    onSettled: () => setUndoingId(null),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ledger', customerId] });
      qc.invalidateQueries({ queryKey: ['customers'] });
      qc.invalidateQueries({ queryKey: ['customers', 'one', customerId] });
      qc.invalidateQueries({ queryKey: ['payments', customerId] });
      qc.invalidateQueries({ queryKey: ['cash-collections'] });
    },
  });

  async function undoEntry(entry: CustomerLedgerEntry) {
    const label = SOURCE_LABELS[entry.sourceType] ?? entry.sourceType;
    const extra =
      entry.sourceType === 'payment' && entry.sourceId
        ? ' Bu hareketin ödeme kaydı da silinir; borç kapatma indirimi varsa o da geri alınır.'
        : '';
    if (
      !(await confirmDialog({
        title: 'Hareket geri alınsın mı?',
        message: `${formatDate(isoDay(entry.occurredAt))} tarihli "${label}" hareketi (${formatMoney(
          entry.amount,
        )}) geri alınacak.${extra} Cari bakiyesi yeniden hesaplanır. Devam edilsin mi?`,
        confirmText: 'Geri al',
        danger: true,
      }))
    ) {
      return;
    }
    setUndoingId(entry.id);
    undoMut.mutate(entry.id);
  }

  // Hareketler backend'den kronolojik ve yürüyen bakiyesi hesaplanmış gelir.
  const computed = (statement?.entries ?? []).map((e) => ({
    ...e,
    running: Number(e.balanceAfter),
  }));
  const ledgerBalances = statement?.closing ?? balancesOf({ currentBalance: statement?.closingBalance ?? 0 });
  // Borç kapatma için backend'in cache'li bakiyesini esas al (settle onu kullanır);
  // henüz gelmemişse ledger toplamına düş.
  const balances = freshCustomer != null ? balancesOf(freshCustomer) : ledgerBalances;
  const { valueOf } = useMoney();
  // Yalnız gösterim: listelenen dönemin borç/ödeme toplamları.
  const periodDebit = periodTotal(computed, 'debit');
  const periodCredit = periodTotal(computed, 'credit');

  // #5 Borç kapatma: müşterinin ödediği tutarı (varsa) ve ödeme yöntemini gir.
  // Tahsil edilen tutar gerçek bir ödeme olarak kaydedilir (ödeme geçmişinde
  // görünür), kalan fark "İndirim" olarak ekstreye işlenir ve borç kapanır.
  // Hiç para almadan kapatmak için tutarı 0 (boş) bırakın → tamamı indirim.
  const [paid, setPaid] = useState('');
  // KDV'li tahsilat: borçtan yalnız KDV hariç kısım düşer, kalanı indirimdir.
  // Ana birim dolar da olsa tahsilat çoğunlukla TL yapılır: kutu TL ile açılır.
  const [settleCurrency, setSettleCurrency] = useState<string>(LEDGER_CURRENCY);
  const [settleVat, setSettleVat] = useState<number | undefined>(undefined);
  const [settleMethod, setSettleMethod] = useState<PaymentMethod>('cash');
  const [settleReceivedById, setSettleReceivedById] = useState('');
  const [settleBankAccountId, setSettleBankAccountId] = useState('');
  const [settleCardBusiness, setSettleCardBusiness] = useState('');
  const [settleDate, setSettleDate] = useState(today);
  const paidNum = Number(paid) || 0;
  const paidCredit = ledgerAmountOf(paidNum, settleVat);
  const split = usePaymentSplit({ credit: paidCredit, currency: settleCurrency, debts: balances, date: settleDate, customerId });
  const hasDebt = Object.values(balances).some((v) => v > 0);
  /** Kapanışta indirim yazılacak (kalan borç) ve fazla ödenen kısımlar, birim birim. */
  const discountLeft = Object.fromEntries(Object.entries(split.left).filter(([, v]) => v > 0));
  const overpaid = Object.fromEntries(Object.entries(split.left).filter(([c, v]) => v < 0 && v < Math.min(0, balances[c] ?? 0)).map(([c, v]) => [c, -v + Math.min(0, balances[c] ?? 0)]));
  // Çalışan/banka listeleri yalnız borç kapatma formunda tahsil edilen tutar
  // girilip ilgili yöntem seçilince gerekir (ekstre her açılışta istemez).
  const settleNeedsMethod = hasDebt && paidNum > 0;
  const { data: settleEmployees } = useStaff({
    enabled: settleNeedsMethod && settleMethod === 'cash',
  });
  const { data: settleBanks } = useBankAccounts({
    enabled: settleNeedsMethod && settleMethod === 'bank_transfer',
  });
  // Para giriliyorsa yöntem-özel alan zorunlu (ödeme formundaki gibi).
  const settleMethodReady =
    paidNum <= 0 ||
    (settleMethod === 'cash'
      ? !!settleReceivedById
      : settleMethod === 'bank_transfer'
        ? !!settleBankAccountId
        : true);
  const discountMut = useMutation({
    mutationFn: () =>
      settleCustomerDebt(customerId, {
        paidAmount: paidNum,
        expectedBalance: balances[LEDGER_CURRENCY] ?? 0,
        expectedOther: otherOf(balances),
        paymentDate: settleDate || undefined,
        ...(paidNum > 0
          ? {
              currency: settleCurrency,
              allocations: split.payload,
              vatRate: settleVat || undefined,
              method: settleMethod,
              receivedById:
                settleMethod === 'cash' ? settleReceivedById : undefined,
              bankAccountId:
                settleMethod === 'bank_transfer'
                  ? settleBankAccountId
                  : undefined,
              cardBusinessName:
                settleMethod === 'card'
                  ? settleCardBusiness || undefined
                  : undefined,
            }
          : {}),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ledger', customerId] });
      qc.invalidateQueries({ queryKey: ['customers'] });
      qc.invalidateQueries({ queryKey: ['customers', 'one', customerId] });
      qc.invalidateQueries({ queryKey: ['payments', customerId] });
      setPaid('');
      setSettleVat(undefined);
      setSettleDate(todayIso());
      setSettleReceivedById('');
      setSettleBankAccountId('');
      setSettleCardBusiness('');
    },
    // Borç bu arada değişmiş olabilir: ekran yeni bakiyeyi göstersin.
    onError: () => {
      qc.invalidateQueries({ queryKey: ['ledger', customerId] });
      qc.invalidateQueries({ queryKey: ['customers'] });
    },
  });

  // Dosya adı ASCII: Türkçe harfler sadeleşir (indirme adlarında sorun çıkmaz).
  const fileSlug = nameSlug(customerName) || customerId.slice(0, 8);

  // İndirme adı dönemi taşır (geçmiş uç tarih, bugün ucu tarih+saat).
  const exportName = (ext: 'pdf' | 'csv') =>
    statementFileName({
      slug: fileSlug,
      from: rangeFrom || undefined,
      to: rangeTo || undefined,
      lastSettledAt:
        statement?.scope === 'since-settlement' ? statement.lastSettledAt : null,
      firstEntryAt: statement?.hasEarlier ? null : statement?.entries[0]?.occurredAt ?? null,
      ext,
    });

  return (
    <div className="mt-3 space-y-3 rounded-xl border border-slate-200 p-3">
      {pdfOpen && (
        <PdfViewer
          title={`Cari ekstre · ${customerName}`}
          path={`/customers/${customerId}/statement.pdf${statementParams}`}
          filename={exportName('pdf')}
          fallbackPath={`/customers/${customerId}/statement/print${statementParams}`}
          onClose={() => setPdfOpen(false)}
        />
      )}
      {/* Dönem seçimi — çıktılar (CSV/PDF) da bu dönemi kullanır. */}
      <div className="flex flex-wrap items-end justify-between gap-2">
        <label className="block min-w-0 flex-1 sm:max-w-xs">
          <span className="label">Ekstre dönemi</span>
          <select
            className="input"
            value={isCustom ? 'custom' : scope}
            onChange={(e) => {
              const v = e.target.value;
              if (v === 'custom') {
                // Serbest aralığa geç: başlangıcı son kapatma tarihine kur.
                setCustomPicked(true);
                setRangeFrom(isoDay(statement?.lastSettledAt) ?? '');
                return;
              }
              setCustomPicked(false);
              setRangeFrom('');
              setRangeTo('');
              setScope(v as 'since-settlement' | 'all');
            }}
          >
            <option value="since-settlement">Son borç kapatmadan bugüne</option>
            <option value="all">Tüm hareketler</option>
            <option value="custom">Tarih aralığı seç…</option>
          </select>
        </label>
        <div className="flex gap-2">
          <button
            className="btn-secondary btn-sm"
            title="Ekstreyi CSV (Excel) olarak indir"
            onClick={() =>
              downloadFile(
                `/customers/${customerId}/statement.csv${statementParams}`,
                exportName('csv'),
              )
            }
          >
            ⬇ CSV
          </button>
          <button
            className="btn-secondary btn-sm"
            title="Ekstreyi PDF olarak göster — indirme ve yazdırma aynı pencerede"
            onClick={() => setPdfOpen(true)}
          >
            📄 PDF
          </button>
        </div>
      </div>
      {isCustom && (
        <DateRangeFilter
          value={{ from: rangeFrom || undefined, to: rangeTo || undefined }}
          onChange={(r) => {
            setRangeFrom(r.from ?? '');
            setRangeTo(r.to ?? '');
            // Aralık tamamen temizlenince varsayılan döneme dönülür.
            if (!r.from && !r.to) setCustomPicked(false);
          }}
          presets={['month', 'lastMonth', '30d', 'year']}
        />
      )}

      {/* Hangi dönemin gösterildiği açıkça yazılsın. */}
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-900/40">
        {statement?.scope === 'since-settlement' && statement.lastSettledAt ? (
          <>
            Borç en son <b>{formatDate(isoDay(statement.lastSettledAt))}</b> tarihinde
            kapanmış; o tarihten sonraki hareketler gösteriliyor.
          </>
        ) : statement?.scope === 'custom' ? (
          <>Seçilen tarih aralığındaki hareketler gösteriliyor.</>
        ) : (
          <>Tüm hareketler gösteriliyor.</>
        )}
        {statement?.hasEarlier
          ? ` Öncesinde ${statement.totalCount - statement.entries.length} hareket daha var (devir satırına bakın).`
          : ''}
      </p>
      {statementLoading && (
        <SkeletonLines rows={6} label="Ekstre yükleniyor…" />
      )}
      {/* Gün → teklif → malzeme türü → kalem; indirilen PDF/CSV aynı düzende. */}
      {statement && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex gap-1" role="group" aria-label="Ekstre görünümü">
            {(['lines', 'daily'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                className={`${view === v ? 'btn-primary' : 'btn-secondary'} btn-sm`}
                onClick={() => setView(v)}
              >
                {v === 'lines' ? 'Detaylı' : 'Basit (gün gün)'}
              </button>
            ))}
          </div>
          {view === 'lines' && (
            <select
              className="input !w-auto !py-1.5 text-sm"
              aria-label="Kalemlerde gösterilecek ayrıntı"
              value={detail ?? statement.detail ?? 'total'}
              onChange={(e) => setDetail(e.target.value as DocDetail)}
            >
              {(Object.keys(DOC_DETAIL_LABELS) as DocDetail[]).map((d) => (
                <option key={d} value={d}>
                  {DOC_DETAIL_LABELS[d]}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
      {statement && view === 'daily' && computed.length > 0 && (
        <StatementDaily rows={statement.daily ?? []} opening={statement.hasEarlier ? (statement.opening ?? balancesOf({ currentBalance: statement.openingBalance })) : undefined} />
      )}
      {statement && view === 'lines' && (
        <StatementView
          statement={statement}
          labels={SOURCE_LABELS}
          badges={SOURCE_BADGES}
          renderAction={
            showUndo
              ? (e) => {
                  const blocked = undoBlockReason(e, isShopAdmin);
                  return blocked ? (
                    <span className="text-slate-300" title={blocked}>
                      —
                    </span>
                  ) : (
                    <button
                      className="btn-danger-soft btn-sm"
                      title="Yanlış girilen bu hareketi geri al (sil)"
                      disabled={undoMut.isPending}
                      onClick={() => undoEntry(e)}
                    >
                      {undoingId === e.id ? '…' : 'Geri al'}
                    </button>
                  );
                }
              : undefined
          }
        />
      )}
      {!statementLoading && !computed.length && (
        <p className="py-4 text-center text-sm text-slate-400">
          {statement?.scope === 'since-settlement' && statement.hasEarlier
            ? 'Son borç kapatmadan bu yana hareket yok — borç kapalı.'
            : 'Hareket yok.'}
        </p>
      )}
      {computed.length > 0 && (
        <div className="grid grid-cols-3 gap-2 rounded-xl border-2 border-slate-200 px-3 py-2 text-sm dark:border-slate-700">
          <div>
            <div className="text-[11px] uppercase tracking-wide text-slate-500">Dönem borç</div>
            <div className="font-semibold tabular-nums text-red-600">{balancesText(periodDebit)}</div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wide text-slate-500">Dönem ödeme</div>
            <div className="font-semibold tabular-nums text-emerald-700">
              {balancesText(periodCredit)}
            </div>
          </div>
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wide text-slate-500">Son bakiye</div>
            <div className={`font-semibold tabular-nums ${balanceTone(valueOf(ledgerBalances))}`}>
              <BalanceText balances={ledgerBalances} className="text-right" />
            </div>
          </div>
        </div>
      )}
      {undoMut.isError && (
        <p className="text-xs text-red-600">
          {(undoMut.error as { response?: { data?: { message?: string } } })?.response?.data
            ?.message ?? 'Hareket geri alınamadı.'}
        </p>
      )}

      {statement?.pending && (
        <>
          {statement.pending.rows.length > 0 && (
            <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" checked={showPending} onChange={(e) => setShowPending(e.target.checked)} />
              Bekleyen işleri göster (PDF ve CSV'de de)
            </label>
          )}
          {showPending && <PendingJobsCard pending={statement.pending} balances={balances} compact={view === 'daily'} />}
        </>
      )}
      <DiscountPanel customerId={customerId} balances={balances} onOpenStatement={() => setPdfOpen(true)} openSignal={command?.name === 'discount' ? command.n : 0} />

      {/* Geçmiş tarihli borç/ödeme ekle */}
      <div className="space-y-2 border-t border-slate-200 pt-3">
        <h4 className="text-sm font-semibold">Hareket ekle</h4>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-[auto_8rem_6rem_auto_1fr_auto] sm:items-end">
          <label className="block min-w-0">
            <span className="label">Tür</span>
            <select
              className="input"
              value={entryType}
              onChange={(e) => setEntryType(e.target.value as 'debit' | 'credit')}
            >
              <option value="debit">Borç ekle</option>
              <option value="credit">Ödeme/alacak ekle</option>
            </select>
          </label>
          <label className="block min-w-0">
            <span className="label">Tutar</span>
            <NumberInput
              money
              className="input"
              inputMode="decimal"
              min={0}
              placeholder="0,00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          <label className="block min-w-0">
            <span className="label">Birim</span>
            <CurrencySelect value={entryCurrency} onChange={setEntryCurrency} label="Hareketin para birimi" />
          </label>
          <label className="block min-w-0">
            <span className="label">Tarih</span>
            <input
              className="input"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label className="block min-w-0">
            <span className="label">Açıklama</span>
            <input
              className="input"
              placeholder="örn. nakit / havale ABC Banka"
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
            />
          </label>
          <button
            className="btn-primary col-span-2 sm:col-span-1"
            disabled={!amount || Number(amount) <= 0 || addMut.isPending}
            onClick={() => addMut.mutate()}
          >
            Ekle
          </button>
        </div>
      </div>

      {/* #5 Borcu kapat: tahsil edilen tutarı ve yöntemini gir; kalan fark
          "İndirim" olur. Hiç para almadan kapatmak için tutarı boş/0 bırakın. */}
      {hasDebt && (
        <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/50 p-3 dark:border-amber-900/50 dark:bg-amber-950/20">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h4 className="text-sm font-semibold text-amber-800 dark:text-amber-300">
              Borç kapatma
            </h4>
            <span className="text-sm text-slate-600">
              Güncel borç:{' '}
              <span className="font-bold text-red-600"><BalanceText balances={balances} className="text-right" /></span>
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:items-end">
            <div className="min-w-0">
              <label className="label" htmlFor={`settle-paid-${customerId}`}>
                Tahsil edilen (0 = para yok)
              </label>
              <div className="flex gap-2">
                <NumberInput
                  money
                  id={`settle-paid-${customerId}`}
                  className="input min-w-0"
                  inputMode="decimal"
                  min={0}
                  placeholder="0,00"
                  value={paid}
                  onChange={(e) => setPaid(e.target.value)}
                />
                <CurrencySelect className="input !w-24 shrink-0" value={settleCurrency} onChange={setSettleCurrency} label="Alınan paranın birimi" />
                <button
                  className="btn-secondary shrink-0"
                  title="Kalan borcun tamamını tahsilat olarak yaz (indirim yok)"
                  disabled={split.fullDebt == null}
                  onClick={() => setPaid(String(settleVat ? priceWithVat(split.fullDebt ?? 0, settleVat) : split.fullDebt))}
                >
                  Tümü
                </button>
              </div>
            </div>
            <label className="block min-w-0">
              <span className="label">Tarih</span>
              <input
                className="input"
                type="date"
                value={settleDate}
                onChange={(e) => setSettleDate(e.target.value)}
              />
            </label>
            <div className="flex min-h-[44px] items-center text-sm text-slate-600">
              İndirim olarak yazılacak:&nbsp;
              <span className="font-bold text-amber-600">
                {balancesText(discountLeft, settleCurrency)}
              </span>
            </div>
          </div>
          <VatIncludedField amount={paidNum} rate={settleVat} onChange={setSettleVat} currency={settleCurrency} />
          <PaymentSplitPanel split={split} debts={balances} currency={settleCurrency} credit={paidCredit} />
          {Object.keys(overpaid).length > 0 && (
            <p className="rounded-lg bg-white/70 px-3 py-2 text-xs font-medium text-amber-800 dark:bg-slate-900/40 dark:text-amber-200">
              Not: Fazla ödenen{' '}
              {balancesText(overpaid)} alacak olarak
              görünmeyecek, bakiye sıfır olacak.
            </p>
          )}

          {/* Para giriliyorsa ödeme yöntemi (ödeme formundaki gibi). */}
          {paidNum > 0 && (
            <div className="space-y-2">
              <div
                ref={slideTabs}
                className="grid grid-cols-3 gap-2"
                role="group"
                aria-label="Ödeme yöntemi"
              >
                {METHOD_OPTIONS.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    aria-pressed={settleMethod === m.value}
                    className={`btn btn-sm border px-2 ${
                      settleMethod === m.value
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                    }`}
                    onClick={() => setSettleMethod(m.value)}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              {settleMethod === 'cash' && (
                <select
                  className="input"
                  value={settleReceivedById}
                  onChange={(e) => setSettleReceivedById(e.target.value)}
                  aria-label="Parayı alan çalışan"
                >
                  <option value="">Parayı alan çalışan…</option>
                  {settleEmployees?.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName}
                    </option>
                  ))}
                </select>
              )}
              {settleMethod === 'bank_transfer' && (
                <select
                  className="input"
                  value={settleBankAccountId}
                  onChange={(e) => setSettleBankAccountId(e.target.value)}
                  aria-label="Banka hesabı"
                >
                  <option value="">Banka hesabı…</option>
                  {settleBanks?.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.bankName}
                      {b.iban ? ` · ${b.iban}` : ''}
                    </option>
                  ))}
                </select>
              )}
              {settleMethod === 'card' && (
                <input
                  className="input"
                  placeholder="İşletme / POS adı"
                  value={settleCardBusiness}
                  onChange={(e) => setSettleCardBusiness(e.target.value)}
                />
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              className="btn bg-amber-600 text-white hover:bg-amber-700"
              disabled={!settleMethodReady || !split.valid || discountMut.isPending}
              onClick={async () => {
                if (
                  paidNum <= 0 &&
                  !(await confirmDialog({
                    message: `Hiç para alınmadan ${balancesText(discountLeft)} borç kapatılacak (tamamı indirim). Devam edilsin mi?`,
                    confirmText: 'Borcu kapat',
                    danger: true,
                  }))
                ) {
                  return;
                }
                discountMut.mutate();
              }}
            >
              {paidNum > 0 ? 'Borcu kapat (tahsilatla)' : 'Borcu kapat (para almadan)'}
            </button>
            {paidNum <= 0 && (
              <span className="text-xs text-slate-500">
                Tutar 0 → gerçek ödeme oluşmaz, borç indirimle kapanır.
              </span>
            )}
            {paidNum > 0 && !settleMethodReady && (
              <span className="text-xs text-amber-700">
                {settleMethod === 'cash'
                  ? 'Parayı alan çalışanı seçin.'
                  : 'Banka hesabını seçin.'}
              </span>
            )}
          </div>
          {discountMut.isError && (
            <p className="text-xs text-red-600">
              {(discountMut.error as { response?: { data?: { message?: string } } })
                ?.response?.data?.message ?? 'İşlem başarısız.'}
            </p>
          )}
        </div>
      )}
      <p className="text-xs text-slate-400">{DOC_DISCLAIMER}</p>
    </div>
  );
}
