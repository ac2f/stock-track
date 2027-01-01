import { FormatInput } from '../../components/ui/FormatInput';
import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { fetchLegalCurrent } from '../../api/legal.api';
import { registerCustomer, type RegisterCustomerInput } from '../../api/registration.api';
import { LocationPicker } from '../../components/network/LocationPicker';
import { Spinner } from '../../components/ui/Loading';
import { apiErrorMessage } from '../../lib/toast';
import { passwordProblem } from '../../lib/passwordPolicy';
import { LegalText } from '../legal/LegalText';

const EMPTY: RegisterCustomerInput = {
  accountType: 'individual',
  fullName: '',
  companyName: '',
  taxId: '',
  taxOffice: '',
  phone: '',
  email: '',
  password: '',
  province: '',
  district: '',
  acceptKvkk: false,
};

/** Müşteri hesabı kaydı (sektör dışı): dükkân açılmaz; teklif ister, tekliflerini onaylar. */
export function CustomerRegisterForm({ mode }: { mode: 'open' | 'approval' | 'closed' | undefined }) {
  const [f, setF] = useState<RegisterCustomerInput>(EMPTY);
  const set = <K extends keyof RegisterCustomerInput>(k: K, v: RegisterCustomerInput[K]) => setF((x) => ({ ...x, [k]: v }));
  // Yayımlanmış müşteri metinleri (koşullar + aydınlatma): her zorunlu metin ayrıca işaretlenir, sürümü kayda yazılır.
  const legal = useQuery({ queryKey: ['legal', 'current', 'customer'], queryFn: () => fetchLegalCurrent('customer'), staleTime: 60_000, retry: false });
  const legalDocs = legal.data ?? [];
  const [legalOk, setLegalOk] = useState<Record<string, boolean>>({});
  const mut = useMutation({
    mutationFn: (i: RegisterCustomerInput) =>
      registerCustomer({ ...i, acceptedLegal: legalDocs.filter((d) => legalOk[d.id]).map((d) => d.id), companyName: i.companyName?.trim() || undefined, taxId: i.taxId?.trim() || undefined, taxOffice: i.taxOffice?.trim() || undefined }),
    onSuccess: (r) => {
      if (r.status === 'active') window.location.assign('/');
    },
  });
  const corporate = f.accountType === 'corporate';
  const ready =
    f.fullName.trim().length >= 2 &&
    (!corporate || (f.companyName ?? '').trim().length >= 2) &&
    /\S+@\S+\.\S+/.test(f.email) &&
    f.phone.replace(/\D/g, '').length >= 10 &&
    !passwordProblem(f.password) &&
    !!f.province &&
    !!f.district &&
    f.acceptKvkk &&
    legalDocs.every((d) => !d.required || legalOk[d.id]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (ready && !mut.isPending) mut.mutate(f);
  };

  if (mode === 'closed') {
    return (
      <p role="alert" className="card text-sm text-amber-800 dark:text-amber-200">
        Müşteri kaydı şu an kapalı. Lütfen daha sonra tekrar deneyin.
      </p>
    );
  }
  if (mut.data?.status === 'pending') {
    return (
      <div className="card space-y-3 p-6 text-center shadow-lg">
        <h2 className="text-xl font-bold">Kaydınız alındı</h2>
        <p className="text-sm text-slate-600 dark:text-slate-300">{mut.data.message}</p>
        <Link to="/login" className="btn-primary w-full">
          Giriş sayfasına dön
        </Link>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="card space-y-4 p-5 shadow-lg sm:p-6" noValidate>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        Tabela, baskı ya da uygulama yaptırmak için işletmelerden teklif isteyin, teklifleri onaylayın ve siparişinizi izleyin.
        {mode === 'approval' && ' Hesabınız yönetici onayından sonra açılır.'}
      </p>
      <div className="flex gap-2" role="radiogroup" aria-label="Hesap türü">
        {(['individual', 'corporate'] as const).map((t) => (
          <button key={t} type="button" role="radio" aria-checked={f.accountType === t} onClick={() => set('accountType', t)} className={`min-h-[44px] flex-1 rounded-xl border text-sm font-medium ${f.accountType === t ? 'border-blue-600 bg-blue-50 text-blue-800 dark:bg-blue-950/40 dark:text-blue-200' : 'border-slate-200 dark:border-slate-700'}`}>
            {t === 'individual' ? 'Bireysel' : 'Kurumsal'}
          </button>
        ))}
      </div>
      <label className="block">
        <span className="label">Ad soyad *</span>
        <input className="input" autoComplete="name" maxLength={120} value={f.fullName} onChange={(e) => set('fullName', e.target.value)} />
      </label>
      {corporate && (
        <label className="block">
          <span className="label">Unvan *</span>
          <input className="input" autoComplete="organization" maxLength={160} value={f.companyName} onChange={(e) => set('companyName', e.target.value)} />
        </label>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="label">Telefon *</span>
          <FormatInput kind="phone" className="input" type="tel" autoComplete="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} />
        </label>
        <label className="block">
          <span className="label">E-posta *</span>
          <FormatInput kind="email" className="input" type="email" autoComplete="email" maxLength={160} value={f.email} onChange={(e) => set('email', e.target.value)} />
        </label>
      </div>
      <label className="block">
        <span className="label">Parola * (en az 10 karakter, harf ve rakam)</span>
        <input className="input" type="password" autoComplete="new-password" maxLength={100} value={f.password} onChange={(e) => set('password', e.target.value)} />
      </label>
      <LocationPicker province={f.province} district={f.district} required idPrefix="creg" onChange={(province, district) => setF((x) => ({ ...x, province, district }))} />
      <details className="text-sm">
        <summary className="cursor-pointer font-medium">Vergi bilgileri (isteğe bağlı)</summary>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="label">Vergi no / T.C. kimlik no</span>
            <input className="input" inputMode="numeric" maxLength={11} value={f.taxId} onChange={(e) => set('taxId', e.target.value.replace(/\D/g, ''))} />
          </label>
          <label className="block">
            <span className="label">Vergi dairesi</span>
            <input className="input" value={f.taxOffice} onChange={(e) => set('taxOffice', e.target.value)} />
          </label>
        </div>
        <p className="mt-1 text-xs text-slate-500">Yalnız işletmenin kaydı için; bir işletmeyle paylaşmayı her talepte siz seçersiniz.</p>
      </details>
      {legalDocs.map((d) => (
        <div key={d.id} className="space-y-2">
          <LegalText doc={d} />
          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 h-5 w-5 shrink-0"
              checked={!!legalOk[d.id]}
              onChange={(e) => setLegalOk((o) => ({ ...o, [d.id]: e.target.checked }))}
            />
            <span>
              {d.title} metnini okudum{d.required ? ', kabul ediyorum. *' : ' (isteğe bağlı).'}
            </span>
          </label>
        </div>
      ))}
      <label className="flex items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-900/50">
        <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" checked={f.acceptKvkk} onChange={(e) => set('acceptKvkk', e.target.checked)} />
        <span>Aydınlatma metnini okudum; taleplerimin ve iletişim bilgilerimin seçtiğim işletmeye iletileceğini anladım. *</span>
      </label>
      {mut.isError && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          ⚠ {apiErrorMessage(mut.error, 'Kayıt tamamlanamadı. Lütfen tekrar deneyin.')}
        </p>
      )}
      <button type="submit" className="btn-primary w-full" disabled={!ready || mut.isPending}>
        {mut.isPending ? (
          <>
            <Spinner /> Kaydediliyor…
          </>
        ) : (
          'Hesabımı aç'
        )}
      </button>
    </form>
  );
}
