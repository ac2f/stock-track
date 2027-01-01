import { FormatInput } from '../../components/ui/FormatInput';
import { FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { fetchRegistrationOptions, registerBusiness, type RegisterInput } from '../../api/registration.api';
import { fetchLegalCurrent } from '../../api/legal.api';
import { LegalText } from '../legal/LegalText';
import { BusinessFields, businessErrors, Field, invalid, type FieldErrors } from './BusinessFields';
import { Spinner, LoadingBlock } from '../../components/ui/Loading';
import { CustomerRegisterForm } from './CustomerRegisterForm';
import { apiErrorMessage } from '../../lib/toast';
import { passwordProblem } from '../../lib/passwordPolicy';

const EMPTY: RegisterInput = {
  businessName: '',
  ownerName: '',
  email: '',
  phone: '',
  password: '',
  province: '',
  district: '',
  addressLine: '',
  description: '',
  website: '',
  labelIds: [],
  acceptTerms: false,
  ownerKind: 'person',
};

/**
 * Herkese açık işletme kaydı. İşletme kendi BOŞ sistemiyle başlar: deposu,
 * müşterileri, teklifleri başka işletmelerden tamamen ayrıdır. İş kolları
 * yöneticinin tanımladığı etiketlerden seçilir; il/ilçe listeden seçilir.
 */
export function RegisterPage() {
  const { data: options, isLoading, isError } = useQuery({
    queryKey: ['registration-options'],
    queryFn: fetchRegistrationOptions,
    staleTime: 60_000,
  });
  const [form, setForm] = useState<RegisterInput>(EMPTY);
  const [step, setStep] = useState<1 | 2>(1);
  const [tried, setTried] = useState<0 | 1 | 2>(0);
  const [showPassword, setShowPassword] = useState(false);
  const [kind, setKind] = useState<'business' | 'customer'>('business');
  // Yasal metinler (sistem sahibi yayımlar): zorunlular ayrı onay kutusuyla, isteğe bağlılar (pazarlama) ayrıca.
  const legal = useQuery({ queryKey: ['legal', 'current', 'business'], queryFn: () => fetchLegalCurrent('business'), staleTime: 60_000, retry: false });
  const [legalOk, setLegalOk] = useState<Record<string, boolean>>({});
  const legalDocs = legal.data ?? [];
  useEffect(() => {
    document.title = 'İşletme kaydı';
  }, []);

  const mut = useMutation({
    mutationFn: (input: RegisterInput) =>
      registerBusiness({
        ...input,
        companyName: input.ownerKind === 'company' ? input.companyName?.trim() : undefined,
        businessPhone: input.businessPhone?.trim() || undefined,
        addressLine: input.addressLine?.trim() || undefined,
        description: input.description?.trim() || undefined,
        website: input.website?.trim() || undefined,
        acceptedLegal: legalDocs.filter((d) => legalOk[d.id]).map((d) => d.id),
      }),
    onSuccess: (res) => {
      // Hemen etkinleştiyse oturum anahtarları kaydedildi: uygulamayı baştan aç.
      if (res.status === 'active') window.location.assign('/');
    },
  });

  const set = <K extends keyof RegisterInput>(key: K, value: RegisterInput[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const company = form.ownerKind === 'company';
  const ownerErrors: FieldErrors = {
    ...(company && (form.companyName ?? '').trim().length < 2 ? { companyName: 'Firma ünvanını yazın.' } : {}),
    ...(form.ownerName.trim().length < 2 ? { ownerName: company ? 'Yetkili kişiyi yazın.' : 'Adınızı ve soyadınızı yazın.' } : {}),
    ...(form.phone.replace(/\D/g, '').length < 7 ? { phone: 'Telefon numarasını yazın.' } : {}),
    ...(/\S+@\S+\.\S+/.test(form.email) ? {} : { email: 'Geçerli bir e-posta yazın.' }),
    ...(passwordProblem(form.password) ? { password: passwordProblem(form.password)! } : {}),
  };
  const missingLegal = legalDocs.filter((d) => d.required && !legalOk[d.id]).map((d) => d.id);
  const shopErrors: FieldErrors = {
    ...businessErrors(form),
    ...(form.acceptTerms ? {} : { acceptTerms: 'Devam etmek için onaylayın.' }),
    ...(missingLegal.length ? { legal: 'Zorunlu metinleri onaylayın.' } : {}),
  };
  // Hatalar yalnız denendikten sonra görünür; alan düzelince kaybolur.
  const errors = tried === step ? (step === 1 ? ownerErrors : shopErrors) : {};

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(step);
    if (Object.keys(step === 1 ? ownerErrors : shopErrors).length) return;
    if (step === 1) {
      setStep(2);
      window.scrollTo({ top: 0 });
    } else if (!mut.isPending) mut.mutate(form);
  };

  if (mut.data?.status === 'pending') {
    return (
      <Shell>
        <div className="card space-y-3 p-6 text-center shadow-lg">
          <div className="text-4xl" aria-hidden>
            ✅
          </div>
          <h1 className="text-xl font-bold">Kaydınız alındı</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">{mut.data.message}</p>
          <p className="rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-900/50">
            <b>{mut.data.shop.name}</b>
            <br />
            <span className="text-slate-500">{form.email}</span>
          </p>
          <Link to="/login" className="btn-primary w-full">
            Giriş sayfasına dön
          </Link>
        </div>
      </Shell>
    );
  }

  const toggle = (
    <div className="mb-4 flex gap-2" role="radiogroup" aria-label="Hesap türü">
      {(
        [
          ['business', 'İşletmeyim'],
          ['customer', 'Müşteriyim'],
        ] as const
      ).map(([k, label]) => (
        <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={`min-h-[44px] flex-1 rounded-xl border text-sm font-semibold ${kind === k ? 'border-blue-600 bg-blue-50 text-blue-800 dark:bg-blue-950/40 dark:text-blue-200' : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800'}`}>
          {label}
        </button>
      ))}
    </div>
  );

  if (kind === 'customer') {
    return (
      <Shell>
        <div className="mb-4 text-center">
          <h1 className="text-2xl font-bold text-slate-900">Müşteri hesabı açın</h1>
        </div>
        {toggle}
        <CustomerRegisterForm mode={options?.customerRegistration} />
        <p className="mt-4 text-center text-sm text-slate-600">
          Zaten hesabınız var mı?{' '}
          <Link to="/login" className="font-medium text-blue-700 hover:underline">
            Giriş yapın
          </Link>
        </p>
      </Shell>
    );
  }

  return (
    <Shell>
      {toggle}
      <div className="mb-5 text-center">
        <h1 className="text-2xl font-bold text-slate-900">İşletmenizi kaydedin</h1>
        <p className="mt-1 text-sm text-slate-500">
          Stok takip ve iş yönetimi aracı: stok, cari, teklif ve üretim takibi için kendinize ait, boş bir sistem açılır.
          {options && options.trialDays > 0 && ` İlk ${options.trialDays} gün deneme süresidir.`}
        </p>
      </div>

      {isLoading && (
        <LoadingBlock rows={4} />
      )}
      {isError && (
        <p role="alert" className="card text-sm text-red-700">
          Kayıt formu yüklenemedi. Bağlantınızı kontrol edip sayfayı yenileyin.
        </p>
      )}
      {options && !options.open && (
        <p role="alert" className="card text-sm text-amber-800 dark:text-amber-200">
          Yeni işletme kaydı şu an kapalı. Lütfen sistem yöneticisiyle iletişime geçin.
        </p>
      )}

      {options?.open && (
        <form onSubmit={submit} className="card space-y-5 p-5 shadow-lg sm:p-6" noValidate>
          <ol className="grid grid-cols-2 gap-2 text-sm" aria-label="Kayıt adımları">
            {(['Sahip bilgileri', 'İşletme bilgileri'] as const).map((t, i) => (
              <li key={t} aria-current={step === i + 1 ? 'step' : undefined} className={`border-b-2 pb-1.5 ${step === i + 1 ? 'border-blue-600 font-semibold' : 'border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400'}`}>
                {i + 1}. {t}
              </li>
            ))}
          </ol>

          {step === 1 && (
            <div className="space-y-3">
              <div className="flex gap-2" role="radiogroup" aria-label="Sahip türü">
                {(
                  [
                    ['person', 'Şahıs'],
                    ['company', 'Firma'],
                  ] as const
                ).map(([k, label]) => (
                  <button key={k} type="button" role="radio" aria-checked={form.ownerKind === k} onClick={() => set('ownerKind', k)} className={`min-h-[40px] flex-1 rounded-lg border text-sm font-medium ${form.ownerKind === k ? 'border-blue-600 bg-blue-50 text-blue-800 dark:bg-blue-950/40 dark:text-blue-200' : 'border-slate-200 dark:border-slate-700'}`}>
                    {label}
                  </button>
                ))}
              </div>
              {company && (
                <Field label="Firma ünvanı" required error={errors.companyName}>
                  <input className="input" value={form.companyName ?? ''} onChange={(e) => set('companyName', e.target.value)} autoComplete="organization" maxLength={160} {...invalid(errors.companyName)} />
                </Field>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label={company ? 'Yetkili kişi' : 'Ad soyad'} required error={errors.ownerName}>
                  <input className="input" value={form.ownerName} onChange={(e) => set('ownerName', e.target.value)} autoComplete="name" maxLength={120} {...invalid(errors.ownerName)} />
                </Field>
                <Field label="Telefon" required error={errors.phone}>
                  <FormatInput kind="phone" className="input" type="tel" inputMode="tel" value={form.phone} onChange={(e) => set('phone', e.target.value)} autoComplete="tel" placeholder="05xx xxx xx xx" maxLength={40} {...invalid(errors.phone)} />
                </Field>
                <Field label="E-posta (giriş adı)" required error={errors.email}>
                  <FormatInput kind="email" className="input" type="email" inputMode="email" autoCapitalize="none" spellCheck={false} value={form.email} onChange={(e) => set('email', e.target.value)} autoComplete="username" maxLength={160} {...invalid(errors.email)} />
                </Field>
                <Field label="Parola (en az 10 karakter, harf ve rakam)" required error={errors.password}>
                  <div className="relative">
                    <input className="input pr-16" type={showPassword ? 'text' : 'password'} value={form.password} onChange={(e) => set('password', e.target.value)} autoComplete="new-password" maxLength={100} {...invalid(errors.password)} />
                    <button type="button" className="absolute inset-y-0 right-0 flex w-14 items-center justify-center text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200" onClick={() => setShowPassword((v) => !v)} aria-pressed={showPassword}>
                      {showPassword ? 'Gizle' : 'Göster'}
                    </button>
                  </div>
                </Field>
              </div>
              <button type="submit" className="btn-primary w-full">
                Devam
              </button>
            </div>
          )}

          {step === 2 && (
            <>
          <BusinessFields value={form} onChange={(patch) => setForm((f) => ({ ...f, ...patch }))} labels={options.labels} errors={errors} />
          <div className="grid grid-cols-1 gap-3">
            <Field label="Web sitesi (isteğe bağlı)">
              <FormatInput kind="website" className="input" inputMode="url" autoCapitalize="none" value={form.website ?? ''} onChange={(e) => set('website', e.target.value)} maxLength={200} />
            </Field>
            <Field label="Kısa tanıtım (isteğe bağlı, rehberde görünür)">
              <textarea className="input min-h-[72px] py-2" value={form.description ?? ''} onChange={(e) => set('description', e.target.value)} maxLength={1000} />
            </Field>
          </div>

          <label data-st-invalid={errors.acceptTerms ? '' : undefined} className={`flex items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-900/50 ${errors.acceptTerms ? 'ring-2 ring-red-500' : ''}`}>
            <input
              type="checkbox"
              className="mt-0.5 h-5 w-5 shrink-0"
              checked={form.acceptTerms}
              onChange={(e) => set('acceptTerms', e.target.checked)}
            />
            <span>
              İşletme bilgilerimin (ad, il/ilçe, iletişim, iş kolu, makineler) diğer kayıtlı işletmelerin
              rehberinde görünmesini ve aynı telefonla kayıtlı müşteriler için işletmeler arası bilgi/borç
              uyarısı ağına katılmayı (tutar paylaşılmaz; Ayarlar'dan kapatılabilir) kabul ediyorum.
            </span>
          </label>

          {legalDocs.map((d) => (
            <div key={d.id} className="space-y-1">
              <LegalText doc={d} />
              <label data-st-invalid={errors.legal && missingLegal.includes(d.id) ? '' : undefined} className={`flex items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-900/50 ${errors.legal && missingLegal.includes(d.id) ? 'ring-2 ring-red-500' : ''}`}>
                <input
                  type="checkbox"
                  className="mt-0.5 h-5 w-5 shrink-0"
                  checked={!!legalOk[d.id]}
                  onChange={(e) => setLegalOk((o) => ({ ...o, [d.id]: e.target.checked }))}
                />
                <span>
                  {d.title} metnini okudum{d.required ? ', kabul ediyorum.' : ' ve izin veriyorum (isteğe bağlı; istediğim zaman geri alabilirim).'}
                </span>
              </label>
            </div>
          ))}

          {mut.isError && (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              ⚠ {apiErrorMessage(mut.error, 'Kayıt tamamlanamadı. Lütfen tekrar deneyin.')}
            </p>
          )}

          <div className="flex gap-2">
            <button type="button" className="btn-secondary" onClick={() => setStep(1)} disabled={mut.isPending}>
              ‹ Geri
            </button>
            <button type="submit" className="btn-primary flex-1" disabled={mut.isPending}>
              {mut.isPending ? (
                <>
                  <Spinner /> Kaydediliyor…
                </>
              ) : (
                'Kaydı tamamla'
              )}
            </button>
          </div>
            </>
          )}
        </form>
      )}

      <p className="mt-4 text-center text-sm text-slate-600">
        Zaten hesabınız var mı?{' '}
        <Link to="/login" className="font-medium text-blue-700 hover:underline">
          Giriş yapın
        </Link>
      </p>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="glass-page flex min-h-full items-start justify-center bg-gradient-to-br from-slate-50 via-blue-50/40 to-indigo-100/60 px-4 py-8 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950/60 sm:items-center">
      <div className="w-full max-w-2xl">{children}</div>
    </div>
  );
}
