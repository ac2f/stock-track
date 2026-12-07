import { FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { security } from '../../api/security.api';
import { Spinner } from '../../components/ui/Loading';
import { passwordProblem, PASSWORD_RULE_TEXT } from '../../lib/passwordPolicy';
import { apiErrorMessage } from '../../lib/toast';
import { AuthShell, readTokenFromUrl, stripTokenFromUrl } from './AuthShell';
import { NewPasswordField } from './SecurityPanel';

/** E-postadaki bağlantıdan açılır (/reset-password?token=…): yeni parola; başarıda bütün oturumlar kapanır. */
export function ResetPasswordPage() {
  const [token] = useState(readTokenFromUrl);
  useEffect(stripTokenFromUrl, []); // belirteç adres çubuğunda kalmasın
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const problem = passwordProblem(pw) ?? (pw !== pw2 ? 'Parolalar aynı değil.' : null);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await security.resetPassword(token, pw);
      setDone(true);
    } catch (err) {
      setError(apiErrorMessage(err, 'Parola değiştirilemedi. Bağlantının süresi dolmuş olabilir.'));
    } finally {
      setBusy(false);
    }
  }

  if (!token && !done) {
    return (
      <AuthShell title="Bağlantı geçersiz">
        <p className="text-sm">Şifre sıfırlama bağlantısı eksik ya da zaten kullanılmış. Yeni bir bağlantı isteyin.</p>
        <Link to="/forgot-password" className="btn-primary w-full">Yeni bağlantı iste</Link>
      </AuthShell>
    );
  }
  return (
    <AuthShell title="Yeni parola belirleyin">
      {done ? (
        <div className="space-y-3 text-sm" role="status">
          <p>Parolanız değişti. Güvenliğiniz için tüm cihazlardaki oturumlar kapatıldı; yeni parolanızla giriş yapın.</p>
          <Link to="/login" className="btn-primary w-full">Giriş yap</Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-3">
          <NewPasswordField id="rp-new" value={pw} onChange={setPw} />
          <input className="input" type="password" autoComplete="new-password" placeholder="Yeni parola (tekrar)" value={pw2} onChange={(e) => setPw2(e.target.value)} />
          <p className="text-xs text-slate-500">{PASSWORD_RULE_TEXT}</p>
          {error && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}
          <button className="btn-primary w-full" disabled={busy || !pw}>
            {busy ? <><Spinner /> Kaydediliyor…</> : 'Parolayı kaydet'}
          </button>
        </form>
      )}
    </AuthShell>
  );
}
