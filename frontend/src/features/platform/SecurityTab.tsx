import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { security } from '../../api/security.api';
import { confirmDialog } from '../../components/ConfirmDialog';
import { LoadingBlock } from '../../components/ui/Loading';
import { useAuth } from '../../context/AuthContext';
import { apiErrorMessage, toast } from '../../lib/toast';

/** Platform üst bandı: sistem sahibi hesabı için 2FA önerisi ve e-posta (SMTP) yapılandırma uyarısı. */
export function PlatformSecurityBanners() {
  const { user } = useAuth();
  const { data } = useQuery({ queryKey: ['platform', 'security'], queryFn: security.platform, retry: false, staleTime: 60_000 });
  const noMail = data && !data.mail.configured;
  const no2fa = user?.twoFactorEnabled === false;
  if (!noMail && !no2fa) return null;
  return (
    <div className="mb-4 space-y-2" data-platform-security-banners>
      {no2fa && (
        <div role="note" className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-100">
          <span>🔐 Sistem sahibi hesabınız tüm işletmeleri yönetir; iki adımlı doğrulamayı açmanız önerilir.</span>
          <Link to="/security" className="font-semibold underline">Güvenlik ayarları</Link>
        </div>
      )}
      {noMail && (
        <div role="note" className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-100">
          ✉️ E-posta gönderimi yapılandırılmamış (SMTP_HOST yok): şifre sıfırlama, doğrulama ve yeni cihaz uyarı e-postaları gönderilemez. Ayrıntı: Hesap güvenliği sekmesi.
        </div>
      )}
    </div>
  );
}

function Pill({ ok, yes, no }: { ok: boolean; yes: string; no: string }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${ok ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200' : 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100'}`}>
      {ok ? yes : no}
    </span>
  );
}

/** Hesap güvenliği (yalnız sistem sahibi): e-posta sağlayıcısı, sahip hesaplarının durumu, doğrulanmamış hesap sayısı. */
export function SecurityTab() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const { data, isLoading } = useQuery({ queryKey: ['platform', 'security'], queryFn: security.platform });
  const reset = useMutation({
    mutationFn: (id: string) => security.resetUserTwoFactor(id),
    onSuccess: () => {
      toast.success('İki adımlı doğrulama sıfırlandı');
      void qc.invalidateQueries({ queryKey: ['platform', 'security'] });
    },
    onError: (e) => toast.error('Sıfırlanamadı', apiErrorMessage(e)),
  });
  if (isLoading || !data) return <LoadingBlock rows={4} />;
  return (
    <div className="space-y-4">
      <section className="card space-y-2">
        <h2 className="text-base font-semibold">E-posta gönderimi</h2>
        <p className="text-sm">
          <Pill ok={data.mail.configured} yes="SMTP yapılandırılmış" no="Yapılandırılmamış (günlüğe yazılır)" />
        </p>
        {!data.mail.configured && (
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Sunucu ortamına <code>SMTP_HOST</code>, <code>SMTP_PORT</code>, <code>SMTP_USER</code>, <code>SMTP_PASSWORD</code>, <code>SMTP_FROM</code> (ve bağlantılar için <code>APP_PUBLIC_URL</code>) değişkenlerini ekleyip
            sunucuyu yeniden başlatın. Üretimde yapılandırma yoksa e-postalar gönderilmez ve günlüğe de yazılmaz (bağlantılar gizli tutulur).
          </p>
        )}
      </section>

      <section className="card space-y-2">
        <h2 className="text-base font-semibold">Sistem sahibi hesapları</h2>
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {data.owners.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className="font-medium">{o.fullName}</span> <span className="break-all text-xs text-slate-500">{o.email}</span>
              </span>
              <Pill ok={o.emailVerified} yes="E-posta doğrulandı" no="E-posta doğrulanmadı" />
              <Pill ok={o.twoFactorEnabled} yes="2FA açık" no="2FA kapalı" />
              {o.twoFactorEnabled && o.id !== user?.id && (
                <button className="btn-danger-soft btn-sm" disabled={reset.isPending} onClick={async () => {
                    if (await confirmDialog({ title: 'İki adımlı doğrulama sıfırlansın mı?', message: `${o.fullName} yalnız parolayla girebilecek; kendisi yeniden kurmalı.`, confirmText: 'Sıfırla' })) reset.mutate(o.id);
                  }}>
                  2FA'yı sıfırla
                </button>
              )}
            </li>
          ))}
        </ul>
        <p className="text-xs text-slate-500">
          Kendi hesabınız için <Link to="/security" className="text-blue-700 underline">Hesabım › Güvenlik</Link> ekranını kullanın.
        </p>
      </section>

      <section className="card space-y-1 text-sm">
        <h2 className="text-base font-semibold">Tüm hesaplar</h2>
        <p>Etkin hesap: <b>{data.totalAccounts}</b> · E-postası doğrulanmamış: <b>{data.unverifiedAccounts}</b> · İki adımlı doğrulaması açık: <b>{data.twoFactorAccounts}</b></p>
        <p className="text-xs text-slate-500">Doğrulanmamış hesaplar çalışır; yalnız arayüzde doğrulama bandı görürler.</p>
      </section>
    </div>
  );
}
