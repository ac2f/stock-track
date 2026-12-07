import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  PUBLIC_SORT_LABELS,
  publicImage,
  publicShowcase,
  shopPath,
  type PublicShopCard,
  type PublicSort,
} from '../../api/showcase.api';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingBlock } from '../../components/ui/Loading';
import { SearchInput } from '../../components/ui/SearchInput';
import { useUrlState } from '../../hooks/useUrlState';
import { PublicShell } from './PublicShell';
import { Stars } from './Stars';

interface Filters {
  q: string;
  il: string;
  ilce: string;
  label: string;
  sort: PublicSort;
  page: number;
}

const DEFAULTS: Filters = { q: '', il: '', ilce: '', label: '', sort: 'featured', page: 1 };
const PAGE_SIZE = 12;

const place = (s: { province: string | null; district: string | null }) => [s.district, s.province].filter(Boolean).join(' / ');

function Logo({ slug, name, has }: { slug: string; name: string; has: boolean }) {
  return has ? (
    <img src={publicImage.logo(slug)} alt="" loading="lazy" className="h-12 w-12 shrink-0 rounded-lg border border-slate-200 bg-white object-contain dark:border-slate-600" />
  ) : (
    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-lg font-semibold text-slate-500 dark:bg-slate-700" aria-hidden>
      {name.charAt(0).toLocaleUpperCase('tr-TR')}
    </span>
  );
}

function ShopCard({ shop }: { shop: PublicShopCard }) {
  return (
    <li>
      <Link
        to={shopPath(shop.slug)}
        className="card flex h-full flex-col gap-2 overflow-hidden !p-0 transition hover:border-blue-400 hover:shadow-md"
      >
        {shop.coverPhotoId && (
          <img src={publicImage.photo(shop.slug, shop.coverPhotoId)} alt="" loading="lazy" className="h-32 w-full object-cover" />
        )}
        <div className="flex flex-1 flex-col gap-2 p-3">
          <div className="flex items-start gap-3">
            <Logo slug={shop.slug} name={shop.name} has={shop.hasLogo} />
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-base font-semibold">{shop.name}</h2>
              <p className="truncate text-xs text-slate-500">{place(shop) || 'Konum belirtilmemiş'}</p>
              <Stars value={shop.rating.average} count={shop.rating.count} />
            </div>
            {shop.featured && <span className="badge bg-amber-100 text-amber-800">⭐ Öne çıkan</span>}
          </div>
          {shop.intro && <p className="line-clamp-3 text-sm text-slate-600 dark:text-slate-300">{shop.intro}</p>}
          {shop.labels.length > 0 && (
            <div className="mt-auto flex flex-wrap gap-1">
              {shop.labels.slice(0, 4).map((l) => (
                <span key={l.id} className="badge bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                  {l.name}
                </span>
              ))}
            </div>
          )}
        </div>
      </Link>
    </li>
  );
}

/** Herkese açık işletme vitrini: il/ilçe/iş kolu süzgeci, arama, sıralama ve öne çıkanlar şeridi. */
export function VitrinPage() {
  const [f, setF] = useUrlState<Filters>(DEFAULTS, { keys: ['q', 'il', 'ilce', 'label', 'sort', 'page'] });
  const [qInput, setQInput] = useState(f.q);
  // Arama kutusu yazdıkça değil kısa bir duraklamadan sonra sorgulanır.
  useEffect(() => {
    const t = setTimeout(() => qInput !== f.q && setF((s) => ({ ...s, q: qInput, page: 1 })), 350);
    return () => clearTimeout(t);
  }, [qInput, f.q, setF]);

  const facets = useQuery({ queryKey: ['public-facets', f.il], queryFn: () => publicShowcase.facets(f.il || undefined), staleTime: 60_000 });
  const list = useQuery({
    queryKey: ['public-shops', f],
    queryFn: () => publicShowcase.list({ ...f, limit: PAGE_SIZE }),
    placeholderData: (prev) => prev,
  });
  const strip = useQuery({ queryKey: ['public-strip'], queryFn: publicShowcase.strip, staleTime: 60_000 });
  const filtered = !!(f.q || f.il || f.ilce || f.label);
  const set = (patch: Partial<Filters>) => setF((s) => ({ ...s, ...patch, page: patch.page ?? 1 }));
  const meta = list.data?.meta;

  return (
    <PublicShell title="İşletme vitrini">
      <div className="mb-3">
        <h1 className="text-xl font-bold">İşletme vitrini</h1>
        <p className="text-sm text-slate-500">Reklam, tabela ve baskı işletmelerini il, ilçe ve iş koluna göre bulun; yorumları okuyun.</p>
      </div>

      {!filtered && (strip.data?.items.length ?? 0) > 0 && (
        <section className="mb-4" aria-label="Öne çıkanlar">
          <h2 className="mb-2 text-sm font-semibold text-slate-600 dark:text-slate-300">⭐ Öne çıkanlar</h2>
          <ul className="flex snap-x gap-3 overflow-x-auto pb-2">
            {strip.data!.items.map((it) => (
              <li key={it.id} className="w-64 shrink-0 snap-start">
                <Link to={shopPath(it.shop.slug)} className="card flex h-full flex-col gap-1 overflow-hidden !p-0 hover:border-amber-400">
                  {it.hasImage && <img src={publicImage.item(it.id)} alt="" loading="lazy" className="h-28 w-full object-cover" />}
                  <div className="p-3">
                    <p className="truncate text-sm font-semibold">{it.title || it.shop.name}</p>
                    <p className="truncate text-xs text-slate-500">
                      {it.shop.name}
                      {place(it.shop) ? ` · ${place(it.shop)}` : ''}
                    </p>
                    {it.body && <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-300">{it.body}</p>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="card mb-4 space-y-3">
        <SearchInput value={qInput} onChange={setQInput} placeholder="İşletme, iş kolu ya da şehir ara…" aria-label="Ara" />
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block">
            <span className="label">İl</span>
            <select className="input" value={f.il} onChange={(e) => set({ il: e.target.value, ilce: '' })}>
              <option value="">Tüm iller</option>
              {facets.data?.provinces.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.name} ({p.count})
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="label">İlçe</span>
            <select className="input" value={f.ilce} disabled={!f.il} onChange={(e) => set({ ilce: e.target.value })}>
              <option value="">Tüm ilçeler</option>
              {facets.data?.districts.map((d) => (
                <option key={d.name} value={d.name}>
                  {d.name} ({d.count})
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="label">İş kolu</span>
            <select className="input" value={f.label} onChange={(e) => set({ label: e.target.value })}>
              <option value="">Tüm iş kolları</option>
              {facets.data?.labels.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} ({l.count})
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="label">Sıralama</span>
            <select className="input" value={f.sort} onChange={(e) => set({ sort: e.target.value as PublicSort })}>
              {(Object.keys(PUBLIC_SORT_LABELS) as PublicSort[]).map((k) => (
                <option key={k} value={k}>
                  {PUBLIC_SORT_LABELS[k]}
                </option>
              ))}
            </select>
          </label>
        </div>
        {filtered && (
          <button
            className="btn-ghost btn-sm"
            onClick={() => {
              setQInput('');
              setF({ ...DEFAULTS, sort: f.sort });
            }}
          >
            Süzgeçleri temizle
          </button>
        )}
      </div>

      {list.isLoading ? (
        <LoadingBlock rows={3} />
      ) : list.isError ? (
        <p className="card text-sm text-red-700">Liste yüklenemedi. Biraz sonra tekrar deneyin.</p>
      ) : !list.data?.items.length ? (
        <EmptyState
          icon="🔎"
          title={filtered ? 'Aramanıza uyan işletme yok' : 'Henüz vitrinde işletme yok'}
          hint={filtered ? 'Süzgeçleri gevşetmeyi deneyin.' : 'İşletmeler profillerini yayınladıkça burada görünür.'}
        />
      ) : (
        <>
          <p className="mb-2 text-xs text-slate-500">{meta?.total} işletme</p>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {list.data.items.map((s) => (
              <ShopCard key={s.slug} shop={s} />
            ))}
          </ul>
          {meta && meta.pageCount > 1 && (
            <div className="mt-4 flex items-center justify-center gap-3 text-sm">
              <button className="btn-secondary" disabled={meta.page <= 1} onClick={() => set({ page: meta.page - 1 })}>
                ← Önceki
              </button>
              <span className="text-slate-500">
                {meta.page} / {meta.pageCount}
              </span>
              <button className="btn-secondary" disabled={meta.page >= meta.pageCount} onClick={() => set({ page: meta.page + 1 })}>
                Sonraki →
              </button>
            </div>
          )}
        </>
      )}
    </PublicShell>
  );
}

