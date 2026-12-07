import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { security } from '../../api/security.api';
import { Spinner } from '../../components/ui/Loading';
import { useAuth } from '../../context/AuthContext';
import { groupSecret, passwordChecks, passwordProblem, PASSWORD_RULE_TEXT } from '../../lib/passwordPolicy';
import { apiErrorMessage, toast } from '../../lib/toast';

function Rule({ ok, children }: { ok: boolean; children: string }) {
  return (
    <li className={ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-500'}>
      {ok ? '✓' : '○'} {children}
    </li>
  );
}

/** Yeni parola alanı + anlık kural listesi (sunucu kuralıyla aynı: uzunluk, harf, rakam; yaygın parola sunucuda). */
export function NewPasswordField({ value, onChange, id }: { value: string; onChange: (v: string) => void; id: string }) {
  const c = passwordChecks(value);
  return (
    <div>
      <input
        id={id}
        className="input"
        type="password"
        autoComplete="new-password"
        placeholder="Yeni parola"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby={`${id}-rules`}
      />
      <ul id={`${id}-rules`} className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-xs">
        <Rule ok={c.length}>en az 10 karakter</Rule>
        <Rule ok={c.letter}>harf</Rule>
        <Rule ok={c.digit}>rakam</Rule>
      </ul>
    </div>
  );
}

function PasswordCard() {
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [revokeOthers, setRevokeOthers] = useState(true);
  const change = useMutation({
    mutationFn: () => security.changePassword(cur, next, revokeOthers),
    onSuccess: (r) => {
      setCur('');
      setNext('');
      toast.success('Parola değişti', r.revokedSessions ? `Diğer cihazlardaki ${r.revokedSessions} oturum kapandı.` : undefined);
    },
    onError: (e) => toast.error('Parola değişmedi', apiErrorMessage(e)),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const problem = passwordProblem(next);
    if (problem) return toast.error('Parola kuralına uymuyor', problem);
    if (cur) change.mutate();
  };
  return (
    <form className="card space-y-3" onSubmit={submit}>
      <h2 className="text-base font-semibold">Parola değiştir</h2>
      <input className="input" type="password" autoComplete="current-password" placeholder="Mevcut parola" value={cur} onChange={(e) => setCur(e.target.value)} />
      <NewPasswordField id="sec-new-pw" value={next} onChange={setNext} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="h-4 w-4" checked={revokeOthers} onChange={(e) => setRevokeOthers(e.target.checked)} />
        Diğer cihazlardaki oturumları kapat
      </label>
      <p className="text-xs text-slate-500">{PASSWORD_RULE_TEXT}</p>
      <button className="btn-primary" disabled={change.isPending || !cur || !next}>
        {change.isPending && <Spinner />} Parolayı değiştir
      </button>
    </form>
  );
}

/** Kurtarma kodları: yalnız bir kez gösterilir; kopyalanıp saklanmalıdır. */
function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const text = codes.join('\n');
  return (
    <div className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-700 dark:bg-amber-950/30" role="alert">
      <p className="font-medium">Kurtarma kodlarınız — bu ekran bir daha gösterilmez.</p>
      <p className="text-xs text-slate-600 dark:text-slate-300">
        Telefonunuza erişemezseniz her kod bir kez kullanılabilir. Güvenli bir yere (parola yöneticisi, basılı kâğıt) kaydedin.
      </p>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono text-sm" data-recovery-codes>
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn-secondary btn-sm"
          onClick={() => void navigator.clipboard?.writeText(text).then(() => toast.success('Kodlar panoya kopyalandı'), () => toast.error('Kopyalanamadı'))}
        >
          Kopyala
        </button>
        <button
          type="button"
          className="btn-secondary btn-sm"
          onClick={() => {
            const url = URL.createObjectURL(new Blob([`Kurtarma kodları\n\n${text}\n`], { type: 'text/plain' }));
            const a = document.createElement('a');
            a.href = url;
            a.download = 'kurtarma-kodlari.txt';
            a.click();
            URL.revokeObjectURL(url);
          }}
        >
          Dosya olarak indir
        </button>
        <button type="button" className="btn-primary btn-sm" onClick={onDone}>
          Kodları kaydettim
        </button>
      </div>
    </div>
  );
}

function TwoFactorCard({ enabled, codesLeft }: { enabled: boolean; codesLeft: number }) {
  const qc = useQueryClient();
  const { refreshMe } = useAuth();
  const [step, setStep] = useState<'idle' | 'password' | 'scan' | 'disable' | 'regen'>('idle');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [setup, setSetup] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const done = () => {
    setStep('idle');
    setPassword('');
    setCode('');
    setSetup(null);
    void qc.invalidateQueries({ queryKey: ['security'] });
    void refreshMe();
  };
  const begin = useMutation({
    mutationFn: () => security.twoFactorSetup(password),
    onSuccess: (s) => {
      setSetup(s);
      setStep('scan');
      setPassword('');
    },
    onError: (e) => toast.error('Kurulum başlatılamadı', apiErrorMessage(e)),
  });
  const enable = useMutation({
    mutationFn: () => security.twoFactorEnable(code),
    onSuccess: (r) => {
      setCodes(r.recoveryCodes);
      toast.success('İki adımlı doğrulama açıldı');
      done();
    },
    onError: (e) => toast.error('Kod doğrulanamadı', apiErrorMessage(e)),
  });
  const disable = useMutation({
    mutationFn: () => security.twoFactorDisable(password, code),
    onSuccess: () => {
      toast.success('İki adımlı doğrulama kapatıldı');
      done();
    },
    onError: (e) => toast.error('Kapatılamadı', apiErrorMessage(e)),
  });
  const regen = useMutation({
    mutationFn: () => security.recoveryCodes(password, code),
    onSuccess: (r) => {
      setCodes(r.recoveryCodes);
      done();
    },
    onError: (e) => toast.error('Kodlar yenilenemedi', apiErrorMessage(e)),
  });
  const cancel = () => {
    setStep('idle');
    setPassword('');
    setCode('');
    setSetup(null);
  };

  return (
    <section className="card space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">İki adımlı doğrulama</h2>
          <p className="text-xs text-slate-500">
            Girişte paroladan sonra telefonunuzdaki kimlik doğrulayıcı uygulamanın (Google Authenticator, Microsoft Authenticator, Aegis …) 6 haneli kodu istenir.
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${enabled ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>
          {enabled ? 'Açık' : 'Kapalı'}
        </span>
      </div>

      {codes && <RecoveryCodes codes={codes} onDone={() => setCodes(null)} />}

      {step === 'idle' && !enabled && (
        <button className="btn-primary" onClick={() => setStep('password')}>
          Kur
        </button>
      )}
      {step === 'idle' && enabled && (
        <div className="space-y-2">
          <p className="text-sm">Kalan kurtarma kodu: <b>{codesLeft}</b>{codesLeft <= 3 && <span className="text-amber-700"> — az kaldı, yenileyin.</span>}</p>
          <div className="flex flex-wrap gap-2">
            <button className="btn-secondary" onClick={() => setStep('regen')}>Kurtarma kodlarını yenile</button>
            <button className="btn-danger-soft" onClick={() => setStep('disable')}>Kapat</button>
          </div>
        </div>
      )}

      {step === 'password' && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (password) begin.mutate();
          }}
        >
          <p className="text-sm">Devam etmek için parolanızı girin.</p>
          <input className="input" type="password" autoComplete="current-password" placeholder="Parola" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
          <div className="flex gap-2">
            <button className="btn-primary" disabled={begin.isPending || !password}>{begin.isPending && <Spinner />} Devam</button>
            <button type="button" className="btn-secondary" onClick={cancel}>Vazgeç</button>
          </div>
        </form>
      )}

      {step === 'scan' && setup && (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (code.trim()) enable.mutate();
          }}
        >
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            <li>
              Kimlik doğrulayıcı uygulamanızda <b>anahtar girerek hesap ekle</b> seçeneğini açın ve bu anahtarı yazın (zaman tabanlı):
              <div className="mt-1 select-all break-all rounded-lg bg-slate-100 px-3 py-2 font-mono text-base tracking-wider dark:bg-slate-800" data-totp-secret>
                {groupSecret(setup.secret)}
              </div>
            </li>
            <li>
              Uygulamanız adres (otpauth://) kabul ediyorsa:
              <details className="mt-1 text-xs">
                <summary className="cursor-pointer text-blue-700">Adresi göster</summary>
                <div className="mt-1 select-all break-all rounded-lg bg-slate-100 px-3 py-2 font-mono dark:bg-slate-800">{setup.otpauthUri}</div>
              </details>
            </li>
            <li>Uygulamanın gösterdiği 6 haneli kodu girin:</li>
          </ol>
          <input className="input max-w-[12rem] text-center font-mono text-lg tracking-widest" inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder="000000" value={code} onChange={(e) => setCode(e.target.value)} autoFocus />
          <div className="flex gap-2">
            <button className="btn-primary" disabled={enable.isPending || !code.trim()}>{enable.isPending && <Spinner />} Doğrula ve aç</button>
            <button type="button" className="btn-secondary" onClick={cancel}>Vazgeç</button>
          </div>
        </form>
      )}

      {(step === 'disable' || step === 'regen') && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (password && code.trim()) (step === 'disable' ? disable : regen).mutate();
          }}
        >
          <p className="text-sm">
            {step === 'disable' ? 'Kapatmak için parolanızı ve güncel kodu (ya da bir kurtarma kodunu) girin.' : 'Yeni kodlar eskilerini geçersiz kılar. Parolanızı ve güncel kodu girin.'}
          </p>
          <input className="input" type="password" autoComplete="current-password" placeholder="Parola" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
          <input className="input" autoComplete="one-time-code" placeholder="6 haneli kod ya da kurtarma kodu" value={code} onChange={(e) => setCode(e.target.value)} />
          <div className="flex gap-2">
            <button className={step === 'disable' ? 'btn-danger-soft' : 'btn-primary'} disabled={disable.isPending || regen.isPending || !password || !code.trim()}>
              {step === 'disable' ? 'Kapat' : 'Yeni kodlar üret'}
            </button>
            <button type="button" className="btn-secondary" onClick={cancel}>Vazgeç</button>
          </div>
        </form>
      )}
    </section>
  );
}

function EmailCard({ email, verified }: { email: string; verified: boolean }) {
  const resend = useMutation({
    mutationFn: security.resendVerification,
    onSuccess: (r) => toast.success(r.alreadyVerified ? 'Adres zaten doğrulanmış' : 'Doğrulama bağlantısı gönderildi', r.alreadyVerified ? undefined : `${email} adresini kontrol edin.`),
    onError: (e) => toast.error('Gönderilemedi', apiErrorMessage(e)),
  });
  return (
    <section className="card flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-base font-semibold">E-posta adresi</h2>
        <p className="truncate text-sm">{email}</p>
        <p className={`text-xs ${verified ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}`}>
          {verified ? '✓ Doğrulandı' : 'Doğrulanmadı — şifre sıfırlama ve güvenlik uyarıları bu adrese gider.'}
        </p>
      </div>
      {!verified && (
        <button className="btn-secondary" disabled={resend.isPending} onClick={() => resend.mutate()}>
          {resend.isPending && <Spinner />} Doğrulama bağlantısını yeniden gönder
        </button>
      )}
    </section>
  );
}

/**
 * Hesap güvenliği: parola, iki adımlı doğrulama, e-posta doğrulaması. İşletme personeli ve müşteri hesabı
 * aynı bileşeni kullanır (`devicesLink`: Cihazlarım yalnız işletme hesabında vardır).
 */
export function SecurityPanel({ devicesLink = false }: { devicesLink?: boolean }) {
  const { data, isLoading, isError } = useQuery({ queryKey: ['security'], queryFn: security.status, retry: false });
  return (
    <div className="space-y-4">
      {isLoading && <p className="text-sm text-slate-500">Yükleniyor…</p>}
      {isError && <p className="text-sm text-red-600">Güvenlik durumu okunamadı (çevrimdışı olabilirsiniz).</p>}
      {data && <EmailCard email={data.email} verified={data.emailVerified} />}
      <PasswordCard />
      {data && <TwoFactorCard enabled={data.twoFactorEnabled} codesLeft={data.recoveryCodesLeft} />}
      {devicesLink && (
        <Link to="/devices" className="card flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800">
          <span>
            <span className="block text-base font-semibold">💻 Cihazlarım</span>
            <span className="text-xs text-slate-500">Hesabınızın açık olduğu cihazlar; tanımadığınız oturumu kapatın.</span>
          </span>
          <span aria-hidden>›</span>
        </Link>
      )}
    </div>
  );
}
