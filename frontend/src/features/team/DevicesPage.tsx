import { PageHeader } from '../../components/ui/PageHeader';
import { MySessionsCard } from './AccountPanel';

/** Cihazlarım: her kullanıcı kendi açık oturumlarını görür ve kapatır. */
export function DevicesPage() {
  return (
    <div className="space-y-4">
      <PageHeader icon="💻" title="Cihazlarım" subtitle="Hesabınızın açık olduğu cihazlar ve oturumlar." />
      <MySessionsCard />
    </div>
  );
}
