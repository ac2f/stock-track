import { PageHeader } from '../../components/ui/PageHeader';
import { SecurityPanel } from './SecurityPanel';

/** Hesabım › Güvenlik: şifre, iki adımlı doğrulama, e-posta doğrulaması, Cihazlarım bağlantısı. */
export function AccountSecurityPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader icon="🔐" title="Hesabım · Güvenlik" subtitle="Parolanızı değiştirin, iki adımlı doğrulamayı yönetin, e-posta adresinizi doğrulayın." />
      <SecurityPanel devicesLink />
    </div>
  );
}
