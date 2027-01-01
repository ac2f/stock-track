import { FormatInput } from '../../components/ui/FormatInput';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { fetchBusinessProfile, updateBusinessProfile, type BusinessProfilePatch } from '../../api/businessProfile.api';
import { dismissSetup, fetchSetup, finishSetup, markSetupStep, type SetupState, type SetupStepKey } from '../../api/stock.api';
import { useAuth } from '../../context/AuthContext';
import { apiErrorMessage, toast } from '../../lib/toast';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingBlock } from '../../components/ui/Loading';
import { PageHeader } from '../../components/ui/PageHeader';
import { CatalogModeCard } from '../materials/CatalogModeCard';
import { ImportPanel } from '../stock/ImportPanel';
import { writeSetupNever } from './setup-rule';

const STEPS: { key: SetupStepKey; title: string; text: string }[] = [
  { key: 'business', title: 'İşletme bilgileri', text: 'Adınız, telefonunuz ve adresiniz belgelerde ve teklifte görünür.' },
  { key: 'catalog', title: 'Katalog kipi', text: 'Malzemeleri yalnız türüyle mi, marka/renk/kalınlıkla mı tutacaksınız?' },
  { key: 'stock', title: 'Depo ve ilk malzemeler', text: 'Elinizdeki malzemeleri Excel ile aktarın ya da tek tek ekleyin.' },
  { key: 'team', title: 'Ekip', text: 'Çalışanlarınızı davet edin ve yetkilerini verin.' },
];

/** İlk kurulum sihirbazı: adım adım, atlanabilir; ilerleme sunucuda tutulur. Ayarlardan yeniden açılır. */
export function SetupWizardPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { isShopAdmin, shop, user } = useAuth();
  // "Bir daha gösterme": kapatırken/bitirirken sunucuya ve bu cihaza yazılır (iki cihazda da otomatik açılmaz).
  const [never, setNever] = useState(false);
  const { data, isLoading } = useQuery({ queryKey: ['shop-setup', shop?.id], queryFn: fetchSetup });
  const [idx, setIdx] = useState<number | null>(null);

  // İlk açılışta: yarım kalan ilk adımdan devam.
  useEffect(() => {
    if (data && idx === null) {
      const first = data.steps.findIndex((s) => !s.done && !s.skipped);
      setIdx(first === -1 ? STEPS.length : first);
    }
  }, [data, idx]);

  const put = (s: SetupState) => qc.setQueryData(['shop-setup', shop?.id], s);
  const mark = useMutation({
    mutationFn: ({ key, action }: { key: SetupStepKey; action: 'done' | 'skip' }) => markSetupStep(key, action),
    onSuccess: (s) => {
      put(s);
      setIdx((i) => (i ?? 0) + 1);
    },
    onError: (e) => toast.error('Kaydedilemedi', apiErrorMessage(e)),
  });
  const finish = useMutation({
    mutationFn: () => finishSetup(never),
    onSuccess: (s) => {
      if (never) writeSetupNever(user?.id, shop?.id);
      put(s);
      toast.success('Kurulum tamamlandı');
      navigate('/');
    },
    onError: (e) => toast.error('Tamamlanamadı', apiErrorMessage(e)),
  });
  const dismiss = useMutation({
    mutationFn: () => dismissSetup(never),
    onSuccess: (s) => {
      if (never) writeSetupNever(user?.id, shop?.id);
      put(s);
      navigate('/');
    },
    onError: (e) => toast.error('Kapatılamadı', apiErrorMessage(e)),
  });

  if (!isShopAdmin) return <EmptyState always icon="🔒" title="Kurulum sihirbazını işletme yöneticisi yönetir" />;
  if (isLoading || !data || idx === null) return <LoadingBlock />;

  const step = STEPS[idx];
  const stateOf = (k: SetupStepKey) => data.steps.find((s) => s.key === k);

  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <PageHeader
        icon="🚀"
        title="İlk kurulum"
        subtitle="Birkaç adımda işletmenizi kullanıma hazırlayın. Her adım atlanabilir; Ayarlar'dan yeniden açabilirsiniz."
        help="kurulum-sihirbazi"
        actions={
          <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
            <label className="flex items-center gap-1.5 text-xs text-slate-600">
              <input type="checkbox" checked={never} onChange={(e) => setNever(e.target.checked)} /> Bir daha gösterme
            </label>
            <button className="btn-ghost btn-sm" disabled={dismiss.isPending} onClick={() => dismiss.mutate()}>Şimdilik kapat</button>
          </div>
        }
      />
      <ol className="flex gap-1 overflow-x-auto text-xs" aria-label="Adımlar">
        {STEPS.map((s, i) => {
          const st = stateOf(s.key);
          return (
            <li key={s.key} className="flex-1">
              <button
                className={`w-full rounded-lg border px-2 py-1.5 text-left ${i === idx ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40' : 'border-slate-200 bg-white'}`}
                onClick={() => setIdx(i)}
              >
                <span aria-hidden>{st?.done ? '✅' : st?.skipped ? '⏭️' : `${i + 1}.`}</span> {s.title}
              </button>
            </li>
          );
        })}
      </ol>

      {step ? (
        <section className="card space-y-3 !p-4">
          <div>
            <h2 className="text-base font-semibold">{idx + 1}. {step.title}</h2>
            <p className="text-sm text-slate-500">{step.text}</p>
          </div>
          {step.key === 'business' && <BusinessStep onSaved={() => mark.mutate({ key: 'business', action: 'done' })} />}
          {step.key === 'catalog' && <CatalogModeCard />}
          {step.key === 'stock' && (
            <div className="space-y-2">
              <ImportPanel initialKind="materials" />
              <p className="text-xs text-slate-500">
                Tek tek eklemek için <Link className="underline" to="/plates">Stok ekranını</Link> kullanın; depoları da oradan yönetirsiniz.
              </p>
            </div>
          )}
          {step.key === 'team' && (
            <p className="text-sm">
              <Link className="btn-secondary btn-sm" to="/team">Ekip ekranını aç</Link>
              <span className="ml-2 text-xs text-slate-500">Çalışan ekleyin, hangi alanları görebileceğini seçin. Sonra buraya dönebilirsiniz.</span>
            </p>
          )}
          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
            {idx > 0 && <button className="btn-ghost" onClick={() => setIdx(idx - 1)}>← Geri</button>}
            <button className="btn-secondary ml-auto" disabled={mark.isPending} onClick={() => mark.mutate({ key: step.key, action: 'skip' })}>Atla</button>
            {step.key !== 'business' && (
              <button className="btn-primary" disabled={mark.isPending} onClick={() => mark.mutate({ key: step.key, action: 'done' })}>Tamam, devam</button>
            )}
          </div>
        </section>
      ) : (
        <section className="card space-y-3 !p-4 text-center">
          <div className="text-3xl" aria-hidden>🎉</div>
          <h2 className="text-base font-semibold">Hazırsınız</h2>
          <p className="text-sm text-slate-500">Atladığınız adımları Ayarlar'dan sihirbazı yeniden açarak tamamlayabilirsiniz.</p>
          <button className="btn-primary" disabled={finish.isPending} onClick={() => finish.mutate()}>Bitir</button>
        </section>
      )}
    </div>
  );
}

function BusinessStep({ onSaved }: { onSaved: () => void }) {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['business-profile'], queryFn: fetchBusinessProfile });
  const [form, setForm] = useState<BusinessProfilePatch>({});
  const val = <K extends keyof BusinessProfilePatch>(k: K): string => (form[k] ?? data?.[k as keyof typeof data] ?? '') as string;
  const set = (k: keyof BusinessProfilePatch) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const save = useMutation({
    mutationFn: () => updateBusinessProfile(form),
    onSuccess: (p) => {
      qc.setQueryData(['business-profile'], p);
      onSaved();
    },
    onError: (e) => toast.error('Kaydedilemedi', apiErrorMessage(e)),
  });
  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-xs"><span className="label">İşletme adı</span><input className="input" value={val('name')} onChange={set('name')} maxLength={120} /></label>
        <label className="text-xs"><span className="label">Yetkili kişi</span><input className="input" value={val('contactPerson')} onChange={set('contactPerson')} maxLength={120} /></label>
        <label className="text-xs"><span className="label">Telefon</span><FormatInput kind="phone" className="input" value={val('phone')} onChange={set('phone')} maxLength={30} /></label>
        <label className="text-xs"><span className="label">E-posta</span><FormatInput kind="email" className="input" value={val('email')} onChange={set('email')} maxLength={120} /></label>
        <label className="text-xs"><span className="label">İl</span><input className="input" value={val('province')} onChange={set('province')} maxLength={60} /></label>
        <label className="text-xs"><span className="label">İlçe</span><input className="input" value={val('district')} onChange={set('district')} maxLength={60} /></label>
      </div>
      <label className="block text-xs"><span className="label">Adres</span><input className="input" value={val('addressLine')} onChange={set('addressLine')} maxLength={240} /></label>
      <p className="text-xs text-slate-500">Kimlik ve iletişim bilgileri sistem yöneticisinin onayından sonra geçerli olabilir.</p>
      <button className="btn-primary" disabled={save.isPending} onClick={() => (Object.keys(form).length ? save.mutate() : onSaved())}>Kaydet ve devam</button>
    </div>
  );
}
