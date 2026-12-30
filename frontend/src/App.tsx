import { Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Protected, ResponsiveLayout } from './layouts/ResponsiveLayout';
import { LoginPage } from './features/auth/LoginPage';
import { RegisterPage } from './features/auth/RegisterPage';
import { AccountGate } from './components/network/AccountGate';
import { Can, NoAccess } from './components/Can';
import { useAuth } from './context/AuthContext';
import { PageFallback } from './components/ui/Loading';
import { lazyPage } from './lib/lazyPage';
import { LegalGate } from './features/legal/LegalGate';
import { ForgotPasswordPage } from './features/security/ForgotPasswordPage';
import { ResetPasswordPage } from './features/security/ResetPasswordPage';
import { VerifyEmailPage } from './features/security/VerifyEmailPage';

const PlatesListPage = lazyPage(() => import('./features/materials/PlatesListPage'), 'PlatesListPage');
const CatalogPage = lazyPage(() => import('./features/materials/CatalogPage'), 'CatalogPage');
const PriceStrategiesPage = lazyPage(() => import('./features/price-strategies/PriceStrategiesPage'), 'PriceStrategiesPage');
const PriceRulesPage = lazyPage(() => import('./features/materials/PriceRulesPage'), 'PriceRulesPage');
const ServicesPage = lazyPage(() => import('./features/services/ServicesPage'), 'ServicesPage');
const CustomersListPage = lazyPage(() => import('./features/customers/CustomersListPage'), 'CustomersListPage');
const DashboardPage = lazyPage(() => import('./features/reports/DashboardPage'), 'DashboardPage');
const QuotesPage = lazyPage(() => import('./features/quotes/QuotesPage'), 'QuotesPage');
const ProcessingQueuePage = lazyPage(
  () => import('./features/processing/ProcessingQueuePage'),
  'ProcessingQueuePage',
);
const FieldBoardPage = lazyPage(() => import('./features/field/FieldBoardPage'), 'FieldBoardPage');
const SchedulePage = lazyPage(() => import('./features/field/SchedulePage'), 'SchedulePage');
const PortalPage = lazyPage(() => import('./features/portal/PortalPage'), 'PortalPage');
const PlateLabelsPage = lazyPage(() => import('./features/labels/PlateLabelsPage'), 'PlateLabelsPage');
const JobSheetPage = lazyPage(() => import('./features/processing/JobSheetPage'), 'JobSheetPage');
const JobSheetsPrintPage = lazyPage(() => import('./features/processing/JobSheetPage'), 'JobSheetsPrintPage');
const OpenAlertPage = lazyPage(() => import('./features/alerts/OpenAlertPage'), 'OpenAlertPage');
const NewBusinessPage = lazyPage(() => import('./features/auth/NewBusinessPage'), 'NewBusinessPage');
const PublicQuotePage = lazyPage(() => import('./features/quotes/PublicQuotePage'), 'PublicQuotePage');
const DevicesPage = lazyPage(() => import('./features/team/DevicesPage'), 'DevicesPage');
const TeamPage = lazyPage(() => import('./features/team/TeamPage'), 'TeamPage');
const PaymentsPage = lazyPage(() => import('./features/payments/PaymentsPage'), 'PaymentsPage');
const ChequesPage = lazyPage(() => import('./features/payments/ChequesPage'), 'ChequesPage');
const BankReconciliationPage = lazyPage(
  () => import('./features/banking/BankReconciliationPage'),
  'BankReconciliationPage',
);
const ExpensesPage = lazyPage(() => import('./features/expenses/ExpensesPage'), 'ExpensesPage');
const PurchasesPage = lazyPage(() => import('./features/purchases/PurchasesPage'), 'PurchasesPage');
const ShopTransfersPage = lazyPage(
  () => import('./features/shop-transfers/ShopTransfersPage'),
  'ShopTransfersPage',
);
const StockHistoryPage = lazyPage(() => import('./features/stock/StockHistoryPage'), 'StockHistoryPage');
const StockToolsPage = lazyPage(() => import('./features/stock/StockToolsPage'), 'StockToolsPage');
const SetupWizardPage = lazyPage(() => import('./features/setup/SetupWizardPage'), 'SetupWizardPage');
const SettingsPage = lazyPage(() => import('./features/settings/SettingsPage'), 'SettingsPage');
const SyncPage = lazyPage(() => import('./features/sync/SyncPage'), 'SyncPage');
const DirectoryPage = lazyPage(() => import('./features/directory/DirectoryPage'), 'DirectoryPage');
const BusinessPage = lazyPage(() => import('./features/business/BusinessPage'), 'BusinessPage');
const CustomerPanelPage = lazyPage(() => import('./features/customer-panel/CustomerPanelPage'), 'CustomerPanelPage');
const IncomingRequestsPage = lazyPage(
  () => import('./features/customer-requests/IncomingRequestsPage'),
  'IncomingRequestsPage',
);
const AuditPage = lazyPage(() => import('./features/audit/AuditPage'), 'AuditPage');
const PrivacyPage = lazyPage(() => import('./features/privacy/PrivacyPage'), 'PrivacyPage');
const PlatformPage = lazyPage(() => import('./features/platform/PlatformPage'), 'PlatformPage');
const AccountSecurityPage = lazyPage(() => import('./features/security/AccountSecurityPage'), 'AccountSecurityPage');
const VitrinPage = lazyPage(() => import('./features/showcase/VitrinPage'), 'VitrinPage');
const ShopProfilePage = lazyPage(() => import('./features/showcase/ShopProfilePage'), 'ShopProfilePage');
const HelpPage = lazyPage(() => import('./features/help/HelpPage'), 'HelpPage');

/** Platform yönetimi: yalnız sistem sahibi. */
function OwnerGate({ children }: { children: ReactNode }) {
  const { isOwner } = useAuth();
  return <>{isOwner ? children : <NoAccess what="Platform yönetimi" />}</>;
}

/** İşletme profili ve makineler: ayarları ya da kataloğu görebilen. */
function BusinessGate({ children }: { children: ReactNode }) {
  const { can } = useAuth();
  return <>{can('settings') || can('catalog') ? children : <NoAccess what="İşletme profili" />}</>;
}

/** Ekip ekranı: sistem sahibi ve en az bir dükkânın yöneticisi. */
function TeamGate({ children }: { children: ReactNode }) {
  const { managesAnyShop } = useAuth();
  return <>{managesAnyShop ? children : <NoAccess what="Ekip ve yetkiler" />}</>;
}

/** İşletme rehberi: sistem sahibinin işletmeye açtığı özellik (sunucu da denetler). */
function DirectoryGate({ children }: { children: ReactNode }) {
  const { hasFeature } = useAuth();
  return <>{hasFeature('directory') ? children : <NoAccess what="İşletme rehberi" />}</>;
}

/** Gelişmiş mali özellikler (çek/senet vb.): sistem sahibi açmadıkça sayfa yok (sunucu da 403 döner). */
function AdvancedFinanceOnly({ children, what }: { children: ReactNode; what: string }) {
  const { hasFeature } = useAuth();
  return <>{hasFeature('advancedFinance') ? children : <NoAccess what={what} />}</>;
}

/** Eski /material-templates ve /material-categories adresleri → /catalog (?new=1 yeni tür formunu açar). */
function CatalogRedirect({ categories = false }: { categories?: boolean }) {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  if (categories && params.has('new')) {
    params.delete('new');
    params.set('newCategory', '1');
  }
  const qs = params.toString();
  return <Navigate to={`/catalog${qs ? `?${qs}` : ''}`} replace />;
}

/** İşletmeler arası satış: ticaret özelliği açık işletmede satış/satın alma/stok/ayar alanlarından birini görebilen. */
function TransfersGate({ children }: { children: ReactNode }) {
  const { can, hasFeature } = useAuth();
  if (!hasFeature('trade')) return <NoAccess what="İşletmeler arası satış" />;
  return <>{can('sales') || can('purchases') || can('stock') || can('settings') ? children : <NoAccess what="İşletmeler arası satış" />}</>;
}

function Placeholder({ title }: { title: string }) {
  return (
    <div className="card">
      <h1 className="text-xl font-bold">{title}</h1>
      <p className="mt-2 text-sm text-slate-500">
        Bu ekran aynı <code>features/*</code> desenini izleyerek eklenecektir.
      </p>
    </div>
  );
}

/** Açılış ekranı: görebildiği ilk alan (stok görmeyen çalışan boş sayfaya düşmesin). */
function HomeRedirect() {
  const { can, managesAnyShop } = useAuth();
  const first =
    (
      [
        ['stock', '/plates'],
        ['quotes', '/quotes'],
        ['processing', '/queue'],
        ['customers', '/customers'],
        ['payments', '/payments'],
        ['purchases', '/purchases'],
        ['expenses', '/expenses'],
        ['reports', '/reports'],
        ['settings', '/settings'],
      ] as const
    ).find(([m]) => can(m))?.[1] ?? (managesAnyShop ? '/team' : '/plates');
  return <Navigate to={first} replace />;
}

/** Gelen talepler: özellik açık ve teklif ya da müşteri alanını görebilen (sunucu da denetler). */
function IncomingGate({ children }: { children: ReactNode }) {
  const { can, hasFeature } = useAuth();
  if (!hasFeature('customerRequests') || !(can('quotes') || can('customers'))) return <NoAccess what="Gelen talepler" />;
  return <>{children}</>;
}

/** Herkese açık vitrin sayfaları: tembel yükleme iskeleti. */
function PublicPage({ children }: { children: ReactNode }) {
  return <Suspense fallback={<PageFallback />}>{children}</Suspense>;
}

/** Müşteri hesabı (sektör dışı): yalnız Müşteri paneli; işletme ekranlarına yönlenmez. */
function CustomerApp() {
  return (
    <Routes>
      {/* E-postadaki doğrulama bağlantısı oturum açıkken de çalışır. */}
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      {/* Vitrin — PUBLIC: oturum gerekmez (müşteri hesabı ve işletme için de aynı sayfalar). */}
      <Route path="/vitrin" element={<PublicPage><VitrinPage /></PublicPage>} />
      <Route path="/i/:slug" element={<PublicPage><ShopProfilePage /></PublicPage>} />
      <Route
        path="*"
        element={
          <LegalGate>
            <Suspense fallback={<PageFallback />}>
              <CustomerPanelPage />
            </Suspense>
          </LegalGate>
        }
      />
    </Routes>
  );
}

export default function App() {
  const { user } = useAuth();
  if (user?.kind === 'customer') return <CustomerApp />;
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      {/* Hesap kurtarma ve e-posta doğrulama bağlantıları — oturumsuz çalışır. */}
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      {/* Vitrin — PUBLIC: oturum gerekmez (müşteri hesabı ve işletme için de aynı sayfalar). */}
      <Route path="/vitrin" element={<PublicPage><VitrinPage /></PublicPage>} />
      <Route path="/i/:slug" element={<PublicPage><ShopProfilePage /></PublicPage>} />

      {/* Teklif bağlantısı — PUBLIC: müşteri hesap açmadan görür ve onaylar. */}
      <Route
        path="/teklif/:token"
        element={
          <Suspense fallback={<PageFallback />}>
            <PublicQuotePage />
          </Suspense>
        }
      />

      {/* Yazdırılabilir sayfalar (menüsüz): stok etiketleri ve iş föyleri.
          İş föyü telefondan QR ile açılır; "Başladım / Bitti" düğmeleri. */}
      <Route
        path="/etiketler"
        element={
          <Protected>
            <Suspense fallback={<PageFallback />}>
              <Can module="stock" fallback={<NoAccess what="Stok" />}>
                <PlateLabelsPage />
              </Can>
            </Suspense>
          </Protected>
        }
      />
      <Route
        path="/is/:id"
        element={
          <Protected>
            <Suspense fallback={<PageFallback />}>
              <Can module="processing" fallback={<NoAccess what="İş kuyruğu" />}>
                <JobSheetPage />
              </Can>
            </Suspense>
          </Protected>
        }
      />
      <Route
        path="/is-foyu"
        element={
          <Protected>
            <Suspense fallback={<PageFallback />}>
              <Can module="processing" fallback={<NoAccess what="İş kuyruğu" />}>
                <JobSheetsPrintPage />
              </Can>
            </Suspense>
          </Protected>
        }
      />

      {/* Müşteri portalı — PUBLIC (Protected dışında, giriş gerektirmez). */}
      <Route
        path="/portal/:token"
        element={
          <Suspense fallback={<PageFallback />}>
            <PortalPage />
          </Suspense>
        }
      />

      <Route
        element={
          <Protected>
            <AccountGate>
              <LegalGate>
                <ResponsiveLayout />
              </LegalGate>
            </AccountGate>
          </Protected>
        }
      >
        <Route index element={<HomeRedirect />} />
        <Route path="/bildirim" element={<OpenAlertPage />} />
        <Route path="/yeni-isletme" element={<NewBusinessPage />} />
        <Route
          path="/plates"
          element={
            <Can module="stock" fallback={<NoAccess what="Stok" />}>
              <PlatesListPage />
            </Can>
          }
        />
        {/* Ürün türleri ve malzeme türleri tek pencerede. Eski adresler (yer imi, hızlı arama) buraya yönlenir. */}
        <Route
          path="/catalog"
          element={
            <Can module="catalog" fallback={<NoAccess what="Katalog" />}>
              <CatalogPage />
            </Can>
          }
        />
        <Route path="/material-templates" element={<CatalogRedirect />} />
        <Route path="/material-categories" element={<CatalogRedirect categories />} />
        <Route
          path="/price-strategies"
          element={
            <Can module="strategies" fallback={<NoAccess what="Fiyat stratejileri" />}>
              <PriceStrategiesPage />
            </Can>
          }
        />
        <Route
          path="/price-rules"
          element={
            <Can module="catalog" fallback={<NoAccess what="Katalog" />}>
              <PriceRulesPage />
            </Can>
          }
        />
        <Route
          path="/services"
          element={
            <Can module="catalog" fallback={<NoAccess what="Katalog" />}>
              <ServicesPage />
            </Can>
          }
        />
        <Route
          path="/purchases"
          element={
            <Can module="purchases" fallback={<NoAccess what="Satın alma" />}>
              <PurchasesPage />
            </Can>
          }
        />
        <Route
          path="/shop-transfers"
          element={
            <TransfersGate>
              <ShopTransfersPage />
            </TransfersGate>
          }
        />
        {/* İşletme rehberi: özelliği açık işletmenin her üyesi (sunucu da denetler). */}
        <Route
          path="/directory"
          element={
            <DirectoryGate>
              <DirectoryPage />
            </DirectoryGate>
          }
        />
        <Route
          path="/customer-requests"
          element={
            <IncomingGate>
              <IncomingRequestsPage />
            </IncomingGate>
          }
        />
        <Route
          path="/business"
          element={
            <BusinessGate>
              <BusinessPage />
            </BusinessGate>
          }
        />
        <Route
          path="/platform"
          element={
            <OwnerGate>
              <PlatformPage />
            </OwnerGate>
          }
        />
        {/* Kullanım rehberi: her oturum açan görür (kapalı özelliklerin bölümleri sayfada gizlenir). */}
        <Route path="/help" element={<HelpPage />} />
        {/* Stok hareketleri, sayım, toplu içe aktarma; ilk kurulum sihirbazı (sunucu da yetkiyi denetler). */}
        <Route
          path="/stock-history"
          element={
            <Can module="stock" fallback={<NoAccess what="Stok geçmişi" />}>
              <StockHistoryPage />
            </Can>
          }
        />
        <Route
          path="/stock-tools"
          element={
            <Can module="stock" fallback={<NoAccess what="Stok hareketleri" />}>
              <StockToolsPage />
            </Can>
          }
        />
        <Route path="/setup" element={<SetupWizardPage />} />
        {/* Yerel sunucu (replika) eşitleme durumu ve kararlar — her oturum açan görür. */}
        <Route path="/sync" element={<SyncPage />} />
        <Route path="/processing" element={<Placeholder title="İşleme" />} />
        <Route
          path="/queue"
          element={
            <Can module="processing" fallback={<NoAccess what="İş kuyruğu" />}>
              <ProcessingQueuePage />
            </Can>
          }
        />
        <Route
          path="/field-board"
          element={
            <Can module="processing" fallback={<NoAccess what="İş panosu" />}>
              <FieldBoardPage />
            </Can>
          }
        />
        <Route
          path="/schedule"
          element={
            <Can module="processing" fallback={<NoAccess what="Takvim" />}>
              <SchedulePage />
            </Can>
          }
        />
        <Route
          path="/quotes"
          element={
            <Can module="quotes" fallback={<NoAccess what="Teklifler" />}>
              <QuotesPage />
            </Can>
          }
        />
        <Route
          path="/customers"
          element={
            <Can module="customers" fallback={<NoAccess what="Müşteriler" />}>
              <CustomersListPage />
            </Can>
          }
        />
        <Route
          path="/payments"
          element={
            <Can module="payments" fallback={<NoAccess what="Ödemeler" />}>
              <PaymentsPage />
            </Can>
          }
        />
        <Route
          path="/cheques"
          element={
            <Can module="payments" fallback={<NoAccess what="Çek / Senet" />}>
              <AdvancedFinanceOnly what="Çek / Senet">
                <ChequesPage />
              </AdvancedFinanceOnly>
            </Can>
          }
        />
        <Route
          path="/bank-reconciliation"
          element={
            <Can module="banking" fallback={<NoAccess what="Banka mutabakatı" />}>
              <BankReconciliationPage />
            </Can>
          }
        />
        <Route
          path="/team"
          element={
            <TeamGate>
              <TeamPage />
            </TeamGate>
          }
        />
        <Route path="/devices" element={<DevicesPage />} />
        {/* Hesabım › Güvenlik: her oturum açan kendi parolasını ve iki adımlı doğrulamasını yönetir. */}
        <Route
          path="/security"
          element={
            <Suspense fallback={<PageFallback />}>
              <AccountSecurityPage />
            </Suspense>
          }
        />
        <Route path="/employees" element={<Navigate to="/team" replace />} />
        <Route
          path="/audit"
          element={
            <TeamGate>
              <Suspense fallback={<PageFallback />}>
                <AuditPage />
              </Suspense>
            </TeamGate>
          }
        />
        <Route
          path="/privacy"
          element={
            <Suspense fallback={<PageFallback />}>
              <PrivacyPage />
            </Suspense>
          }
        />
        <Route
          path="/expenses"
          element={
            <Can module="expenses" fallback={<NoAccess what="Giderler" />}>
              <ExpensesPage />
            </Can>
          }
        />
        {/* Her ekran seçili dükkândaki okuma iznine bağlı (sunucu da denetler). */}
        <Route
          path="/reports"
          element={
            <Can module="reports" fallback={<NoAccess what="Raporlar" />}>
              <DashboardPage />
            </Can>
          }
        />
        <Route
          path="/settings"
          element={
            <Can module="settings" fallback={<NoAccess what="Dükkân ayarları" />}>
              <SettingsPage />
            </Can>
          }
        />
      </Route>

      <Route path="*" element={<HomeRedirect />} />
    </Routes>
  );
}
