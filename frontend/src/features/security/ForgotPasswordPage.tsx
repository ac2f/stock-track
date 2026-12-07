import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { security } from '../../api/security.api';
import { Spinner } from '../../components/ui/Loading';
import { AuthShell } from './AuthShell';

/** Şifremi unuttum: e-posta girilir; yanıt hesabın var olup olmadığını söylemez. */
export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await security.forgotPassword(email.trim());
      setSent(true);
    } catch (err) {
      const status = (err as { response?: { status?: number } }).response?.status;
      setError(
        status === 429
          ? 'Çok fazla istek gönderildi. Bir süre sonra tekrar deneyin.'
          : status === 409
            ? 'Şifre sıfırlama yalnız merkez sunucudan yapılır. İnternete bağlı olduğunuzdan emin olun.'
            : 'İstek gönderilemedi. Bağlantınızı kontrol edip tekrar deneyin.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Şifremi unuttum" subtitle="Hesabınızın e-posta adresini girin; sıfırlama bağlantısı gönderelim.">
      {sent ? (
        <div className="space-y-3 text-sm" role="status">
          <p>
            Bu adresle kayıtlı bir hesap varsa şifre sıfırlama bağlantısı e-posta ile gönderildi. Bağlantı <b>30 dakika</b> geçerlidir ve bir kez kullanılabilir.
          </p>
          <p className="text-xs text-slate-500">E-posta gelmediyse gereksiz (spam) klasörüne bakın.</p>
          <Link to="/login" className="btn-primary w-full">
            Girişe dön
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label htmlFor="fp-email" className="label">E-posta</label>
            <input id="fp-email" className="input" type="email" autoComplete="username" inputMode="email" autoCapitalize="none" spellCheck={false} autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {error && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}
          <button className="btn-primary w-full" disabled={busy || !email.trim()}>
            {busy ? <><Spinner /> Gönderiliyor…</> : 'Bağlantı gönder'}
          </button>
          <p className="text-center text-sm">
            <Link to="/login" className="text-blue-700 hover:underline">Girişe dön</Link>
          </p>
        </form>
      )}
    </AuthShell>
  );
}
