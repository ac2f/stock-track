import { telHref } from '../../lib/phone';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { DAY_NAMES, hoursSummary, publicImage, publicShowcase, safeWebUrl, type PublicShopDetail } from '../../api/showcase.api';
import { LoadingBlock } from '../../components/ui/Loading';
import { formatDate } from '../../lib/format';
import { PublicShell } from './PublicShell';
import { PriceCalculator } from './PriceCalculator';
import { ReviewSection } from './ReviewSection';
import { Stars } from './Stars';

/** JS'de Pazar=0; çalışma saati dizisi Pazartesi'den başlar. */
const todayIndex = () => (new Date().getDay() + 6) % 7;

function Gallery({ shop }: { shop: PublicShopDetail }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!shop.photoIds.length) return null;
  return (
    <>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {shop.photoIds.map((id) => (
          <li key={id}>
            <button className="block w-full overflow-hidden rounded-xl" onClick={() => setOpen(id)} aria-label="Fotoğrafı büyüt">
              <img src={publicImage.photo(shop.slug, id)} alt={`${shop.name} fotoğrafı`} loading="lazy" className="h-36 w-full object-cover transition hover:scale-105 sm:h-44" />
            </button>
          </li>
        ))}
      </ul>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Fotoğraf"
          onClick={() => setOpen(null)}
          onKeyDown={(e) => e.key === 'Escape' && setOpen(null)}
        >
          <img src={publicImage.photo(shop.slug, open)} alt="" className="max-h-full max-w-full rounded-lg" />
          <button className="btn-secondary absolute right-4 top-4" onClick={() => setOpen(null)} autoFocus>
            Kapat ✕
          </button>
        </div>
      )}
    </>
  );
}

function Hours({ hours }: { hours: NonNullable<PublicShopDetail['hours']> }) {
  const today = todayIndex();
  return (
    <section className="card" aria-label="Çalışma saatleri">
      <h2 className="mb-2 text-base font-semibold">Çalışma saatleri</h2>
      <ul className="space-y-1 text-sm">
        {hours.map((d, i) => (
          <li key={i} className={`flex justify-between gap-3 rounded-md px-2 py-1 ${i === today ? 'bg-blue-50 font-medium dark:bg-blue-950/30' : ''}`}>
            <span>{DAY_NAMES[i]}</span>
            <span className={d.closed ? 'text-slate-500' : ''}>{d.closed ? 'Kapalı' : `${d.open} - ${d.close}`}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Herkese açık işletme profili (/i/:slug). */
export function ShopProfilePage() {
  const { slug = '' } = useParams();
  const q = useQuery({ queryKey: ['public-shop', slug], queryFn: () => publicShowcase.detail(slug), retry: false });
  const shop = q.data;
  const web = safeWebUrl(shop?.contact.website);

  return (
    <PublicShell title={shop?.name ?? 'İşletme'}>
      <Link to="/vitrin" className="mb-3 inline-block text-sm text-blue-700 hover:underline dark:text-blue-300">
        ← Vitrine dön
      </Link>
      {q.isLoading ? (
        <LoadingBlock rows={3} />
      ) : q.isError || !shop ? (
        <div className="card text-center">
          <p className="text-base font-semibold">İşletme bulunamadı</p>
          <p className="mt-1 text-sm text-slate-500">Bu sayfa yayında değil ya da adres hatalı olabilir.</p>
          <Link to="/vitrin" className="btn-primary mt-3 inline-flex">
            Vitrine git
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          <section className="card flex flex-wrap items-start gap-4">
            {shop.hasLogo ? (
              <img src={publicImage.logo(shop.slug)} alt="" className="h-20 w-20 shrink-0 rounded-xl border border-slate-200 bg-white object-contain dark:border-slate-600" />
            ) : (
              <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-3xl font-semibold text-slate-500 dark:bg-slate-700" aria-hidden>
                {shop.name.charAt(0).toLocaleUpperCase('tr-TR')}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <h1 className="text-xl font-bold">{shop.name}</h1>
              <p className="text-sm text-slate-500">{[shop.district, shop.province].filter(Boolean).join(' / ') || 'Konum belirtilmemiş'}</p>
              {shop.reviews.enabled && <Stars value={shop.reviews.average} count={shop.reviews.count} />}
              {shop.labels.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {shop.labels.map((l) => (
                    <Link key={l.id} to={`/vitrin?label=${encodeURIComponent(l.id)}`} className="badge bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-200">
                      {l.name}
                    </Link>
                  ))}
                </div>
              )}
              <p className="mt-2 text-xs text-slate-500">Üyelik: {formatDate(shop.memberSince)}</p>
            </div>
          </section>

          {shop.featured && (
            <section className="card flex flex-wrap gap-3 border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/20" aria-label="Öne çıkan">
              {shop.featured.hasImage && <img src={publicImage.item(shop.featured.id)} alt="" className="h-28 w-40 rounded-lg object-cover" />}
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">⭐ Öne çıkan</p>
                {shop.featured.title && <p className="text-base font-semibold">{shop.featured.title}</p>}
                {shop.featured.body && <p className="whitespace-pre-wrap text-sm">{shop.featured.body}</p>}
              </div>
            </section>
          )}

          {shop.intro && (
            <section className="card">
              <h2 className="mb-1 text-base font-semibold">Hakkında</h2>
              <p className="whitespace-pre-wrap text-sm">{shop.intro}</p>
            </section>
          )}

          <Gallery shop={shop} />

          <PriceCalculator slug={shop.slug} whatsappLink={shop.contact.whatsapp?.link} requestTo={shop.quoteRequests ? shop.name : null} />

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {shop.hours && <Hours hours={shop.hours} />}
            {(shop.contact.phone || shop.contact.whatsapp || web) && (
              <section className="card space-y-2" aria-label="İletişim">
                <h2 className="text-base font-semibold">İletişim</h2>
                {shop.contact.phone && (
                  <a className="btn-secondary w-full justify-start" href={telHref(shop.contact.phone)}>
                    📞 {shop.contact.phone}
                  </a>
                )}
                {shop.contact.whatsapp && (
                  <a className="btn-secondary w-full justify-start" href={shop.contact.whatsapp.link} target="_blank" rel="noopener noreferrer">
                    💬 WhatsApp ile yazın
                  </a>
                )}
                {web && (
                  <a className="btn-secondary w-full justify-start" href={web} target="_blank" rel="noopener noreferrer nofollow">
                    🌐 Web sitesi
                  </a>
                )}
                {shop.hours && <p className="text-xs text-slate-500">{hoursSummary(shop.hours)}</p>}
              </section>
            )}
          </div>

          <ReviewSection shop={shop} />
        </div>
      )}
    </PublicShell>
  );
}
