import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { security } from '../../api/security.api';
import { useAuth } from '../../context/AuthContext';
import { apiErrorMessage, toast } from '../../lib/toast';

/** Doğrulanmamış hesap çalışır; yalnız ince bir bant: "E-posta adresinizi doğrulayın" + yeniden gönder. */
export function EmailVerifyBanner() {
  const { user } = useAuth();
  const [hidden, setHidden] = useState(false);
  const resend = useMutation({
    mutationFn: security.resendVerification,
    onSuccess: (r) => toast.success(r.alreadyVerified ? 'Adres zaten doğrulanmış' : 'Doğrulama bağlantısı gönderildi', r.alreadyVerified ? undefined : 'E-postanızı kontrol edin.'),
    onError: (e) => toast.error('Gönderilemedi', apiErrorMessage(e)),
  });
  // Yalnız açıkça "doğrulanmadı" ise (eski önbellek/çevrimdışı yanıtta alan yoksa gösterilmez).
  if (!user || user.emailVerified !== false || hidden) return null;
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100" data-verify-banner>
      <span>✉️ E-posta adresinizi doğrulayın: <b className="break-all">{user.email}</b></span>
      <button className="font-medium underline disabled:opacity-60" disabled={resend.isPending} onClick={() => resend.mutate()}>
        Yeniden gönder
      </button>
      <button className="ml-auto text-xs text-amber-800/70 hover:underline dark:text-amber-200/70 relative before:absolute before:-inset-2 before:content-['']" onClick={() => setHidden(true)} aria-label="Bandı kapat">
        Sonra
      </button>
    </div>
  );
}
