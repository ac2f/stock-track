import { ReactNode, useEffect } from 'react';
import { getBrand } from '../../lib/brand';
import { useBranding } from '../../hooks/useBranding';

/** Oturumsuz hesap sayfaları (şifremi unuttum, sıfırlama, doğrulama) için ortak çerçeve. */
export function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  const branding = useBranding();
  const stored = getBrand();
  const brand = stored === 'ERP' ? branding.productName : stored;
  useEffect(() => {
    document.title = `${title} · ${brand}`;
  }, [title, brand]);
  return (
    <div className="glass-page flex min-h-full items-center justify-center bg-gradient-to-br from-slate-50 via-blue-50/40 to-indigo-100/60 px-4 py-10 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950/60">
      <div className="w-full max-w-sm">
        <div className="mb-5 text-center">
          <p className="text-sm font-semibold text-slate-500">{brand}</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
        </div>
        <div className="card space-y-4 p-5 shadow-lg sm:p-6">{children}</div>
      </div>
    </div>
  );
}

/** URL'deki belirteç (yalnız okur; React Strict Mode başlatıcıyı iki kez çağırır, bu yüzden silmez). */
export function readTokenFromUrl(): string {
  return new URLSearchParams(window.location.search).get('token') ?? '';
}

/** Belirteci adres çubuğundan/geçmişten SİLER (omuz üstünden bakışa, Referer'a ve paylaşıma karşı). */
export function stripTokenFromUrl(): void {
  const params = new URLSearchParams(window.location.search);
  if (!params.has('token')) return;
  params.delete('token');
  const qs = params.toString();
  window.history.replaceState(null, '', window.location.pathname + (qs ? `?${qs}` : '') + window.location.hash);
}
