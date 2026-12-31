import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { approveBusiness, fetchBusinesses, fetchPlatformStats } from '../../api/platform.api';
import { SkeletonLines } from '../../components/ui/Loading';
import { PageHeader } from '../../components/ui/PageHeader';
import { SectionLayout, type SectionGroup } from '../../components/ui/SectionLayout';
import { apiErrorMessage, toast } from '../../lib/toast';
import { BusinessDetail } from './BusinessDetail';
import { BusinessesTab } from './BusinessesTab';
import { ChangeRequestsTab, usePendingRequestCount } from './ChangeRequestsTab';
import { CustomerAccountsTab } from './CustomerAccountsTab';
import { ErrorsTab } from './ErrorsTab';
import { LabelsTab } from './LabelsTab';
import { LegalTab } from './LegalTab';
import { LicenseTab } from './LicenseTab';
import { MachineTypesTab } from './MachineTypesTab';
import { OverviewTab } from './OverviewTab';
import { OwnersTab } from './OwnersTab';
import { PlansTab } from './PlansTab';
import { PlatformSettingsTab } from './PlatformSettingsTab';
import { PlatformSecurityBanners, SecurityTab } from './SecurityTab';
import { ShowcaseModerationTab } from './ShowcaseModerationTab';

const count = (n: number | undefined) =>
  n ? <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-white">{n}</span> : undefined;

/**
 * Platform yönetimi (yalnız sistem sahibi): sahipler, işletmeler, onaylar, paketler ve sistem ayarları. Solda menü, sağda tek
 * bölüm; telefonda önce liste. Bölüm ve açık işletme adreste durur (?tab=…&b=…).
 */
export function PlatformPage() {
  const requests = usePendingRequestCount();
  const stats = useQuery({ queryKey: ['platform', 'stats'], queryFn: fetchPlatformStats, refetchInterval: 60_000 });
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? '';
  const open = params.get('b');
  const go = (next: string, extra: Record<string, string> = {}) => setParams(next ? { tab: next, ...extra } : {});

  const groups: SectionGroup[] = [
    {
      items: [
        { id: 'overview', icon: '📊', label: 'Genel bakış', hint: 'Bekleyenler ve çevrimiçi işletmeler' },
        { id: 'owners', icon: '👤', label: 'Sahipler', hint: 'Şahıs ve firmalar, işletmeleri', badge: count(stats.data?.ownersToReview) },
        { id: 'businesses', icon: '🏪', label: 'İşletmeler', hint: 'Paket, süre, ekip, özellik, cihaz' },
        { id: 'approvals', icon: '✅', label: 'Onaylar', hint: 'Yeni işletmeler ve değişiklik istekleri', badge: count(requests + (stats.data?.pending ?? 0)) },
        { id: 'plans', icon: '📦', label: 'Paketler', hint: 'Fiyat, süre ve limitler' },
      ],
    },
    {
      title: 'Sistem',
      items: [
        { id: 'settings', icon: '⚙️', label: 'Kayıt ve sistem' },
        { id: 'customers', icon: '👥', label: 'Müşteri hesapları' },
        { id: 'labels', icon: '🏷️', label: 'İş kolu etiketleri' },
        { id: 'machines', icon: '🛠️', label: 'Makine türleri' },
        { id: 'showcase', icon: '⭐', label: 'Yorumlar ve vitrin' },
        { id: 'license', icon: '🔑', label: 'Lisans ve marka' },
        { id: 'legal', icon: '📄', label: 'Yasal metinler' },
        { id: 'security', icon: '🔒', label: 'Hesap güvenliği' },
        { id: 'errors', icon: '⚠️', label: 'Son hatalar' },
      ],
    },
  ];

  return (
    <div>
      <PageHeader icon="🛰️" title="Platform yönetimi" />
      <PlatformSecurityBanners />
      <SectionLayout groups={groups} value={tab} onChange={(id) => go(id)} label="Platform" hideBack={tab === 'businesses' && !!open}>
        {(id) => (
          <>
            {id === 'overview' && <OverviewTab pendingRequests={requests} go={go} />}
            {id === 'owners' && <OwnersTab openBusiness={(b) => go('businesses', { b, sayfa: 'sahip' })} />}
            {id === 'businesses' && (open ? <BusinessDetail key={open} id={open} onBack={() => go('businesses')} /> : <BusinessesTab onOpen={(b) => go('businesses', { b })} />)}
            {id === 'approvals' && <ApprovalsTab openBusiness={(b) => go('businesses', { b })} />}
            {id === 'plans' && <PlansTab />}
            {id === 'settings' && <PlatformSettingsTab />}
            {id === 'customers' && <CustomerAccountsTab />}
            {id === 'labels' && <LabelsTab />}
            {id === 'machines' && <MachineTypesTab />}
            {id === 'showcase' && <ShowcaseModerationTab />}
            {id === 'license' && <LicenseTab />}
            {id === 'legal' && <LegalTab />}
            {id === 'security' && <SecurityTab />}
            {id === 'errors' && <ErrorsTab />}
          </>
        )}
      </SectionLayout>
    </div>
  );
}

/** Yeni işletmeler ve işletmelerin değişiklik istekleri tek yerde. */
function ApprovalsTab({ openBusiness }: { openBusiness: (id: string) => void }) {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['platform', 'businesses', 'pending'], queryFn: () => fetchBusinesses({ status: 'pending', limit: 50 }), refetchInterval: 60_000 });
  const approve = useMutation({
    mutationFn: approveBusiness,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['platform'] }),
    onError: (e) => toast.error('Onaylanamadı', apiErrorMessage(e)),
  });
  return (
    <div className="space-y-5">
      <section>
        <h2 className="mb-2 font-semibold">Yeni işletmeler</h2>
        <div className="card">
          {!list.data ? (
            <SkeletonLines rows={2} />
          ) : list.data.items.length ? (
            <ul className="divide-y divide-slate-100 dark:divide-slate-700">
              {list.data.items.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                  <button type="button" onClick={() => openBusiness(b.id)} className="min-w-0 flex-1 basis-56 text-left hover:underline">
                    <span className="font-medium">{b.name}</span>
                    <span className="block text-xs text-slate-500 dark:text-slate-400">
                      {[b.owner?.name, b.owner?.phone ?? b.phone, [b.district, b.province].filter(Boolean).join(', '), b.labels.join(', ')].filter(Boolean).join(' · ')}
                    </span>
                  </button>
                  <button type="button" className="btn-success btn-sm" disabled={approve.isPending} onClick={() => approve.mutate(b.id)}>
                    Onayla
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400">Onay bekleyen işletme yok.</p>
          )}
        </div>
      </section>
      <section>
        <h2 className="mb-2 font-semibold">Değişiklik istekleri</h2>
        <ChangeRequestsTab />
      </section>
    </div>
  );
}
