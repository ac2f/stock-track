import { SlideIn } from '../../components/motion/SlideIn';
import { slideTabs } from '../../components/motion/slideTabs';
import { useUrlField } from '../../hooks/useUrlState';
import { PageHeader } from '../../components/ui/PageHeader';
import { BusinessesTab } from './BusinessesTab';
import { CustomerAccountsTab } from './CustomerAccountsTab';
import { LabelsTab } from './LabelsTab';
import { MachineTypesTab } from './MachineTypesTab';
import { LicenseTab } from './LicenseTab';
import { PlansTab } from './PlansTab';
import { PlatformSettingsTab } from './PlatformSettingsTab';
import { LegalTab } from './LegalTab';
import { ChangeRequestsTab, usePendingRequestCount } from './ChangeRequestsTab';
import { ShowcaseModerationTab } from './ShowcaseModerationTab';
import { ErrorsTab } from './ErrorsTab';
import { PlatformSecurityBanners, SecurityTab } from './SecurityTab';

type Tab = 'businesses' | 'approvals' | 'customers' | 'plans' | 'labels' | 'machines' | 'settings' | 'showcase' | 'license' | 'legal' | 'security' | 'errors';

const TABS: { id: Tab; label: string }[] = [
  { id: 'businesses', label: '🏭 İşletmeler' },
  { id: 'customers', label: '🧑‍💼 Müşteri hesapları' },
  { id: 'approvals', label: '✅ Onay bekleyenler' },
  { id: 'plans', label: '📦 Paketler' },
  { id: 'labels', label: '🏷️ İş kolu etiketleri' },
  { id: 'machines', label: '⚙️ Makine türleri' },
  { id: 'settings', label: '🛠️ Kayıt ve sistem' },
  { id: 'showcase', label: '⭐ Yorumlar ve vitrin' },
  { id: 'license', label: '🔑 Lisans ve marka' },
  { id: 'legal', label: '⚖️ Yasal metinler' },
  { id: 'security', label: '🔐 Hesap güvenliği' },
  { id: 'errors', label: '🐞 Son hatalar' },
];

/**
 * Platform yönetimi (yalnız sistem sahibi): sistemi kiraladığınız işletmeleri
 * onaylayın, kiralama sürelerini yönetin; iş kolu etiketlerini ve makine
 * türlerini (alt kategoriler, standart ebatlar) tanımlayın.
 */
export function PlatformPage() {
  const pendingCount = usePendingRequestCount();
  const [tab, setTab] = useUrlField<Tab>('tab', 'businesses', ['businesses', 'customers', 'approvals', 'plans', 'labels', 'machines', 'settings', 'showcase', 'license', 'legal', 'security', 'errors']);
  return (
    <div>
      <PageHeader
        icon="🛰️"
        title="Platform yönetimi"
        subtitle="Kiralanan işletmeler, onay bekleyen değişiklikler, iş kolu etiketleri, makine türleri ve kayıt ayarları."
      />
      <PlatformSecurityBanners />
      <div ref={slideTabs} className="mb-4 flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 dark:bg-slate-800" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`min-h-[40px] shrink-0 rounded-lg px-4 text-sm font-medium transition ${
              tab === t.id ? 'bg-white shadow-sm dark:bg-slate-700' : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
            }`}
          >
            {t.label}
            {t.id === 'approvals' && pendingCount > 0 && (
              <span className="ml-1.5 rounded-full bg-red-600 px-1.5 py-0.5 text-xs font-semibold text-white">{pendingCount}</span>
            )}
          </button>
        ))}
      </div>
      <SlideIn index={TABS.findIndex((t) => t.id === tab)}>
        {tab === 'businesses' && <BusinessesTab />}
        {tab === 'customers' && <CustomerAccountsTab />}
        {tab === 'approvals' && <ChangeRequestsTab />}
        {tab === 'plans' && <PlansTab />}
        {tab === 'labels' && <LabelsTab />}
        {tab === 'machines' && <MachineTypesTab />}
      </SlideIn>
      {tab === 'settings' && <PlatformSettingsTab />}
      {tab === 'showcase' && <ShowcaseModerationTab />}
      {tab === 'license' && <LicenseTab />}
      {tab === 'legal' && <LegalTab />}
      {tab === 'security' && <SecurityTab />}
      {tab === 'errors' && <ErrorsTab />}
    </div>
  );
}
