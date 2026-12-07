import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchBrandingAdmin, fetchLicense, saveBranding, saveLicense, type Branding } from '../../api/licensing.api';
import { LoadingBlock, Spinner } from '../../components/ui/Loading';
import { IssuedLicensesPanel } from './IssuedLicensesPanel';
import { apiErrorMessage, toast } from '../../lib/toast';

const MODE: Record<string, { label: string; cls: string }> = {
  unlicensed: { label: 'Lisanssız (sınırsız çalışır)', cls: 'bg-slate-100 text-slate-700' },
  licensed: { label: 'Lisanslı', cls: 'bg-emerald-100 text-emerald-800' },
  expired: { label: 'Süresi doldu: salt okunur', cls: 'bg-red-100 text-red-800' },
  restricted: { label: 'Lisans yok: salt okunur', cls: 'bg-red-100 text-red-800' },
};

/** Kurulum lisansı (imzalı anahtar) durumu ve beyaz etiket (ürün adı, logo, destek iletişimi). */
export function LicenseTab() {
  return (
    <div className="space-y-4">
      <LicenseCard />
      <IssuedLicensesPanel />
      <BrandingCard />
    </div>
  );
}

function LicenseCard() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['platform', 'license'], queryFn: fetchLicense });
  const [key, setKey] = useState('');
  const save = useMutation({
    mutationFn: (k: string) => saveLicense(k),
    onSuccess: (s) => {
      qc.setQueryData(['platform', 'license'], s);
      setKey('');
      toast.success('Lisans güncellendi');
    },
    onError: (e) => toast.error('Lisans kaydedilemedi', apiErrorMessage(e)),
  });
  if (!data) return <LoadingBlock rows={2} />;
  const m = MODE[data.mode];
  return (
    <section className="card space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-semibold">Kurulum lisansı</h2>
        <span className={`badge ${m.cls}`}>{m.label}</span>
      </div>
      {data.valid ? (
        <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          <div><dt className="inline text-slate-500">Lisans sahibi: </dt><dd className="inline font-medium">{data.licensee}</dd></div>
          <div><dt className="inline text-slate-500">Lisans no: </dt><dd className="inline">{data.licenseId}</dd></div>
          <div><dt className="inline text-slate-500">İşletme: </dt><dd className="inline">{data.businessCount} / {data.maxBusinesses ?? '∞'}</dd></div>
          <div>
            <dt className="inline text-slate-500">Bitiş: </dt>
            <dd className="inline">{data.expiresAt ?? 'süresiz'}{data.daysLeft !== null ? ` (${data.daysLeft < 0 ? `${-data.daysLeft} gün önce bitti` : `${data.daysLeft} gün kaldı`})` : ''}</dd>
          </div>
          <div className="sm:col-span-2"><dt className="inline text-slate-500">İzinli özellikler: </dt><dd className="inline">{data.features ? data.features.join(', ') || '—' : 'hepsi'}</dd></div>
        </dl>
      ) : (
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {data.required ? 'Bu kurulumda lisans zorunlu (LICENSE_REQUIRED=true) ve geçerli lisans yok: sistem salt okunur.' : 'Geçerli lisans girilmedi; kurulum sınırsız çalışıyor.'}
          {data.error ? ` (${data.error})` : ''}
        </p>
      )}
      {!data.publicKeyConfigured && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-900/30 dark:text-amber-100">
          Doğrulama anahtarı (açık anahtar) tanımlı değil; lisans girilemez. LICENSE_PUBLIC_KEY ortam değişkenini ya da gömülü anahtarı tanımlayın (docs/LISANSLAMA.md).
        </p>
      )}
      {data.replica ? (
        <p className="text-xs text-slate-500">Yerel sunucuda lisans denetlenmez; merkezde yapılır.</p>
      ) : (
        <div className="space-y-2">
          <label className="block">
            <span className="label">Yeni lisans anahtarı (STL1...)</span>
            <textarea className="input min-h-[72px] py-2 font-mono text-xs" value={key} onChange={(e) => setKey(e.target.value)} spellCheck={false} />
          </label>
          <div className="flex gap-2">
            <button className="btn-primary" disabled={save.isPending || !key.trim()} onClick={() => save.mutate(key)}>
              {save.isPending && <Spinner />} Lisansı kaydet
            </button>
            {data.source === 'settings' && (
              <button className="btn-ghost" disabled={save.isPending} onClick={() => save.mutate('')}>Kayıtlı anahtarı kaldır</button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function BrandingCard() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['platform', 'branding'], queryFn: fetchBrandingAdmin });
  const [f, setF] = useState<Branding | null>(null);
  useEffect(() => {
    if (data) setF(data);
  }, [data]);
  const save = useMutation({
    mutationFn: (b: Branding) => saveBranding(b),
    onSuccess: (b) => {
      qc.setQueryData(['platform', 'branding'], b);
      void qc.invalidateQueries({ queryKey: ['branding'] });
      toast.success('Marka kaydedildi');
    },
    onError: (e) => toast.error('Kaydedilemedi', apiErrorMessage(e)),
  });
  if (!f) return <LoadingBlock rows={2} />;
  const set = (k: keyof Branding, v: string) => setF({ ...f, [k]: v });
  return (
    <section className="card space-y-3">
      <div>
        <h2 className="text-base font-semibold">Marka (beyaz etiket)</h2>
        <p className="text-xs text-slate-500">Giriş ekranında ve başlıkta görünen ürün adı, logo ve destek iletişimi.</p>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block"><span className="label">Ürün adı</span><input className="input" maxLength={60} value={f.productName} onChange={(e) => set('productName', e.target.value)} /></label>
        <label className="block"><span className="label">Logo adresi (https:// ya da /yol)</span><input className="input" maxLength={300} value={f.logoUrl} onChange={(e) => set('logoUrl', e.target.value)} /></label>
        <label className="block"><span className="label">Destek e-postası</span><input className="input" type="email" maxLength={160} value={f.supportEmail} onChange={(e) => set('supportEmail', e.target.value)} /></label>
        <label className="block"><span className="label">Destek telefonu</span><input className="input" maxLength={40} value={f.supportPhone} onChange={(e) => set('supportPhone', e.target.value)} /></label>
        <label className="block sm:col-span-2"><span className="label">Destek adresi (https://)</span><input className="input" maxLength={300} value={f.supportUrl} onChange={(e) => set('supportUrl', e.target.value)} /></label>
      </div>
      <button className="btn-primary" disabled={save.isPending} onClick={() => save.mutate(f)}>
        {save.isPending && <Spinner />} Kaydet
      </button>
    </section>
  );
}
