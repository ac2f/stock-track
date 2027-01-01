import { FormatInput } from '../../components/ui/FormatInput';
import { formatIban, isValidIban } from '../../lib/textFormat';
import { slideTabs } from '../../components/motion/slideTabs';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { fetchCustomer } from '../../api/customers.api';
import { CustomerPicker } from '../../components/CustomerPicker';
import { Can } from '../../components/Can';
import { confirmDialog } from '../../components/ConfirmDialog';
import { DiscountPanel } from '../customers/DiscountPanel';
import { PageHeader } from '../../components/ui/PageHeader';
import { PAYMENT_NOTE_HINT } from '../../lib/disclaimer';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingBlock } from '../../components/ui/Loading';
import { Filters } from '../../components/ui/Filters';
import { DateRangeFilter } from '../../components/ui/DateRangeFilter';
import { useUrlParam } from '../../hooks/useUrlParam';
import { formatDate, formatMoney, formatNumber, isoDay, todayIso } from '../../lib/format';
import { apiErrorMessage, toast } from '../../lib/toast';
import { type StaffMember } from '../../api/shops.api';
import { createBankAccount, deleteBankAccount } from '../../api/bank-accounts.api';
import { useBankAccounts, useStaff } from '../../hooks/useReferenceData';
import { usePageSize } from '../../hooks/usePageSize';
import { Pagination } from '../../components/Pagination';
import {
  convertLegacyDebtClosing,
  createPayment,
  deletePayment,
  fetchCashCollections,
  fetchLegacyDebtClosings,
  fetchPayments,
  queryPayments,
  settleEmployeeCash,
  updatePayment,
  type ConvertLegacyDebtCloseInput,
  type CreatePaymentInput,
  type UpdatePaymentInput,
} from '../../api/payments.api';
import { useAuth } from '../../context/AuthContext';
import type { BankAccount, Customer, Payment, PaymentMethod } from '../../types';
import { priceWithVat } from '../../lib/vatCalc';
import { ledgerAmountOf, VatIncludedField } from './VatIncludedField';
import { BalanceText, CurrencySelect } from '../../components/Money';
import { useMoney } from '../../hooks/useMoney';
import { balancesOf, balancesText, LEDGER_CURRENCY, otherOf, type Balances } from '../../lib/money';
import { PaymentSplitPanel, usePaymentSplit } from './PaymentSplit';
import { NumberInput } from '../../components/ui/NumberInput';
import { changedFields } from '../../lib/changedFields';

/**
 * Bir ödeme, kaydından sonra en fazla bu kadar gün düzenlenebilir/silinebilir.
 * İşletme yöneticisi bu pencereyle sınırlı değildir — yanlışlıkla girilmiş bir
 * tahsilat sonradan fark edilse de geri alınabilsin (backend de aynı kuralda).
 */
const EDIT_WINDOW_DAYS = 3;

function isEditable(p: Payment, isAdmin: boolean): boolean {
  if (isAdmin) return true;
  if (!p.createdAt) return false;
  const ageMs = Date.now() - new Date(p.createdAt).getTime();
  return ageMs <= EDIT_WINDOW_DAYS * 24 * 60 * 60 * 1000;
}

const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Nakit',
  bank_transfer: 'Havale/EFT',
  card: 'Kart',
};

const METHOD_ICONS: Record<PaymentMethod, string> = {
  cash: '💵',
  bank_transfer: '🏦',
  card: '💳',
};

const METHODS: PaymentMethod[] = ['cash', 'bank_transfer', 'card'];

function todayISO(): string {
  return todayIso();
}

/** Bakiye rengi: borç kırmızı, alacak yeşil, sıfır soluk. */
function balanceTone(balance: number): string {
  if (balance > 0) return 'text-red-600';
  if (balance < 0) return 'text-emerald-600';
  return 'text-slate-400';
}

const EMPTY: CreatePaymentInput = {
  amount: 0,
  method: 'cash',
  direction: 'incoming',
  paymentDate: todayISO(),
};

/**
 * Ödeme yöntemi seçimi: büyük, dokunmaya uygun bölmeli düğmeler
 * (değerler eski <select> ile aynı: cash / bank_transfer / card).
 */
function MethodSegment({
  value,
  onChange,
  compact = false,
}: {
  value?: PaymentMethod;
  onChange: (m: PaymentMethod) => void;
  compact?: boolean;
}) {
  return (
    <div ref={slideTabs} className="grid grid-cols-3 gap-2" role="group" aria-label="Ödeme yöntemi">
      {METHODS.map((m) => {
        const active = value === m;
        return (
          <button
            key={m}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(m)}
            className={`btn border px-2 ${
              compact ? 'btn-sm' : 'min-h-[56px] flex-col gap-0.5 sm:flex-row sm:gap-1.5'
            } ${
              active
                ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            {!compact && (
              <span className="text-lg leading-none" aria-hidden>
                {METHOD_ICONS[m]}
              </span>
            )}
            <span>{METHOD_LABELS[m]}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Adım başlığı: numaralı daire (tamamlanınca ✓) + başlık. */
function StepTitle({
  n,
  title,
  hint,
  done,
}: {
  n: number;
  title: string;
  hint?: ReactNode;
  done?: boolean;
}) {
  return (
    <div className="flex items-start gap-3">
      <span
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white ${
          done ? 'bg-emerald-600' : 'bg-blue-600'
        }`}
        aria-hidden
      >
        {done ? '✓' : n}
      </span>
      <div className="min-w-0">
        <h2 className="font-semibold leading-7">
          <span className="sr-only">Adım {n}: </span>
          {title}
        </h2>
        {hint && <p className="text-xs text-slate-500">{hint}</p>}
      </div>
    </div>
  );
}

/** Müşteri ödemeleri (tahsilat/ödeme) girişi ve sorgulanabilir geçmişi. */
export function PaymentsPage() {
  const qc = useQueryClient();
  const { can, isShopAdmin } = useAuth();
  const [customerId, setCustomerId] = useState('');
  const [form, setForm] = useState<CreatePaymentInput>(() => ({ ...EMPTY, paymentDate: todayISO() }));
  // Bakiyesi bu ekrandaki kayıtla yenilenen müşteri ("son kayıttan sonra" işareti).
  const [savedFor, setSavedFor] = useState('');
  // Bağlantıyla seçilen müşteri seçicide adıyla görünsün diye seçici yeniden
  // kurulur (key) ve adı initialName olarak verilir.
  const [picker, setPicker] = useState<{ key: number; name?: string }>({ key: 0 });
  // Geçmiş filtreleri ve sayfalama — sunucuda uygulanır (müşterinin bütün
  // ödemeleri indirilip tarayıcıda süzülmez).
  const [histFrom, setHistFrom] = useState('');
  const [histTo, setHistTo] = useState('');
  const [histMethod, setHistMethod] = useState<'' | PaymentMethod>('');
  const [histPageSize, setHistPageSize] = usePageSize('payments-history', 20);
  // Müşteri/süzgeç/sayfa boyu değişince 1. sayfaya dönülür (aynı çizimde —
  // eski sayfa numarasıyla gereksiz bir istek gitmez).
  const histSig = JSON.stringify([customerId, histFrom, histTo, histMethod, histPageSize]);
  const [pageState, setPageState] = useState({ sig: histSig, page: 1 });
  const histPage = pageState.sig === histSig ? pageState.page : 1;
  const setHistPage = (page: number) => setPageState({ sig: histSig, page });

  // Çalışan ve banka hesabı listeleri tahsilat formunun parçasıdır: sayfa
  // açılınca istenir (küçük, 5 dk önbellekli). Müşteri seçimine bağlanınca
  // çevrimiçiyken form hiç açılmadıysa liste cihaza inmiyor, çevrimdışı
  // tahsilatta "teslim alan" seçilemiyordu.
  const { data: employees } = useStaff();
  const { data: banks } = useBankAccounts();
  const histFilters = {
    from: histFrom || undefined,
    to: histTo || undefined,
    method: histMethod || undefined,
    page: histPage,
    limit: histPageSize,
  };
  const { data: paymentsPage, isLoading: paymentsLoading } = useQuery({
    queryKey: ['payments', customerId, histFilters],
    queryFn: () => fetchPayments(customerId, histFilters),
    enabled: !!customerId,
    // Aynı müşteride süzgeç/sayfa değişirken önceki liste kalır; başka müşteriye
    // geçince eski müşterinin ödemeleri gösterilmez.
    placeholderData: (prev, prevQuery) =>
      prevQuery?.queryKey[1] === customerId ? prev : undefined,
  });
  const filteredPayments = paymentsPage?.items ?? [];
  // Seçilen müşterinin güncel bakiyesi (tek kayıt sorgusu).
  const { data: selectedCustomer } = useQuery({
    queryKey: ['customers', 'one', customerId],
    queryFn: () => fetchCustomer(customerId),
    enabled: !!customerId,
  });
  const { valueOf } = useMoney();
  const balances = useMemo(() => (selectedCustomer ? balancesOf(selectedCustomer) : null), [selectedCustomer]);
  /** Bütün birimlerin TRY değeri: yalnız borç/alacak ayrımı ve renk için. */
  const displayBalance = balances ? valueOf(balances) : null;
  const hasDebt = !!balances && Object.values(balances).some((v) => v > 0);
  // #6 Anlık bakiye: kaydın döndürdüğü bakiye o müşterinin kendi kaydına yazılır. Ayrı tutulsaydı kayıt sürerken
  // seçilen başka müşterinin altında görünür, sonraki değişiklikleri de örterdi.
  const applyBalance = (id: string, balance?: number, all?: Record<string, number>) => {
    if (typeof balance !== 'number') return;
    qc.setQueryData<Customer>(['customers', 'one', id], (c) => c && { ...c, currentBalance: balance, ...(all ? { otherBalances: otherOf(all) } : {}) });
    setSavedFor(id);
  };

  // Seçicide müşteri seçildiğinde (ya da seçim kaldırıldığında) izlenen yol.
  const pickCustomer = (id: string) => {
    setCustomerId(id);
    setSavedFor('');
    // Önceki müşterinin hata yazısı yenisinin altında kalmasın.
    if (!createMut.isPending) createMut.reset();
  };

  // Hızlı aramadan (Ctrl+K › Tahsilat) gelen ?customer=<id>: müşteriyi çekip
  // aramada seçilmiş gibi aynı duruma getir.
  useUrlParam('customer', (id) => {
    qc.fetchQuery({ queryKey: ['customers', 'one', id], queryFn: () => fetchCustomer(id) })
      .then((c) => {
        pickCustomer(c.id);
        setPicker((p) => ({ key: p.key + 1, name: c.name }));
      })
      .catch(() => toast.error('Müşteri bulunamadı', 'Lütfen aramadan seçin.'));
  });

  const createMut = useMutation({
    mutationFn: ({ customerId: id, input }: { customerId: string; input: CreatePaymentInput }) => createPayment(id, input),
    onSuccess: (res, { customerId: id }) => {
      applyBalance(id, res.currentBalance, res.balances);
      qc.invalidateQueries({ queryKey: ['payments', id] });
      qc.invalidateQueries({ queryKey: ['customers'] });
      // Aynı sayfadaki çalışan kasası ve müşterinin ekstresi de bu tahsilatı içerir.
      qc.invalidateQueries({ queryKey: ['cash-collections'] });
      qc.invalidateQueries({ queryKey: ['payments-detail'] });
      qc.invalidateQueries({ queryKey: ['ledger', id] });
      // Kayıt sürerken başka müşteri seçildiyse onun için yazılanlar silinmez.
      if (id === customerId) setForm({ ...EMPTY, paymentDate: todayISO() });
    },
    // Borç bu arada değişmiş olabilir: ekran yeni bakiyeyi göstersin.
    onError: () => qc.invalidateQueries({ queryKey: ['customers'] }),
  });

  // KDV'li tahsilatta bakiyeden yalnız KDV hariç kısım düşer (kapatma tahminleri buna göre).
  const creditAmount = ledgerAmountOf(form.amount, form.vatRate);
  const payCurrency = form.currency ?? LEDGER_CURRENCY;
  // Müşteriye ödemede kapanan, onun alacağıdır: işaret çevrilir.
  const debts = useMemo<Balances>(
    () => (form.direction === 'outgoing' ? Object.fromEntries(Object.entries(balances ?? {}).map(([c, v]) => [c, -v])) : (balances ?? {})),
    [balances, form.direction],
  );
  const split = usePaymentSplit({ credit: creditAmount, currency: payCurrency, debts, date: form.paymentDate, customerId });
  const fullDebtAmount = split.fullDebt != null && form.vatRate ? priceWithVat(split.fullDebt, form.vatRate) : split.fullDebt;
  const discountLeft = Object.fromEntries(Object.entries(split.left).filter(([, v]) => v > 0));
  const overpaid = Object.fromEntries(Object.entries(split.left).filter(([c, v]) => v < Math.min(0, debts[c] ?? 0)).map(([c, v]) => [c, Math.min(0, debts[c] ?? 0) - v]));

  const canSubmit =
    customerId &&
    form.amount > 0 &&
    split.valid &&
    (form.method !== 'cash' || form.receivedById) &&
    (form.method !== 'bank_transfer' || form.bankAccountId) &&
    !createMut.isPending;

  // Kaydet düğmesinin neden pasif olduğunu söyle (canSubmit ile aynı koşullar).
  const missing = !(form.amount > 0)
    ? 'Tutarı girin.'
    : form.method === 'cash' && !form.receivedById
      ? 'Parayı teslim alan çalışanı seçin.'
      : form.method === 'bank_transfer' && !form.bankAccountId
        ? 'Banka hesabını seçin.'
        : null;


  const histActive = (histFrom || histTo ? 1 : 0) + (histMethod ? 1 : 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Ödemeler / Tahsilat"
        icon="💰"
        subtitle={`1) Müşteriyi seçin, 2) tutarı, yöntemi ve parayı alan çalışanı girip kaydedin. ${PAYMENT_NOTE_HINT}`}
      />

      {/* #4/#5 Çalışan kasası — dükkân yöneticisi (ödeme yazma izniyle) */}
      {isShopAdmin && can('payments', 'write') && <CashCollectionsPanel />}

      {/* Uyumluluk: eski "borç kapatma" hareketlerini ödemeye çevirme */}
      {isShopAdmin && can('payments', 'write') && <LegacyDebtClosePanel />}

      {/* Adım 1 — #1 Müşteri arama: teklislerdeki gibi klavye destekli seçici. */}
      <section className="card space-y-3">
        <StepTitle
          n={1}
          title="Müşteri seçin"
          hint="Ad, firma ya da telefonla arayın; ↑/↓ ile gezip Enter ile seçin."
          done={!!customerId}
        />
        {/* <label> değil <div>: seçiliyken ada tıklamak "değiştir"i tetiklemesin. */}
        <div>
          <span className="label">Müşteri ara (ad / firma / telefon)</span>
          <CustomerPicker
            key={picker.key}
            initialName={picker.name}
            placeholder="Müşteri arayın… (↑/↓ + Enter ile seçin)"
            onChange={(id) => pickCustomer(id)}
          />
        </div>
        {customerId && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-900/40">
            <div className="min-w-0">
              <div className="text-xs text-slate-500">
                Güncel bakiye
                {savedFor === customerId && (
                  <span className="badge ml-2 bg-emerald-100 text-emerald-800">✓ son kayıttan sonra</span>
                )}
              </div>
              {displayBalance != null ? (
                <div className={`text-2xl font-bold leading-tight ${balanceTone(displayBalance)}`}>
                  <BalanceText balances={balances!} />
                </div>
              ) : (
                <div className="skeleton mt-1 h-7 w-32" />
              )}
              {displayBalance != null && (
                <div className="text-xs text-slate-500">
                  {displayBalance > 0
                    ? 'Müşterinin borcu'
                    : displayBalance < 0
                      ? 'Müşterinin alacağı'
                      : 'Borcu yok'}
                </div>
              )}
            </div>
            {selectedCustomer && (
              <Can module="customers">
                <Link
                  className="btn-secondary btn-sm"
                  to={`/customers?q=${encodeURIComponent(selectedCustomer.name)}&open=${customerId}`}
                  title="Müşterinin cari ekstresini aç"
                >
                  📄 Ekstre
                </Link>
              </Can>
            )}
          </div>
        )}
        {balances && <DiscountPanel key={customerId} customerId={customerId} balances={balances} />}
      </section>

      {/* Adım 2 — tutar, yöntem ve çalışan */}
      {customerId ? (
        <section className="card space-y-4">
          <StepTitle n={2} title="Tutar, yöntem ve çalışan" />
          {createMut.error && createMut.variables?.customerId === customerId && (
            <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700">
              {(createMut.error as { response?: { data?: { message?: string } } })?.response?.data
                ?.message ?? 'Ödeme kaydedilemedi.'}
            </p>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block min-w-0">
              {/* #2 Daha anlaşılır yön etiketleri */}
              <span className="label">İşlem yönü</span>
              <select
                className="input"
                value={form.direction}
                onChange={(e) =>
                  setForm({
                    ...form,
                    direction: e.target.value as 'incoming' | 'outgoing',
                    vatRate: e.target.value === 'incoming' ? form.vatRate : undefined,
                  })
                }
              >
                <option value="incoming">Para girişi — müşteriden tahsilat (borç azalır)</option>
                <option value="outgoing">Para çıkışı — müşteriye/sahibe ödeme (alacak azalır)</option>
              </select>
            </label>
            <div className="min-w-0">
              <div className="grid grid-cols-[1fr_6rem] items-end gap-2">
              <label className="block">
                <span className="label">
                  Tutar <span className="text-red-600">*</span>
                </span>
                <NumberInput
                  money
                  className="input text-lg font-semibold md:text-base"
                  inputMode="decimal"
                  min={0}
                  placeholder="0,00"
                  autoFocus
                  value={form.amount || ''}
                  onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })}
                />
              </label>
                <CurrencySelect value={payCurrency} onChange={(currency) => setForm({ ...form, currency })} label="Alınan paranın birimi" />
              </div>
              {/* Tek dokunuşla borcun tamamını yaz. */}
              {form.direction === 'incoming' && hasDebt && !!fullDebtAmount && (
                <button
                  type="button"
                  className="mt-1 text-xs font-medium text-blue-600 hover:underline relative before:absolute before:-inset-x-2 before:-inset-y-1 before:content-['']"
                  onClick={() => setForm({ ...form, amount: fullDebtAmount })}
                >
                  Borcun tamamı: {formatMoney(fullDebtAmount, payCurrency)}
                  {form.vatRate ? " (KDV'li)" : ''}
                </button>
              )}
              {form.direction === 'incoming' && (
                <VatIncludedField
                  amount={form.amount}
                  rate={form.vatRate}
                  currency={payCurrency}
                  onChange={(vatRate) => setForm({ ...form, vatRate })}
                />
              )}
            </div>
          </div>

          <PaymentSplitPanel split={split} debts={debts} currency={payCurrency} credit={creditAmount} />

          <div>
            <span className="label">Ödeme yöntemi</span>
            <MethodSegment
              value={form.method}
              onChange={(m) =>
                setForm({
                  ...form,
                  method: m,
                  receivedById: undefined,
                  bankAccountId: undefined,
                  cardBusinessName: undefined,
                })
              }
            />
          </div>

          {form.method === 'cash' && (
            <label className="block">
              <span className="label">
                Parayı teslim alan çalışan <span className="text-red-600">*</span>
              </span>
              <select
                className="input"
                value={form.receivedById ?? ''}
                onChange={(e) => setForm({ ...form, receivedById: e.target.value || undefined })}
              >
                <option value="">Çalışan seçin…</option>
                {employees?.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.fullName}
                  </option>
                ))}
              </select>
            </label>
          )}
          {form.method === 'bank_transfer' && (
            <div className="space-y-2">
              <label className="block">
                <span className="label">
                  Banka hesabı <span className="text-red-600">*</span>
                </span>
                <select
                  className="input"
                  value={form.bankAccountId ?? ''}
                  onChange={(e) => setForm({ ...form, bankAccountId: e.target.value || undefined })}
                >
                  <option value="">Hesap seçin…</option>
                  {banks?.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.bankName}
                      {b.iban ? ` · ${b.iban}` : ''}
                    </option>
                  ))}
                </select>
              </label>
              <BankAccountManager />
            </div>
          )}
          {form.method === 'card' && (
            <label className="block">
              <span className="label">İşletme / POS adı (kartın geçtiği yer)</span>
              <input
                className="input"
                value={form.cardBusinessName ?? ''}
                onChange={(e) => setForm({ ...form, cardBusinessName: e.target.value || undefined })}
                placeholder="örn. Bizim işletme / X Market POS"
              />
            </label>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block min-w-0">
              <span className="label">Tarih</span>
              <input
                className="input"
                type="date"
                value={form.paymentDate ?? ''}
                onChange={(e) => setForm({ ...form, paymentDate: e.target.value || undefined })}
              />
            </label>
            <label className="block min-w-0">
              <span className="label">Referans / Not</span>
              <input
                className="input"
                value={form.note ?? ''}
                onChange={(e) => setForm({ ...form, note: e.target.value || undefined })}
              />
            </label>
          </div>

          {/* "Borç kapa": tahsilattan sonra kalan borç indirimle sıfırlanır. */}
          {form.direction === 'incoming' && (
            <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm dark:border-amber-900/50 dark:bg-amber-950/20">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={!!form.closeDebt}
                onChange={(e) => setForm({ ...form, closeDebt: e.target.checked })}
              />
              <span>
                <span className="font-medium text-amber-700 dark:text-amber-300">Borç kapa</span>
                <span className="block text-xs text-slate-500">
                  Bu tahsilattan sonra kalan borç varsa, kalan fark <b>indirim</b>{' '}
                  olarak yazılıp cari borcu sıfırlanır.
                  {balances && form.amount > 0 && Object.keys(discountLeft).length > 0 ? ` Tahmini indirim: ${balancesText(discountLeft)}` : ''}
                </span>
                {balances && form.closeDebt && Object.keys(overpaid).length > 0 && (
                  <span className="mt-1 block rounded-lg bg-white/70 px-2 py-1 text-xs font-medium text-amber-800 dark:bg-slate-900/40 dark:text-amber-200">
                    Not: Fazla ödenen{' '}
                    {balancesText(overpaid)}{' '}
                    alacak olarak görünmeyecek, bakiye sıfır olacak.
                  </span>
                )}
              </span>
            </label>
          )}

          <div className="flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-slate-500" aria-live="polite">
              {missing ? (
                <span className="text-amber-700">{missing}</span>
              ) : (
                <>
                  <b className="text-slate-800">{formatMoney(form.amount, payCurrency)}</b>{' '}
                  {form.direction === 'incoming' ? 'tahsil edilecek' : 'ödenecek'} ·{' '}
                  {METHOD_LABELS[form.method]}
                  {form.vatRate ? (
                    <>
                      {' '}
                      · bakiyeden <b className="text-slate-800">{formatMoney(creditAmount, payCurrency)}</b> düşecek
                    </>
                  ) : null}
                </>
              )}
            </p>
            <button
              className="btn-primary w-full sm:w-auto sm:px-6"
              disabled={!canSubmit}
              onClick={() =>
                createMut.mutate({
                  customerId,
                  input: {
                    ...form,
                    currency: payCurrency,
                    allocations: split.payload,
                    ...(form.closeDebt && balances ? { expectedBalance: balances[LEDGER_CURRENCY] ?? 0, expectedOther: otherOf(balances) } : {}),
                  },
                })
              }
            >
              {form.closeDebt ? 'Tahsil Et ve Borcu Kapat' : 'Ödemeyi Kaydet'}
            </button>
          </div>
        </section>
      ) : (
        <section className="card opacity-70">
          <StepTitle
            n={2}
            title="Tutar, yöntem ve çalışan"
            hint="Önce yukarıdan müşteri seçin."
          />
        </section>
      )}

      {customerId && (
        <section className="space-y-2">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            Ödeme geçmişi
            {paymentsPage && (
              <span className="badge bg-slate-100 text-slate-600">{paymentsPage.meta?.total ?? filteredPayments.length}</span>
            )}
          </h2>
          {/* #6 Geçmiş filtreleri */}
          <Filters
            activeCount={histActive}
            onClear={() => {
              setHistFrom('');
              setHistTo('');
              setHistMethod('');
            }}
          >
            <DateRangeFilter
              value={{ from: histFrom || undefined, to: histTo || undefined }}
              onChange={(r) => {
                setHistFrom(r.from ?? '');
                setHistTo(r.to ?? '');
              }}
            />
            <label className="block sm:max-w-xs">
              <span className="label">Yöntem</span>
              <select
                className="input"
                value={histMethod}
                onChange={(e) => setHistMethod(e.target.value as '' | PaymentMethod)}
              >
                <option value="">Tümü</option>
                <option value="cash">Nakit</option>
                <option value="bank_transfer">Havale/EFT</option>
                <option value="card">Kart</option>
              </select>
            </label>
          </Filters>
          {paymentsLoading ? (
            <LoadingBlock rows={2} />
          ) : (
            <>
              {filteredPayments.map((p) => (
                <PaymentRow
                  key={p.id}
                  customerId={customerId}
                  payment={p}
                  employees={employees}
                  banks={banks}
                  onChanged={(bal) => applyBalance(p.customerId, bal)}
                />
              ))}
              {!filteredPayments.length && (
                <EmptyState
                  compact
                  icon="🧾"
                  title="Kayıt yok."
                  hint={
                    histActive
                      ? 'Seçilen filtrelere uyan ödeme yok; filtreleri temizleyin.'
                      : 'Bu müşteri için henüz ödeme girilmemiş. İlk tahsilatı yukarıdan kaydedin.'
                  }
                />
              )}
              {paymentsPage?.meta && paymentsPage.meta.total > 0 && (
                <Pagination
                  page={paymentsPage.meta.page}
                  pageCount={paymentsPage.meta.pageCount}
                  total={paymentsPage.meta.total}
                  pageSize={histPageSize}
                  onPage={setHistPage}
                  onPageSize={setHistPageSize}
                />
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}

/**
 * #4/#5 Çalışan kasası: her çalışanın üzerindeki tahsil edilmemiş nakit toplamı.
 * "Tahsil ettim" ile o çalışanın nakdi toplu kapatılır ve bir daha listede çıkmaz.
 */
function CashCollectionsPanel() {
  const qc = useQueryClient();
  const [detailFor, setDetailFor] = useState<string | null>(null);

  const { data: collections, isError } = useQuery({
    queryKey: ['cash-collections'],
    queryFn: fetchCashCollections,
  });
  const { data: detail } = useQuery({
    queryKey: ['payments-detail', detailFor],
    queryFn: () => queryPayments({ receivedById: detailFor!, method: 'cash', settled: false }),
    enabled: !!detailFor,
  });

  const settleMut = useMutation({
    mutationFn: (c: { employeeId: string; count: number; total: number }) =>
      settleEmployeeCash(c.employeeId, { count: c.count, total: c.total }),
    onSuccess: () => setDetailFor(null),
    onError: (e) => toast.error('Nakit kapatılmadı', apiErrorMessage(e)),
    // Tutar arada değiştiyse de güncel hâli görünsün.
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['cash-collections'] });
      qc.invalidateQueries({ queryKey: ['payments-detail'] });
    },
  });

  if (isError && !collections) {
    return <p className="card py-3 text-sm text-red-700 dark:text-red-300">⚠️ Çalışanların üzerindeki nakit yüklenemedi.</p>;
  }
  if (!collections) return null;
  if (!collections.length) {
    return (
      <div className="card flex items-center gap-2 py-3 text-sm text-slate-500">
        <span aria-hidden>✅</span> Çalışanlar üzerinde tahsil edilmemiş nakit yok.
      </div>
    );
  }

  return (
    <div className="card space-y-2">
      <h2 className="font-semibold">Çalışan kasası — tahsil edilmemiş nakit</h2>
      {collections.map((c) => (
        <div key={c.employeeId} className="space-y-2 border-t border-slate-100 pt-2 first:border-0 first:pt-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="font-medium">{c.employeeName}</div>
              <div className="text-xs text-slate-500">{c.count} tahsilat</div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-lg font-bold text-amber-700">{balancesText(c.totals ?? { TRY: c.total })}</span>
              <button
                className="btn-secondary btn-sm"
                aria-expanded={detailFor === c.employeeId}
                onClick={() => setDetailFor(detailFor === c.employeeId ? null : c.employeeId)}
              >
                {detailFor === c.employeeId ? 'Gizle' : 'Detay'}
              </button>
              <button
                className="btn-success btn-sm"
                disabled={settleMut.isPending}
                onClick={async () => {
                  if (
                    await confirmDialog({
                      title: 'Nakit tahsil edildi mi?',
                      message: `${c.employeeName} çalışanından ${balancesText(c.totals ?? { TRY: c.total })} nakit tahsil edildi olarak işaretlensin mi?`,
                      confirmText: 'Tahsil ettim',
                      danger: false,
                    })
                  ) {
                    settleMut.mutate({ employeeId: c.employeeId, count: c.count, total: c.total });
                  }
                }}
              >
                Tahsil ettim
              </button>
            </div>
          </div>
          {detailFor === c.employeeId && (
            <div className="space-y-1 rounded-lg bg-slate-50 p-2 text-xs text-slate-600 dark:bg-slate-900/40">
              {detail?.map((p) => (
                <div key={p.id} className="flex justify-between gap-2">
                  <span className="min-w-0">
                    {formatDate(isoDay(p.paymentDate))} · {p.customer?.name ?? 'Müşteri'}
                  </span>
                  <span className="whitespace-nowrap font-medium">{formatMoney(p.amount, p.currency)}</span>
                </div>
              ))}
              {!detail?.length && <p className="text-slate-400">—</p>}
              {!!detail?.length && detail.length < c.count && (
                <p className="text-slate-400">
                  En yeni {detail.length} tahsilat gösteriliyor; toplam {c.count}.
                </p>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/**
 * Tek ödeme satırı: bilgi + (son 3 gün içindeyse) düzenle/sil.
 * Düzenlemede tutar/yöntem/tarih/not değişebilir; kalan bakiye backend'de
 * yeniden hesaplanır.
 */
function PaymentRow({
  customerId,
  payment: p,
  employees,
  banks,
  onChanged,
}: {
  customerId: string;
  payment: Payment;
  employees?: StaffMember[];
  banks?: BankAccount[];
  onChanged: (balance: number) => void;
}) {
  const qc = useQueryClient();
  const { isShopAdmin } = useAuth();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<UpdatePaymentInput>({});
  const [opened, setOpened] = useState<UpdatePaymentInput>({});
  const editable = isEditable(p, isShopAdmin);
  const incoming = p.direction === 'incoming';

  const startEdit = () => {
    const now: UpdatePaymentInput = {
      amount: Number(p.amount),
      vatRate: p.vatRate != null && Number(p.vatRate) > 0 ? Number(p.vatRate) : undefined,
      method: p.method,
      paymentDate: isoDay(p.paymentDate),
      receivedById: p.receivedBy?.id,
      bankAccountId: p.bankAccount?.id,
      cardBusinessName: p.cardBusinessName,
      note: p.note,
    };
    setOpened(now);
    setForm(now);
    setEditing(true);
  };

  const toBody = (f: UpdatePaymentInput): UpdatePaymentInput => ({
    ...f,
    // Boşaltılan alan null gider; gönderilmezse eski değer kalırdı.
    note: f.note ?? null,
    cardBusinessName: f.method === 'card' ? f.cardBusinessName ?? null : undefined,
    // İşaret kaldırıldıysa sunucuya 0 gider (KDV'siz yapar); para çıkışında KDV seçeneği yoktur.
    vatRate: incoming ? f.vatRate ?? 0 : undefined,
  });

  const invalidate = (balance: number) => {
    onChanged(balance);
    qc.invalidateQueries({ queryKey: ['payments', customerId] });
    qc.invalidateQueries({ queryKey: ['customers'] });
    qc.invalidateQueries({ queryKey: ['customers', 'one', customerId] });
    // Ekstre ve çalışan kasası da bu ödemeyi içeriyordu.
    qc.invalidateQueries({ queryKey: ['ledger', customerId] });
    qc.invalidateQueries({ queryKey: ['cash-collections'] });
  };

  const updateMut = useMutation({
    mutationFn: () => 
      updatePayment(customerId, p.id, {
        // Yalnız değişen gider; tutar KDV oranıyla, yöntem de alıcısıyla (çalışan, banka, kart) birlikte.
        ...changedFields(toBody(opened), toBody(form), [
          ['amount', 'vatRate'],
          ['method', 'receivedById', 'bankAccountId', 'cardBusinessName'],
        ]),
        paymentDate: form.paymentDate && form.paymentDate !== opened.paymentDate ? form.paymentDate : undefined,
      }),
    onSuccess: (res) => {
      invalidate(res.currentBalance);
      setEditing(false);
    },
  });
  const deleteMut = useMutation({
    mutationFn: () => deletePayment(customerId, p.id),
    onSuccess: (res) => invalidate(res.currentBalance),
  });

  const editReady =
    (form.amount ?? 0) > 0 &&
    (form.method !== 'cash' || form.receivedById) &&
    (form.method !== 'bank_transfer' || form.bankAccountId);

  const handleDelete = async () => {
    const extra = p.isDebtClose
      ? ' Bu bir "borç kapama" tahsilatı: kapatmada yazılan indirim de geri alınır, borç eski haline döner.'
      : '';
    if (
      await confirmDialog({
        title: 'Ödeme silinsin mi?',
        message: `${formatMoney(p.amount, p.currency)} tutarındaki bu ${
          incoming ? 'tahsilat' : 'ödeme'
        } silinsin mi?${extra} Cari bakiyesi yeniden hesaplanır.`,
        confirmText: 'Sil',
        danger: true,
      })
    ) {
      deleteMut.mutate();
    }
  };

  const details = [
    p.method === 'cash' && p.receivedBy ? `👤 ${p.receivedBy.fullName}` : null,
    p.method === 'bank_transfer' && p.bankAccount ? `🏦 ${p.bankAccount.bankName}` : null,
    p.method === 'card' && p.cardBusinessName ? `💳 ${p.cardBusinessName}` : null,
    p.note ? `📝 ${p.note}` : null,
  ].filter(Boolean);

  return (
    <div className="card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 font-semibold">
            <span
              className={`badge ${
                incoming ? 'bg-emerald-100 text-emerald-800' : 'bg-orange-100 text-orange-800'
              }`}
            >
              <span aria-hidden>{incoming ? '⬇' : '⬆'}</span>
              {incoming ? 'Tahsilat' : 'Ödeme'}
            </span>
            <span>
              {METHOD_ICONS[p.method]} {METHOD_LABELS[p.method]}
            </span>
            {p.isDebtClose && (
              <span className="badge bg-amber-100 text-amber-800">borç kapama</span>
            )}
            {Number(p.vatRate) > 0 && (
              <span className="badge bg-sky-100 text-sky-800">KDV&apos;li %{Number(p.vatRate).toLocaleString('tr-TR')}</span>
            )}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            {formatDate(isoDay(p.paymentDate))}
            {details.length ? ` · ${details.join(' · ')}` : ''}
          </p>
          {/* #6 Her ödemeden sonra kalan bakiye */}
          <p className="text-xs text-slate-500">
            {p.ledgerAmount != null && Number(p.vatRate) > 0 && (
              <>
                Bakiyeden düşen:{' '}
                <span className="font-medium text-slate-700">{formatMoney(Number(p.ledgerAmount), p.currency)}</span> ·{' '}
              </>
            )}
            {p.allocations?.length ? (
              <>Borçtan düşen: {p.allocations.map((a) => `${formatMoney(a.amount, a.currency)}${a.rate !== 1 ? ` (kur ${formatNumber(a.rate, 4)})` : ''}`).join(' + ')}</>
            ) : p.currency === LEDGER_CURRENCY ? (
              <>
                Kalan bakiye:{' '}
                <span className={`font-medium ${balanceTone(Number(p.balanceAfter))}`}>{formatMoney(p.balanceAfter)}</span>
              </>
            ) : null}
          </p>
        </div>
        <span
          className={`shrink-0 whitespace-nowrap text-lg font-bold ${
            incoming ? 'text-emerald-600' : 'text-orange-600'
          }`}
        >
          {formatMoney(p.amount, p.currency)}
        </span>
      </div>

      {editable && !editing && (
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          <button className="btn-secondary btn-sm" onClick={startEdit}>
            Düzenle
          </button>
          <button
            className="btn-danger-soft btn-sm"
            title="Yanlışlıkla girilen bu ödemeyi geri al (sil)"
            disabled={deleteMut.isPending}
            onClick={handleDelete}
          >
            {deleteMut.isPending ? 'Siliniyor…' : 'Sil'}
          </button>
        </div>
      )}

      {deleteMut.isError && (
        <p className="mt-1 text-xs text-red-600">
          {(deleteMut.error as { response?: { data?: { message?: string } } })?.response?.data
            ?.message ?? 'Ödeme silinemedi.'}
        </p>
      )}

      {editing && (
        <div className="mt-3 space-y-3 rounded-xl border border-slate-200 p-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block min-w-0">
              <span className="label">Tutar</span>
              <NumberInput
                money
                className="input"
                inputMode="decimal"
                min={0}
                value={form.amount ?? ''}
                onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })}
              />
            </label>
            <label className="block min-w-0">
              <span className="label">Tarih</span>
              <input
                className="input"
                type="date"
                value={form.paymentDate ?? ''}
                onChange={(e) => setForm({ ...form, paymentDate: e.target.value || undefined })}
              />
            </label>
            {incoming && (
              <div className="min-w-0 sm:col-span-2">
                <VatIncludedField
                  amount={form.amount ?? 0}
                  rate={form.vatRate}
                  onChange={(vatRate) => setForm({ ...form, vatRate })}
                />
              </div>
            )}
            <div className="min-w-0 sm:col-span-2">
              <span className="label">Yöntem</span>
              <MethodSegment
                compact
                value={form.method}
                onChange={(m) =>
                  setForm({
                    ...form,
                    method: m,
                    receivedById: undefined,
                    bankAccountId: undefined,
                    cardBusinessName: undefined,
                  })
                }
              />
            </div>
            {form.method === 'cash' && (
              <label className="block min-w-0">
                <span className="label">Parayı alan çalışan</span>
                <select
                  className="input"
                  value={form.receivedById ?? ''}
                  onChange={(e) => setForm({ ...form, receivedById: e.target.value || undefined })}
                >
                  <option value="">Çalışan seçin…</option>
                  {employees?.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {form.method === 'bank_transfer' && (
              <label className="block min-w-0">
                <span className="label">Banka hesabı</span>
                <select
                  className="input"
                  value={form.bankAccountId ?? ''}
                  onChange={(e) => setForm({ ...form, bankAccountId: e.target.value || undefined })}
                >
                  <option value="">Hesap seçin…</option>
                  {banks?.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.bankName}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {form.method === 'card' && (
              <label className="block min-w-0">
                <span className="label">İşletme / POS adı</span>
                <input
                  className="input"
                  value={form.cardBusinessName ?? ''}
                  onChange={(e) =>
                    setForm({ ...form, cardBusinessName: e.target.value || undefined })
                  }
                />
              </label>
            )}
            <label className="block min-w-0 sm:col-span-2">
              <span className="label">Not</span>
              <input
                className="input"
                value={form.note ?? ''}
                onChange={(e) => setForm({ ...form, note: e.target.value || undefined })}
              />
            </label>
          </div>
          {updateMut.isError && (
            <p className="text-xs text-red-600">
              {(updateMut.error as { response?: { data?: { message?: string } } })?.response?.data
                ?.message ?? 'Güncellenemedi.'}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              className="btn-primary btn-sm"
              disabled={!editReady || updateMut.isPending}
              onClick={() => updateMut.mutate()}
            >
              Kaydet
            </button>
            <button className="btn-secondary btn-sm" onClick={() => setEditing(false)}>
              Vazgeç
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Uyumluluk paneli: bu güncellemeden önce "borç kapatma" ile girilmiş fakat
 * gerçek ödeme kaydı oluşturmamış hareketleri teker teker listeler. Her biri
 * için ödeme yöntemi seçilip gerçek ödemeye çevrilebilir; varsayılan tarih o
 * borç kapatma tarihidir. Çevirme cari bakiyeyi değiştirmez.
 */
function LegacyDebtClosePanel() {
  const { data: legacy } = useQuery({
    queryKey: ['legacy-debt-closings'],
    queryFn: fetchLegacyDebtClosings,
  });
  // Çalışan/banka listeleri yalnız çevrilecek kayıt varsa istenir.
  const { data: employees } = useStaff({ enabled: !!legacy?.length });
  const { data: banks } = useBankAccounts({ enabled: !!legacy?.length });

  if (!legacy?.length) return null;

  return (
    <div className="card space-y-2 border border-amber-200 bg-amber-50/40 dark:border-amber-900/50">
      <h2 className="font-semibold text-amber-800 dark:text-amber-300">
        Eski borç kapatmaları ödemeye çevir ({legacy.length})
      </h2>
      <p className="text-xs text-slate-500">
        Bu kayıtlar önceki sürümde "borç kapatma" ile girildi ama ödeme geçmişinde
        görünmüyor. Her birini uygun ödeme yöntemiyle gerçek ödemeye çevirin;
        bakiye değişmez, varsayılan tarih borç kapatma tarihidir.
      </p>
      {legacy.map((row) => (
        <LegacyDebtCloseRow
          key={row.ledgerEntryId}
          row={row}
          employees={employees}
          banks={banks}
        />
      ))}
    </div>
  );
}

function LegacyDebtCloseRow({
  row,
  employees,
  banks,
}: {
  row: { ledgerEntryId: string; customerName: string; amount: number; occurredAt: string };
  employees?: StaffMember[];
  banks?: BankAccount[];
}) {
  const qc = useQueryClient();
  const [input, setInput] = useState<ConvertLegacyDebtCloseInput>({
    method: 'cash',
    paymentDate: isoDay(row.occurredAt),
  });

  const convertMut = useMutation({
    mutationFn: () => convertLegacyDebtClosing(row.ledgerEntryId, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['legacy-debt-closings'] });
      qc.invalidateQueries({ queryKey: ['payments'] });
    },
  });

  const ready =
    input.method === 'cash'
      ? !!input.receivedById
      : input.method === 'bank_transfer'
        ? !!input.bankAccountId
        : true;

  return (
    <div className="space-y-2 rounded-xl bg-white p-3 dark:bg-slate-800">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="min-w-0">
          <span className="font-semibold">{row.customerName}</span>{' '}
          <span className="text-slate-500">· {formatDate(isoDay(row.occurredAt))}</span>
        </span>
        <span className="font-bold">{formatMoney(row.amount)}</span>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[auto_1fr_auto_auto] sm:items-center">
        <select
          className="input"
          aria-label="Ödeme yöntemi"
          value={input.method}
          onChange={(e) =>
            setInput({
              ...input,
              method: e.target.value as PaymentMethod,
              receivedById: undefined,
              bankAccountId: undefined,
              cardBusinessName: undefined,
            })
          }
        >
          <option value="cash">Nakit</option>
          <option value="bank_transfer">Havale/EFT</option>
          <option value="card">Kart</option>
        </select>
        {input.method === 'cash' && (
          <select
            className="input"
            aria-label="Parayı alan çalışan"
            value={input.receivedById ?? ''}
            onChange={(e) => setInput({ ...input, receivedById: e.target.value || undefined })}
          >
            <option value="">Çalışan…</option>
            {employees?.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.fullName}
              </option>
            ))}
          </select>
        )}
        {input.method === 'bank_transfer' && (
          <select
            className="input"
            aria-label="Banka hesabı"
            value={input.bankAccountId ?? ''}
            onChange={(e) => setInput({ ...input, bankAccountId: e.target.value || undefined })}
          >
            <option value="">Banka hesabı…</option>
            {banks?.map((b) => (
              <option key={b.id} value={b.id}>
                {b.bankName}
              </option>
            ))}
          </select>
        )}
        {input.method === 'card' && (
          <input
            className="input"
            placeholder="İşletme / POS adı"
            value={input.cardBusinessName ?? ''}
            onChange={(e) => setInput({ ...input, cardBusinessName: e.target.value || undefined })}
          />
        )}
        <input
          className="input"
          type="date"
          aria-label="Ödeme tarihi"
          value={input.paymentDate ?? ''}
          onChange={(e) => setInput({ ...input, paymentDate: e.target.value || undefined })}
        />
        <button
          className="btn-success"
          disabled={!ready || convertMut.isPending}
          onClick={() => convertMut.mutate()}
        >
          Ödemeye çevir
        </button>
      </div>
      {convertMut.isError && (
        <p className="text-xs text-red-600">
          {(convertMut.error as { response?: { data?: { message?: string } } })?.response?.data
            ?.message ?? 'Çevrilemedi.'}
        </p>
      )}
    </div>
  );
}

/** #3 Havale için banka hesabı ekle/sil (satır içi). */
function BankAccountManager() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [bankName, setBankName] = useState('');
  const [iban, setIban] = useState('');
  const { data: banks } = useBankAccounts();
  const inv = () => qc.invalidateQueries({ queryKey: ['bank-accounts'] });

  const addMut = useMutation({
    mutationFn: createBankAccount,
    onSuccess: () => {
      inv();
      setBankName('');
      setIban('');
    },
  });
  const delMut = useMutation({ mutationFn: deleteBankAccount, onSuccess: inv });

  return (
    <div className="rounded-xl bg-slate-50 p-2 text-sm dark:bg-slate-900/40">
      <button
        type="button"
        className="text-xs font-medium text-blue-600 hover:underline relative before:absolute before:-inset-2 before:content-['']"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {open ? '▲ Banka hesabı yönetimini gizle' : '▼ Banka hesabı ekle / kaldır'}
      </button>
      {open && (
        <div className="mt-2 space-y-2">
          {addMut.error && (
            <p className="text-xs text-red-600">
              {(addMut.error as { response?: { data?: { message?: string } } })?.response?.data
                ?.message ?? 'Eklenemedi (banka adı ve geçerli bir IBAN gerekli).'}
            </p>
          )}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1.5fr_auto]">
            <input
              className="input"
              placeholder="Banka adı"
              aria-label="Banka adı"
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
            />
            <FormatInput
              kind="iban"
              className="input font-mono"
              placeholder="TR00 0000 0000 0000 0000 0000 00"
              aria-label="IBAN"
              value={iban}
              onChange={(e) => setIban(e.target.value)}
            />
            <button
              type="button"
              className="btn-secondary"
              disabled={bankName.trim().length < 2 || !isValidIban(iban)}
              onClick={() =>
                addMut.mutate({ bankName: bankName.trim(), accountName: bankName.trim(), iban: formatIban(iban) })
              }
            >
              Ekle
            </button>
          </div>
          {banks?.map((b) => (
            <div
              key={b.id}
              className="flex items-center justify-between gap-2 border-t border-slate-200 pt-2 first:border-0"
            >
              <span className="min-w-0">
                <span className="font-medium">{b.bankName}</span>
                <span className="block break-all font-mono text-xs text-slate-500">{b.iban}</span>
              </span>
              <button
                type="button"
                className="btn-danger-soft btn-sm shrink-0"
                onClick={async () => {
                  if (
                    await confirmDialog({
                      message: `${b.bankName} hesabı silinsin mi?`,
                      confirmText: 'Sil',
                      danger: true,
                    })
                  ) {
                    delMut.mutate(b.id);
                  }
                }}
              >
                Sil
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
