import { useUrlField } from '../../hooks/useUrlState';
import { PageHeader } from '../../components/ui/PageHeader';
import { BusinessesTab } from './BusinessesTab';
import { LabelsTab } from './LabelsTab';
import { MachineTypesTab } from './MachineTypesTab';
import { LicenseTab } from './LicenseTab';
import { PlansTab } from './PlansTab';
import { PlatformSettingsTab } from './PlatformSettingsTab';

type Tab = 'businesses' | 'plans' | 'labels' | 'machines' | 'settings' | 'license';

const TABS: { id: Tab; label: string }[] = [
  { id: 'businesses', label: '🏭 İşletmeler' },
  { id: 'plans', label: '📦 Paketler' },
  { id: 'labels', label: '🏷️ İş kolu etiketleri' },
  { id: 'machines', label: '⚙️ Makine türleri' },
  { id: 'settings', label: '🛠️ Kayıt ve sistem' },
  { id: 'license', label: '🔑 Lisans ve marka' },
];

/**
 * Platform yönetimi (yalnız sistem sahibi): sistemi kiraladığınız işletmeleri
 * onaylayın, kiralama sürelerini yönetin; iş kolu etiketlerini ve makine
 * türlerini (alt kategoriler, standart ebatlar) tanımlayın.
 */
export function PlatformPage() {
  const [tab, setTab] = useUrlField<Tab>('tab', 'businesses', ['businesses', 'plans', 'labels', 'machines', 'settings', 'license']);
  return (
    <div>
      <PageHeader
        icon="🛰️"
        title="Platform yönetimi"
        subtitle="Kiralanan işletmeler, iş kolu etiketleri, makine türleri ve kayıt ayarları."
      />
      <div className="mb-4 flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 dark:bg-slate-800" role="tablist">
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
          </button>
        ))}
      </div>
      {tab === 'businesses' && <BusinessesTab />}
      {tab === 'plans' && <PlansTab />}
      {tab === 'labels' && <LabelsTab />}
      {tab === 'machines' && <MachineTypesTab />}
      {tab === 'settings' && <PlatformSettingsTab />}
      {tab === 'license' && <LicenseTab />}
    </div>
  );
}
