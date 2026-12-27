import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DAY_NAMES,
  REPORT_REASONS,
  REPORT_REASON_LABELS,
  defaultHours,
  reviewApi,
  showcaseApi,
  shopPath,
  slugProblem,
  type DayHours,
  type FeaturedItem,
  type IncomingReview,
  type ReportReason,
  type ShowcaseProfile,
} from '../../api/showcase.api';
import { confirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingBlock, Spinner } from '../../components/ui/Loading';
import { formatDate, todayIso } from '../../lib/format';
import { apiErrorMessage, toast } from '../../lib/toast';
import { Stars } from '../showcase/Stars';
import { useSeed } from '../../hooks/useSeed';

function Check({ checked, onChange, title, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; title: string; hint?: ReactNode; disabled?: boolean }) {
  return (
    <label className={`flex items-start gap-3 ${disabled ? 'opacity-60' : 'cursor-pointer'}`}>
      <input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="min-w-0">
        <span className="block text-sm font-medium">{title}</span>
        {hint && <span className="block text-xs text-slate-500">{hint}</span>}
      </span>
    </label>
  );
}

interface Draft {
  isPublic: boolean;
  slug: string;
  intro: string;
  hours: DayHours[] | null;
  whatsapp: string;
  contactShow: { phone: boolean; whatsapp: boolean; website: boolean };
  reviewsEnabled: boolean;
  canReview: boolean;
  quoteRequestsEnabled: boolean;
}

const toDraft = (p: ShowcaseProfile): Draft => ({
  isPublic: p.isPublic,
  slug: p.slug,
  intro: p.intro ?? '',
  hours: p.hours,
  whatsapp: p.whatsapp ?? '',
  contactShow: { ...p.contactShow },
  reviewsEnabled: p.reviewsEnabled,
  canReview: p.canReview,
  quoteRequestsEnabled: p.quoteRequests.enabled,
});

/** Oturumlu görsel (başlık gerektiren uçlar): blob olarak çekilip gösterilir. */
function AuthImage({ id, alt }: { id: string; alt: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let url: string | null = null;
    let dead = false;
    showcaseApi
      .photoBlob(id)
      .then((b) => {
        if (dead) return;
        url = URL.createObjectURL(b);
        setSrc(url);
      })
      .catch(() => undefined);
    return () => {
      dead = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);
  return src ? <img src={src} alt={alt} className="h-28 w-full rounded-lg object-cover" /> : <div className="skeleton h-28 w-full rounded-lg" />;
}

// ── Profil ───────────────────────────────────────────────────────────

function VisibilityCard({ profile }: { profile: ShowcaseProfile }) {
  const qc = useQueryClient();
  const [d, setD] = useState<Draft>(() => toDraft(profile));
  // Fotoğraf eklemek ya da öne çıkarmak profili yeniler; yazılan metin silinmesin.
  useSeed(toDraft(profile), setD);
  const base = toDraft(profile);
  const dirty = JSON.stringify(d) !== JSON.stringify(base);
  const slugErr = d.slug !== base.slug ? slugProblem(d.slug) : null;
  const hidden = profile.moderation.hidden;

  const save = useMutation({
    mutationFn: () =>
      showcaseApi.updateProfile({
        isPublic: d.isPublic,
        slug: d.slug.trim(),
        intro: d.intro.trim() || null,
        hours: d.hours,
        whatsapp: d.whatsapp.trim() || null,
        contactShow: d.contactShow,
        reviewsEnabled: d.reviewsEnabled,
        canReview: d.canReview,
        quoteRequestsEnabled: d.quoteRequestsEnabled,
      }),
    onSuccess: (p) => {
      qc.setQueryData(['showcase-profile'], p);
      toast.success('Profil ve vitrin ayarları kaydedildi');
    },
    onError: (e) => toast.error('Kaydedilemedi', apiErrorMessage(e)),
  });

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const setHour = (i: number, patch: Partial<DayHours>) =>
    setD((x) => ({ ...x, hours: (x.hours ?? defaultHours()).map((h, j) => (j === i ? { ...h, ...patch } : h)) }));
  const link = `${window.location.origin}${shopPath(profile.slug)}`;

  return (
    <section className="card space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="text-base font-semibold">Herkese açık profil</h2>
        {profile.rating.count > 0 && <Stars value={profile.rating.average} count={profile.rating.count} />}
      </div>

      {!profile.platform.showcaseEnabled && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          Vitrin şu an sistem yöneticisi tarafından kapatılmış; profiliniz açık olsa bile herkese açık sayfalarda görünmez.
        </p>
      )}
      {hidden && (
        <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950/30 dark:text-red-200">
          Profiliniz sistem yöneticisi tarafından yayından kaldırıldı{profile.moderation.note ? `: ${profile.moderation.note}` : '.'} Yeniden açmak için yöneticiyle görüşün.
        </p>
      )}

      <div className="space-y-3 rounded-2xl border border-slate-200 p-3 dark:border-slate-700">
        <Check
          checked={d.isPublic}
          disabled={hidden}
          onChange={(v) => set('isPublic', v)}
          title="Profilim herkese açık (Vitrin'de listelensin)"
          hint="Öntanımlı kapalıdır. Açınca işletme adı, il/ilçe, iş kolları, aşağıdaki tanıtım, fotoğraflar ve seçtiğiniz iletişim bilgileri oturum açmadan görülür. Cari, fiyat ve stok bilgileri asla görünmez."
        />
        <label className="block">
          <span className="label">Kısa ad (adres)</span>
          <div className="flex flex-wrap items-center gap-2">
            <code className="text-xs text-slate-500">{window.location.origin}/i/</code>
            <input className="input !w-56" value={d.slug} maxLength={60} autoCapitalize="none" onChange={(e) => set('slug', e.target.value.toLowerCase())} />
          </div>
          {slugErr && <span className="mt-1 block text-xs text-red-700">{slugErr}</span>}
        </label>
        {profile.isPublic && !hidden && (
          <p className="text-xs">
            Sayfanız:{' '}
            <Link className="text-blue-700 underline dark:text-blue-300" to={shopPath(profile.slug)}>
              {link}
            </Link>{' '}
            <button
              className="ml-1 text-slate-500 underline"
              onClick={() => navigator.clipboard?.writeText(link).then(() => toast.success('Bağlantı kopyalandı'), () => undefined)}
            >
              Kopyala
            </button>
          </p>
        )}
      </div>

      <label className="block">
        <span className="label">Tanıtım yazısı</span>
        <textarea className="input min-h-[110px] py-2" maxLength={1000} value={d.intro} onChange={(e) => set('intro', e.target.value)} placeholder="Neler yaptığınızı, deneyiminizi ve hizmet verdiğiniz bölgeyi anlatın." />
        <span className="mt-1 block text-right text-xs text-slate-500">{d.intro.length}/1000</span>
      </label>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="label !mb-0">Çalışma saatleri</p>
          {d.hours ? (
            <button className="btn-ghost btn-sm" onClick={() => set('hours', null)}>
              Saatleri gösterme
            </button>
          ) : (
            <button className="btn-secondary btn-sm" onClick={() => set('hours', defaultHours())}>
              Saat ekle
            </button>
          )}
        </div>
        {d.hours ? (
          <ul className="space-y-1.5">
            {d.hours.map((h, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="w-24 shrink-0">{DAY_NAMES[i]}</span>
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" className="h-5 w-5" checked={h.closed} onChange={(e) => setHour(i, e.target.checked ? { closed: true } : { closed: false, open: '09:00', close: '18:00' })} />
                  Kapalı
                </label>
                {!h.closed && (
                  <>
                    <input type="time" className="input !w-auto" aria-label={`${DAY_NAMES[i]} açılış`} value={h.open ?? '09:00'} onChange={(e) => setHour(i, { open: e.target.value })} />
                    <span>-</span>
                    <input type="time" className="input !w-auto" aria-label={`${DAY_NAMES[i]} kapanış`} value={h.close ?? '18:00'} onChange={(e) => setHour(i, { close: e.target.value })} />
                  </>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-slate-500">Çalışma saatleri profilde gösterilmiyor.</p>
        )}
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 p-3 dark:border-slate-700">
        <p className="text-sm font-semibold">Görünecek iletişim bilgileri</p>
        <p className="text-xs text-slate-500">Yalnız işaretlediğiniz bilgiler herkese açık sayfada görünür. Telefon ve web sitesi "İşletme profili" sekmesinden gelir.</p>
        <Check
          checked={d.contactShow.phone}
          disabled={!profile.shop.phone}
          onChange={(v) => set('contactShow', { ...d.contactShow, phone: v })}
          title="Telefon"
          hint={profile.shop.phone ?? 'İşletme profilinde telefon yok.'}
        />
        <Check
          checked={d.contactShow.website}
          disabled={!profile.shop.website}
          onChange={(v) => set('contactShow', { ...d.contactShow, website: v })}
          title="Web sitesi"
          hint={profile.shop.website ?? 'İşletme profilinde web sitesi yok.'}
        />
        <Check checked={d.contactShow.whatsapp} disabled={!d.whatsapp.trim()} onChange={(v) => set('contactShow', { ...d.contactShow, whatsapp: v })} title="WhatsApp" />
        <label className="block">
          <span className="label">WhatsApp numarası</span>
          <input className="input !w-64" type="tel" inputMode="tel" maxLength={40} value={d.whatsapp} onChange={(e) => set('whatsapp', e.target.value)} placeholder="05xx xxx xx xx" />
        </label>
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 p-3 dark:border-slate-700">
        <Check
          checked={d.reviewsEnabled}
          onChange={(v) => set('reviewsEnabled', v)}
          title="Profilimde yorum ve puan alınsın"
          hint="Kapatırsanız yeni yorum yazılamaz ve mevcut yorumlar/puan herkese açık sayfada gizlenir."
        />
        <Check
          checked={d.canReview}
          onChange={(v) => set('canReview', v)}
          title="İşletmem başka işletmelere yorum yapabilsin"
          hint="Kapalıyken işletme yöneticileri diğer işletmelere işletme adına yorum yazamaz."
        />
        <Check
          checked={d.quoteRequestsEnabled}
          disabled={!profile.quoteRequests.allowed && !d.quoteRequestsEnabled}
          onChange={(v) => set('quoteRequestsEnabled', v)}
          title="Vitrinden teklif isteği alayım"
          hint={
            !profile.quoteRequests.allowed
              ? 'Müşteri talepleri özelliği işletmenizde kapalı; açılması için sistem sahibine sorun.'
              : `Sayfanızdaki fiyat hesaplayıcının altında "Teklif iste" düğmesi çıkar. Kişi üye olmadan adını ve telefonunu yazar, istek "Gelen talepler" ekranınıza düşer.${
                  profile.quoteRequests.hasServices ? '' : ' Düğmenin çıkması için Hizmetler ekranında en az bir hizmeti "Vitrine koy" ile işaretleyin.'
                }`
          }
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" disabled={!dirty || !!slugErr || save.isPending} onClick={() => save.mutate()}>
          {save.isPending && <Spinner />} Kaydet
        </button>
        {dirty && (
          <button className="btn-secondary" onClick={() => setD(base)} disabled={save.isPending}>
            Değişiklikleri geri al
          </button>
        )}
      </div>
    </section>
  );
}

// ── Fotoğraflar ──────────────────────────────────────────────────────

function PhotosCard({ profile }: { profile: ShowcaseProfile }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['showcase-profile'] });
  const add = useMutation({
    mutationFn: (f: File) => showcaseApi.addPhoto(f),
    onSuccess: () => {
      toast.success('Fotoğraf eklendi');
      void refresh();
    },
    onError: (e) => toast.error('Fotoğraf eklenemedi', apiErrorMessage(e)),
  });
  const del = useMutation({
    mutationFn: (id: string) => showcaseApi.removePhoto(id),
    onSuccess: () => void refresh(),
    onError: (e) => toast.error('Silinemedi', apiErrorMessage(e)),
  });
  const { max, maxBytes } = profile.photoLimit;
  const full = profile.photos.length >= max;
  return (
    <section className="card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">
          Fotoğraflar <span className="text-xs font-normal text-slate-500">({profile.photos.length}/{max})</span>
        </h2>
        <button className="btn-secondary" disabled={full || add.isPending} onClick={() => input.current?.click()}>
          {add.isPending && <Spinner />} Fotoğraf ekle
        </button>
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) add.mutate(f);
          }}
        />
      </div>
      <p className="text-xs text-slate-500">JPEG, PNG ya da WebP; en çok {Math.round(maxBytes / 1024 / 1024)} MB. İş örneklerinizi ve dükkânınızı gösterin; kişisel veri içeren görsel yüklemeyin.</p>
      {profile.photos.length === 0 ? (
        <EmptyState icon="🖼️" title="Henüz fotoğraf yok" compact />
      ) : (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
          {profile.photos.map((p) => (
            <li key={p.id} className="space-y-1">
              <AuthImage id={p.id} alt={p.fileName} />
              <button
                className="btn-danger-soft btn-sm w-full"
                disabled={del.isPending}
                onClick={async () => {
                  if (await confirmDialog({ message: 'Fotoğraf silinsin mi?', danger: true, confirmText: 'Sil' })) del.mutate(p.id);
                }}
              >
                Sil
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ── Öne çıkarma ──────────────────────────────────────────────────────

const endsText = (it: FeaturedItem) => (it.endsAt ? `bitiş ${formatDate(it.endsAt)}` : 'süresiz');

function FeaturedRow({ it, onChanged }: { it: FeaturedItem; onChanged: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const run = useMutation({
    mutationFn: async (fn: () => Promise<unknown>) => fn(),
    onSuccess: onChanged,
    onError: (e) => toast.error('İşlem yapılamadı', apiErrorMessage(e)),
  });
  return (
    <li className="space-y-1 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`badge ${it.live ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200'}`}>
          {it.live ? '● Yayında' : it.isActive ? 'Süresi doldu' : 'Pasif'}
        </span>
        <span className="font-medium">{it.title || (it.kind === 'profile' ? 'Profil öne çıkarma' : 'Vitrin kartı')}</span>
        <span className="text-xs text-slate-500">
          {it.kind === 'profile' ? 'profil' : 'kart'} · {endsText(it)}
        </span>
      </div>
      {it.body && <p className="whitespace-pre-wrap text-slate-600 dark:text-slate-300">{it.body}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="btn-secondary btn-sm" disabled={run.isPending} onClick={() => run.mutate(() => showcaseApi.updateFeatured(it.id, { isActive: !it.isActive }))}>
          {it.isActive ? 'Pasifleştir' : 'Yeniden etkinleştir'}
        </button>
        {it.kind === 'card' && (
          <button className="btn-secondary btn-sm" disabled={run.isPending} onClick={() => input.current?.click()}>
            {it.hasImage ? 'Görseli değiştir' : 'Görsel ekle'}
          </button>
        )}
        {it.hasImage && (
          <button className="btn-ghost btn-sm" disabled={run.isPending} onClick={() => run.mutate(() => showcaseApi.removeFeaturedImage(it.id))}>
            Görseli kaldır
          </button>
        )}
        <button
          className="btn-danger-soft btn-sm"
          disabled={run.isPending}
          onClick={async () => {
            if (await confirmDialog({ message: 'Öne çıkarma kaldırılsın mı? Hakkınız serbest kalır.', danger: true, confirmText: 'Kaldır' })) run.mutate(() => showcaseApi.removeFeatured(it.id));
          }}
        >
          Kaldır
        </button>
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) run.mutate(() => showcaseApi.setFeaturedImage(it.id, f));
          }}
        />
      </div>
    </li>
  );
}

function FeaturedCard({ profile }: { profile: ShowcaseProfile }) {
  const qc = useQueryClient();
  const [kind, setKind] = useState<'profile' | 'card'>('card');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [endDate, setEndDate] = useState('');
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['showcase-profile'] });
  };
  const slots = profile.featuredSlots;
  const create = useMutation({
    mutationFn: () =>
      showcaseApi.createFeatured({
        kind,
        title: title.trim() || null,
        body: body.trim() || null,
        // Bitiş günün sonunda (yerel saat) geçerlidir.
        endsAt: endDate ? new Date(`${endDate}T23:59:59`).toISOString() : null,
      }),
    onSuccess: () => {
      toast.success('Öne çıkarma eklendi');
      setTitle('');
      setBody('');
      setEndDate('');
      refresh();
    },
    onError: (e) => toast.error('Eklenemedi', apiErrorMessage(e)),
  });
  const none = slots.remaining === 0;
  return (
    <section className="card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Öne çıkarma</h2>
        <span className={`badge ${none ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200'}`}>
          Hakkınız: {slots.limit === null ? `${slots.used} kullanımda · sınırsız` : `${slots.used}/${slots.limit} kullanımda · ${slots.remaining} kaldı`}
        </span>
      </div>
      <p className="text-xs text-slate-500">
        Öne çıkan işletmeler Vitrin'de üstte ve "Öne çıkanlar" şeridinde görünür. Hak sayısı paketinize bağlıdır ve her şube için ayrı sayılır; süresi dolan ya da
        pasifleştirilen öğe hakkı serbest bırakır.
      </p>
      {profile.featured.length === 0 ? (
        <EmptyState icon="⭐" title="Henüz öne çıkarma yok" compact />
      ) : (
        <ul className="divide-y divide-slate-200 dark:divide-slate-700">
          {profile.featured.map((it) => (
            <FeaturedRow key={it.id} it={it} onChanged={refresh} />
          ))}
        </ul>
      )}

      <form
        className="space-y-2 rounded-2xl border border-slate-200 p-3 dark:border-slate-700"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        <p className="text-sm font-semibold">Yeni öne çıkarma</p>
        {none && <p className="text-xs text-amber-700 dark:text-amber-300">Hakkınız dolu; yeni eklemek için mevcut bir öğeyi pasifleştirin/kaldırın ya da paket yükseltin.</p>}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="block">
            <span className="label">Tür</span>
            <select className="input" value={kind} onChange={(e) => setKind(e.target.value as 'profile' | 'card')}>
              <option value="card">Vitrin kartı (kampanya/duyuru)</option>
              <option value="profile">Profil öne çıkarma</option>
            </select>
          </label>
          <label className="block">
            <span className="label">Bitiş günü (boş = süresiz)</span>
            <input className="input" type="date" value={endDate} min={todayIso()} onChange={(e) => setEndDate(e.target.value)} />
          </label>
        </div>
        <label className="block">
          <span className="label">Başlık</span>
          <input className="input" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Metin</span>
          <textarea className="input min-h-[70px] py-2" maxLength={300} value={body} onChange={(e) => setBody(e.target.value)} />
        </label>
        <button className="btn-primary" disabled={create.isPending || none}>
          {create.isPending && <Spinner />} Öne çıkar
        </button>
      </form>
    </section>
  );
}

// ── Gelen yorumlar ───────────────────────────────────────────────────

function ReviewRow({ r, onChanged }: { r: IncomingReview; onChanged: () => void }) {
  const [replying, setReplying] = useState(false);
  const [text, setText] = useState(r.reply?.text ?? '');
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState<ReportReason>('abuse');
  const reply = useMutation({
    mutationFn: () => showcaseApi.reply(r.id, text.trim()),
    onSuccess: () => {
      setReplying(false);
      onChanged();
    },
    onError: (e) => toast.error('Yanıt kaydedilemedi', apiErrorMessage(e)),
  });
  const unreply = useMutation({
    mutationFn: () => showcaseApi.removeReply(r.id),
    onSuccess: onChanged,
    onError: (e) => toast.error('Yanıt silinemedi', apiErrorMessage(e)),
  });
  const report = useMutation({
    mutationFn: () => reviewApi.report('business', r.id, { reason }),
    onSuccess: () => {
      toast.success('Şikâyetiniz iletildi', 'Sistem yöneticisi inceleyecek.');
      setReporting(false);
    },
    onError: (e) => toast.error('Şikâyet iletilemedi', apiErrorMessage(e)),
  });
  return (
    <li className="space-y-1 py-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">
          {r.authorName}
          {r.verified && <span className="badge ml-1.5 bg-emerald-100 text-emerald-800">✓ Doğrulanmış</span>}
          {r.status === 'hidden' && <span className="badge ml-1.5 bg-red-100 text-red-800">Yayından kaldırıldı</span>}
        </span>
        <Stars value={r.rating} />
      </div>
      <p className="whitespace-pre-wrap">{r.body}</p>
      <p className="text-xs text-slate-500">{formatDate(r.createdAt)}</p>
      {r.reply && !replying && (
        <div className="rounded-lg border-l-4 border-blue-400 bg-slate-50 p-2 dark:bg-slate-900/40">
          <p className="text-xs font-semibold text-slate-500">Yanıtınız · {formatDate(r.reply.at)}</p>
          <p className="whitespace-pre-wrap">{r.reply.text}</p>
        </div>
      )}
      {replying && (
        <div className="space-y-2">
          <textarea className="input min-h-[70px] py-2" maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Yanıtınız herkese açık görünür." />
          <div className="flex gap-2">
            <button className="btn-primary btn-sm" disabled={!text.trim() || reply.isPending} onClick={() => reply.mutate()}>
              {reply.isPending && <Spinner />} Yanıtla
            </button>
            <button className="btn-ghost btn-sm" onClick={() => setReplying(false)}>
              Vazgeç
            </button>
          </div>
        </div>
      )}
      {!replying && r.status !== 'hidden' && (
        <div className="flex flex-wrap gap-2">
          <button className="btn-secondary btn-sm" onClick={() => setReplying(true)}>
            {r.reply ? 'Yanıtı düzenle' : 'Yanıtla'}
          </button>
          {r.reply && (
            <button className="btn-ghost btn-sm" disabled={unreply.isPending} onClick={() => unreply.mutate()}>
              Yanıtı sil
            </button>
          )}
          <button className="btn-ghost btn-sm" onClick={() => setReporting((v) => !v)}>
            Şikâyet et
          </button>
        </div>
      )}
      {reporting && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2 dark:bg-slate-900/40">
          <select className="input !w-auto" value={reason} onChange={(e) => setReason(e.target.value as ReportReason)} aria-label="Şikâyet nedeni">
            {REPORT_REASONS.map((x) => (
              <option key={x} value={x}>
                {REPORT_REASON_LABELS[x]}
              </option>
            ))}
          </select>
          <button className="btn-danger-soft btn-sm" disabled={report.isPending} onClick={() => report.mutate()}>
            Gönder
          </button>
        </div>
      )}
    </li>
  );
}

function IncomingReviews() {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ['showcase-incoming', page], queryFn: () => showcaseApi.incomingReviews(page, 10), placeholderData: (p) => p });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['showcase-incoming'] });
    void qc.invalidateQueries({ queryKey: ['showcase-profile'] });
  };
  return (
    <section className="card space-y-2">
      <h2 className="text-base font-semibold">Gelen yorumlar</h2>
      <p className="text-xs text-slate-500">Yorumları siz silemezsiniz; uygunsuz bir yorum için "Şikâyet et"i kullanın, sistem yöneticisi inceler. Yorumlara herkese açık yanıt verebilirsiniz.</p>
      {q.isLoading ? (
        <LoadingBlock rows={1} />
      ) : !q.data?.items.length ? (
        <EmptyState icon="💬" title="Henüz yorum yok" compact />
      ) : (
        <>
          <ul className="divide-y divide-slate-200 dark:divide-slate-700">
            {q.data.items.map((r) => (
              <ReviewRow key={r.id} r={r} onChanged={refresh} />
            ))}
          </ul>
          {q.data.meta.pageCount > 1 && (
            <div className="flex items-center justify-center gap-3 text-sm">
              <button className="btn-secondary btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                ← Önceki
              </button>
              <span className="text-slate-500">
                {page} / {q.data.meta.pageCount}
              </span>
              <button className="btn-secondary btn-sm" disabled={page >= q.data.meta.pageCount} onClick={() => setPage(page + 1)}>
                Sonraki →
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

/** "Profil ve vitrin" sekmesi (yalnız işletme yöneticisi): herkese açık profil, fotoğraflar, öne çıkarma ve gelen yorumlar. */
export function ShowcaseTab() {
  const q = useQuery({ queryKey: ['showcase-profile'], queryFn: showcaseApi.profile });
  if (q.isLoading) return <LoadingBlock rows={3} />;
  if (q.isError || !q.data) return <p className="card text-sm text-red-700">Profil ve vitrin ayarları yüklenemedi: {apiErrorMessage(q.error)}</p>;
  return (
    <div className="space-y-6">
      <VisibilityCard profile={q.data} />
      <PhotosCard profile={q.data} />
      <FeaturedCard profile={q.data} />
      <IncomingReviews />
    </div>
  );
}
