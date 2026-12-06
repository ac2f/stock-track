import { useMutation, useQueryClient } from '@tanstack/react-query';
import { updateBusinessProfile } from '../../api/businessProfile.api';
import { useAuth } from '../../context/AuthContext';
import { apiErrorMessage, toast } from '../../lib/toast';
import type { CatalogMode } from '../../types';

const MODES: { mode: CatalogMode; title: string; text: string }[] = [
  {
    mode: 'simple',
    title: 'Basit',
    text: 'Yalnız malzeme türü: "Alüminyum Kompozit". Marka, renk, kalınlık girilmez; teklifte, satışta ve stokta yalnız tür görünür. Ebat yalnız m² hesabı için sorulur.',
  },
  {
    mode: 'detailed',
    title: 'Ayrıntılı',
    text: 'Ürün türleri marka, renk, kalınlık ve ebatla tutulur ve her yerde bu ayrıntılarla görünür.',
  },
];

/**
 * İşletmenin katalog kipi (basit / ayrıntılı). Kip işletmeye aittir: yalnız işletme yöneticisi
 * değiştirir, çalışanlar yalnız görür. Kip değişince veri silinmez; ayrıntılıya dönülünce marka, renk,
 * kalınlık gibi bilgiler olduğu gibi görünür.
 */
export function CatalogModeCard() {
  const qc = useQueryClient();
  const { shop, isShopAdmin, simpleCatalog, refreshMe } = useAuth();
  const current: CatalogMode = simpleCatalog ? 'simple' : 'detailed';
  const change = useMutation({
    mutationFn: (catalogMode: CatalogMode) => updateBusinessProfile({ catalogMode }),
    onSuccess: async (p) => {
      qc.setQueryData(['business-profile'], p);
      await refreshMe();
      // Adlar (stok, ürün türleri, teklifler) kipe göre sunucuda üretilir: listeler yeniden yüklensin.
      void qc.invalidateQueries();
      toast.success(p.catalogMode === 'simple' ? 'Basit katalog kipine geçildi' : 'Ayrıntılı katalog kipine geçildi');
    },
    onError: (e) => toast.error('Katalog kipi değiştirilemedi', apiErrorMessage(e)),
  });
  if (!shop) return null;

  return (
    <section className="card space-y-2 !p-3" aria-label="Katalog kipi">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold">Katalog kipi</h2>
        {!isShopAdmin && <span className="text-xs text-slate-500">Yalnız işletme yöneticisi değiştirebilir.</span>}
      </div>
      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Katalog kipi">
        {MODES.map((m) => {
          const on = current === m.mode;
          return (
            <button
              key={m.mode}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={!isShopAdmin || change.isPending || on}
              onClick={() => change.mutate(m.mode)}
              className={`rounded-lg border px-3 py-2 text-left text-sm disabled:cursor-default ${
                on
                  ? 'border-emerald-400 bg-emerald-50 dark:bg-emerald-900/20'
                  : 'border-slate-200 enabled:hover:bg-slate-50 dark:border-slate-700 dark:enabled:hover:bg-slate-800'
              } ${!isShopAdmin && !on ? 'opacity-60' : ''}`}
            >
              <span className="block font-semibold">
                {on ? '✓ ' : ''}
                {m.title}
              </span>
              <span className="block text-xs text-slate-500">{m.text}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
