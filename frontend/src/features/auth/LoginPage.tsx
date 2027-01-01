import { FormEvent, KeyboardEvent, useEffect, useState } from 'react';
import { PRODUCT_TAGLINE } from '../../lib/disclaimer';
import { Link, useNavigate } from 'react-router-dom';
import { safeNext } from '../../lib/returnPath';
import { useAuth } from '../../context/AuthContext';
import { getBrand } from '../../lib/brand';
import { Spinner } from '../../components/ui/Loading';
import { useSystemInfo } from '../../hooks/useSystemInfo';
import { useBranding } from '../../hooks/useBranding';
import type { SessionView } from '../../api/licensing.api';

/** Parola göster/gizle simgeleri (göz / üstü çizili göz). */
function EyeIcon({ off = false }: { off?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12s3.75-7.5 9.75-7.5 9.75 7.5 9.75 7.5-3.75 7.5-9.75 7.5S2.25 12 2.25 12z" />
      <circle cx="12" cy="12" r="3" />
      {off && <path strokeLinecap="round" d="M4 4l16 16" />}
    </svg>
  );
}

export function LoginPage() {
  const { data: info } = useSystemInfo();
  const { login, completeTwoFactor } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const branding = useBranding();
  const [choices, setChoices] = useState<SessionView[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  // İki adımlı doğrulama: parola doğruysa ara belirteç tutulur, kod istenir.
  const [twoFactorToken, setTwoFactorToken] = useState<string | null>(null);
  const [code, setCode] = useState('');
  // Kod cihaz limiti öncesi kabul edildiyse (409) yeniden denemede tekrar istenmez.
  const [codeAccepted, setCodeAccepted] = useState(false);
  // Son bilinen işletme adı; yoksa kurulumun ürün adı (beyaz etiket).
  const stored = getBrand();
  const brand = stored === 'ERP' ? branding.productName : stored;
  const letter = (brand.trim()[0] ?? 'E').toLocaleUpperCase('tr-TR');
  // Giriş ekranında sekme başlığı da son bilinen işletme adını göstersin.
  useEffect(() => {
    document.title = brand;
  }, [brand]);

  // Caps Lock açıkken parola yanlış yazılmasın diye uyar.
  const checkCaps = (e: KeyboardEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === 'function') setCapsLock(e.getModifierState('CapsLock'));
  };

  async function onSubmit(e: FormEvent, revokeIds?: string[]) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const opts = revokeIds?.length ? { revokeSessionIds: revokeIds } : undefined;
      if (twoFactorToken) {
        await completeTwoFactor(twoFactorToken, codeAccepted ? undefined : code.trim(), opts);
      } else {
        const r = await login(email, password, opts);
        if (r.twoFactorToken) {
          setTwoFactorToken(r.twoFactorToken);
          setPassword('');
          setBusy(false);
          return;
        }
      }
      navigate(safeNext(new URLSearchParams(window.location.search).get('next')) ?? '/plates');
    } catch (err) {
      const e = err as { response?: { status?: number; data?: { code?: string; message?: string; details?: { sessions?: SessionView[] } } } };
      if (e.response?.status === 409 && e.response.data?.code === 'DEVICE_LIMIT') {
        // Cihaz limiti dolu: hangi cihazın oturumunun kapatılacağı seçilir.
        const list = e.response.data.details?.sessions ?? [];
        setChoices(list);
        setPicked([]);
        if (twoFactorToken) setCodeAccepted(true); // kod kabul edildi; yalnız kapatılacak oturum seçilecek
        setError(e.response.data.message ?? 'Açık cihaz limiti dolu.');
        setBusy(false);
        return;
      }
      if (!e.response) {
        // Yanıt yok → sunucuya/ağa ulaşılamadı (yanlış parola DEĞİL).
        setError(
          'Sunucuya (API) ulaşılamıyor. Backend çalışıyor mu / adres doğru mu kontrol edin.',
        );
      } else if (e.response.status === 401 && twoFactorToken) {
        // Yanlış kod ya da ara belirtecin süresi doldu: belirteç ölmüşse parola adımına dönülür.
        const msg = e.response.data?.message ?? '';
        if (/süresi doldu/i.test(msg)) {
          setTwoFactorToken(null);
          setCode('');
          setError('Doğrulama süresi doldu. Lütfen yeniden giriş yapın.');
        } else {
          setError('Doğrulama kodu hatalı. Güncel kodu ya da bir kurtarma kodunu girin.');
        }
      } else if (e.response.status === 401) {
        setError('E-posta veya parola hatalı.');
      } else if (e.response.status === 429) {
        setError('Çok fazla deneme yapıldı. Biraz bekleyip tekrar deneyin.');
      } else {
        setError(`Giriş başarısız (sunucu hatası ${e.response.status}).`);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="glass-page flex min-h-full items-center justify-center bg-gradient-to-br from-slate-50 via-blue-50/40 to-indigo-100/60 px-4 py-10 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950/60">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <div
            className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 text-2xl font-bold text-white shadow-lg shadow-blue-500/25"
            aria-hidden
          >
            {letter}
          </div>
          {branding.logoUrl && stored === 'ERP' ? (
            <img src={branding.logoUrl} alt="" className="mt-4 max-h-14 max-w-[12rem] object-contain" />
          ) : null}
          <h1 className="mt-4 break-words text-2xl font-bold text-slate-900">{brand}</h1>
          <p className="mt-1 text-sm text-slate-500">{PRODUCT_TAGLINE}. Devam etmek için giriş yapın.</p>
        </div>

        {info?.role === 'replica' && (
          <p
            className={`mb-3 rounded-xl px-3 py-2 text-sm ${
              info.ready
                ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                : 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100'
            }`}
            data-replica-note
          >
            {info.ready
              ? '🖥️ Dükkândaki yerel sunucuya bağlanıyorsunuz. İnternet olmasa da çalışır; işlemler merkeze sonra gönderilir.'
              : '🖥️ Yerel sunucu henüz merkezden veri almadı. Eşitleme programının çalıştığından ve merkeze bağlanabildiğinden emin olun; ilk yüklemeden sonra giriş yapılabilir.'}
          </p>
        )}

        <form onSubmit={onSubmit} className="card space-y-4 p-5 shadow-lg sm:p-6">
          {twoFactorToken && (
            <div>
              <label htmlFor="login-code" className="label">
                Doğrulama kodu
              </label>
              <input
                id="login-code"
                className="input text-center font-mono text-lg tracking-widest"
                autoComplete="one-time-code"
                inputMode="text"
                autoFocus
                placeholder="6 haneli kod"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required={!codeAccepted}
              />
              <p className="mt-1.5 text-xs text-slate-500">
                Kimlik doğrulayıcı uygulamanızdaki kodu girin. Telefonunuza erişemiyorsanız bir <b>kurtarma kodu</b> (xxxxx-xxxxx) yazın.
              </p>
              <button
                type="button"
                className="mt-1 text-xs text-blue-700 hover:underline relative before:absolute before:-inset-x-2 before:-inset-y-1 before:content-['']"
                onClick={() => (setTwoFactorToken(null), setCode(''), setCodeAccepted(false), setChoices(null), setError(null))}
              >
                ← Başka hesapla giriş yap
              </button>
            </div>
          )}
          <div className={twoFactorToken ? 'hidden' : undefined}>
            <label htmlFor="login-email" className="label">
              E-posta
            </label>
            <input
              id="login-email"
              className="input"
              type="email"
              placeholder="E-posta"
              autoComplete="username"
              inputMode="email"
              autoCapitalize="none"
              spellCheck={false}
              autoFocus={!twoFactorToken}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required={!twoFactorToken}
            />
          </div>

          <div className={twoFactorToken ? 'hidden' : undefined}>
            <label htmlFor="login-password" className="label">
              Parola
            </label>
            <div className="relative">
              <input
                id="login-password"
                className="input pr-12"
                type={showPassword ? 'text' : 'password'}
                placeholder="Parola"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={checkCaps}
                onKeyUp={checkCaps}
                onBlur={() => setCapsLock(false)}
                aria-describedby={capsLock ? 'login-caps' : undefined}
                required={!twoFactorToken}
              />
              <button
                type="button"
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? 'Parolayı gizle' : 'Parolayı göster'}
                aria-pressed={showPassword}
                title={showPassword ? 'Parolayı gizle' : 'Parolayı göster'}
              >
                <EyeIcon off={showPassword} />
              </button>
            </div>
            {capsLock && (
              <p
                id="login-caps"
                role="status"
                className="mt-1.5 flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-300"
              >
                ⇪ Caps Lock açık — büyük harfle yazıyor olabilirsiniz.
              </p>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
            >
              <span aria-hidden>⚠</span>
              <span>{error}</span>
            </div>
          )}

          {choices && choices.length > 0 && (
            <fieldset className="space-y-2 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-700">
              <legend className="px-1 text-xs font-medium text-slate-500">Kapatılacak oturumları seçin</legend>
              {choices.map((s) => (
                <label key={s.id} className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4"
                    checked={picked.includes(s.id)}
                    onChange={(ev) => setPicked((p) => (ev.target.checked ? [...p, s.id] : p.filter((x) => x !== s.id)))}
                  />
                  <span>
                    <span className="font-medium">{s.deviceLabel}</span> · {s.fullName}
                    <span className="block text-xs text-slate-500">
                      {s.ip || '—'} · son: {new Date(s.lastSeenAt).toLocaleString('tr-TR')}
                    </span>
                  </span>
                </label>
              ))}
              <button
                type="button"
                className="btn-secondary w-full"
                disabled={busy || picked.length === 0}
                onClick={(ev) => void onSubmit(ev as unknown as FormEvent, picked)}
              >
                Seçilenleri kapat ve giriş yap
              </button>
            </fieldset>
          )}

          <button type="submit" className="btn-primary w-full" disabled={busy}>
            {busy ? (
              <>
                <Spinner /> {twoFactorToken ? 'Doğrulanıyor…' : 'Giriş yapılıyor…'}
              </>
            ) : twoFactorToken ? (
              'Doğrula ve giriş yap'
            ) : (
              'Giriş Yap'
            )}
          </button>
        </form>

        <p className="mt-4 text-center text-sm">
          <Link to="/forgot-password" className="font-medium text-blue-700 hover:underline">
            Şifremi unuttum
          </Link>
        </p>
        <p className="mt-2 text-center text-sm text-slate-600">
          Yeni misiniz?{' '}
          <Link to="/register" className="font-medium text-blue-700 hover:underline">
            İşletmenizi kaydedin
          </Link>
        </p>
        <p className="mt-1 text-center text-xs text-slate-500">
          Bir işletmenin çalışanıysanız yöneticinizden davet isteyin.
        </p>
        {(branding.supportEmail || branding.supportPhone || branding.supportUrl) && (
          <p className="mt-3 text-center text-xs text-slate-500">
            Destek:{' '}
            {branding.supportEmail && <a className="hover:underline" href={`mailto:${branding.supportEmail}`}>{branding.supportEmail}</a>}
            {branding.supportPhone && <span> · {branding.supportPhone}</span>}
            {branding.supportUrl && (
              <>
                {' · '}
                <a className="hover:underline" href={branding.supportUrl} target="_blank" rel="noreferrer">
                  {branding.supportUrl.replace(/^https:\/\//, '')}
                </a>
              </>
            )}
          </p>
        )}
      </div>
    </div>
  );
}
