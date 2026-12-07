import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { security } from '../../api/security.api';
import { useAuth } from '../../context/AuthContext';
import { Spinner } from '../../components/ui/Loading';
import { apiErrorMessage } from '../../lib/toast';
import { AuthShell, readTokenFromUrl, stripTokenFromUrl } from './AuthShell';

/** E-postadaki doğrulama bağlantısı (/verify-email?token=…). Belirteç POST ile tüketilir (önizleyiciler yakmasın). */
export function VerifyEmailPage() {
  const [token] = useState(readTokenFromUrl);
  useEffect(stripTokenFromUrl, []); // belirteç adres çubuğunda kalmasın
  const { user, refreshMe } = useAuth();
  const [state, setState] = useState<'working' | 'ok' | 'error'>(token ? 'working' : 'error');
  const [message, setMessage] = useState(token ? '' : 'Doğrulama bağlantısı eksik ya da zaten kullanılmış.');
  // Strict Mode çift çalıştırmasında belirteç iki kez gönderilip ikincisi "geçersiz" görünmesin.
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    security
      .verifyEmail(token)
      .then(() => {
        setState('ok');
        if (user) void refreshMe();
      })
      .catch((err) => {
        setState('error');
        setMessage(apiErrorMessage(err, 'Doğrulanamadı. Bağlantının süresi dolmuş olabilir.'));
      });
  }, [token, user, refreshMe]);

  return (
    <AuthShell title="E-posta doğrulama">
      {state === 'working' && (
        <p className="flex items-center gap-2 text-sm"><Spinner /> Doğrulanıyor…</p>
      )}
      {state === 'ok' && (
        <div className="space-y-3 text-sm" role="status">
          <p>✓ E-posta adresiniz doğrulandı.</p>
          <Link to={user ? '/' : '/login'} className="btn-primary w-full">{user ? 'Devam et' : 'Giriş yap'}</Link>
        </div>
      )}
      {state === 'error' && (
        <div className="space-y-3 text-sm" role="alert">
          <p className="text-red-700 dark:text-red-300">{message}</p>
          <p className="text-xs text-slate-500">Giriş yaptıktan sonra Hesabım › Güvenlik ekranından (ya da sayfanın üstündeki banttan) yeni bağlantı isteyebilirsiniz.</p>
          <Link to={user ? '/' : '/login'} className="btn-secondary w-full">{user ? 'Uygulamaya dön' : 'Girişe dön'}</Link>
        </div>
      )}
    </AuthShell>
  );
}
