import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  REPORT_REASONS,
  REPORT_REASON_LABELS,
  REVIEW_MAX_LEN,
  publicShowcase,
  reviewApi,
  reviewTextProblem,
  type PublicReview,
  type PublicShopDetail,
  type ReportReason,
  type ReviewAs,
} from '../../api/showcase.api';
import { confirmDialog } from '../../components/ConfirmDialog';
import { LoadingBlock, Spinner } from '../../components/ui/Loading';
import { useAuth } from '../../context/AuthContext';
import { formatDate } from '../../lib/format';
import { apiErrorMessage, toast } from '../../lib/toast';
import { Stars } from './Stars';

/** Yorum yazan taraf: müşteri hesabı ya da (seçili işletmenin yöneticisi olarak) işletme; aksi hâlde yok. */
function useReviewer(): { as: ReviewAs | null; why: string | null } {
  const { user, shop, isShopAdmin } = useAuth();
  if (!user) return { as: null, why: null };
  if (user.kind === 'customer') return { as: 'customer', why: null };
  if (shop && isShopAdmin) return { as: 'business', why: null };
  return { as: null, why: 'Yorumları yalnız işletme yöneticisi ya da müşteri hesabı yazabilir.' };
}

function StarPicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div role="radiogroup" aria-label="Puan" className="flex gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} yıldız`}
          onClick={() => onChange(n)}
          className={`h-11 w-11 rounded-lg text-2xl leading-none transition ${
            n <= value ? 'text-amber-500' : 'text-slate-300 hover:text-amber-300 dark:text-slate-600'
          }`}
        >
          ★
        </button>
      ))}
    </div>
  );
}

function ReviewForm({ slug, as }: { slug: string; as: ReviewAs }) {
  const qc = useQueryClient();
  const mine = useQuery({ queryKey: ['review-mine', as, slug], queryFn: () => reviewApi.mine(as, slug) });
  const [rating, setRating] = useState<number | null>(null);
  const [body, setBody] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['review-mine', as, slug] });
    void qc.invalidateQueries({ queryKey: ['public-reviews', slug] });
    void qc.invalidateQueries({ queryKey: ['public-shop', slug] });
  };
  const save = useMutation({
    mutationFn: () => reviewApi.save(as, slug, { rating: rating ?? existingRating, body: (body ?? existingBody).trim() }),
    onSuccess: (r) => {
      toast.success(r.status === 'hidden' ? 'Yorumunuz kaydedildi, yayında değil' : 'Yorumunuz yayınlandı');
      setEditing(false);
      setRating(null);
      setBody(null);
      refresh();
    },
    onError: (e) => toast.error('Yorum kaydedilemedi', apiErrorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: () => reviewApi.remove(as, slug),
    onSuccess: () => {
      toast.success('Yorumunuz silindi');
      setRating(null);
      setBody(null);
      refresh();
    },
    onError: (e) => toast.error('Silinemedi', apiErrorMessage(e)),
  });

  if (mine.isLoading) return <LoadingBlock rows={1} />;
  if (mine.isError || !mine.data) return <p className="text-sm text-slate-500">Yorum durumunuz şu an alınamadı.</p>;
  const { review, allowed, reason } = mine.data;
  const existingRating = review?.rating ?? 0;
  const existingBody = review?.body ?? '';

  if (review && !editing) {
    return (
      <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm dark:border-blue-900 dark:bg-blue-950/30">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold">Sizin yorumunuz</p>
          <Stars value={review.rating} />
        </div>
        <p className="mt-1 whitespace-pre-wrap">{review.body}</p>
        {review.status === 'hidden' && (
          <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-300">Bu yorum yönetici tarafından yayından kaldırıldı; herkese açık sayfada görünmüyor.</p>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          <button className="btn-secondary btn-sm" onClick={() => setEditing(true)} disabled={!allowed}>
            Düzenle
          </button>
          <button
            className="btn-danger-soft btn-sm"
            disabled={remove.isPending}
            onClick={async () => {
              if (await confirmDialog({ message: 'Yorumunuz silinsin mi?', danger: true, confirmText: 'Sil' })) remove.mutate();
            }}
          >
            Sil
          </button>
        </div>
        {!allowed && reason && <p className="mt-1 text-xs text-slate-500">{reason}</p>}
      </div>
    );
  }

  if (!allowed) return <p className="rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-600 dark:bg-slate-900/50 dark:text-slate-300">{reason ?? 'Şu an yorum yazamazsınız.'}</p>;

  const r = rating ?? existingRating;
  const b = body ?? existingBody;
  const problem = b.trim() ? reviewTextProblem(b) : null;
  return (
    <form
      className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700"
      onSubmit={(e) => {
        e.preventDefault();
        if (r >= 1 && !reviewTextProblem(b)) save.mutate();
      }}
    >
      <p className="text-sm font-semibold">{review ? 'Yorumunuzu düzenleyin' : 'Yorum yazın'}</p>
      <StarPicker value={r} onChange={setRating} />
      <label className="block">
        <span className="sr-only">Yorum metni</span>
        <textarea
          className="input min-h-[96px] py-2"
          value={b}
          maxLength={REVIEW_MAX_LEN}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Deneyiminizi anlatın…"
        />
      </label>
      <div className="flex justify-between text-xs text-slate-500">
        <span className={problem ? 'text-red-700' : ''}>{problem ?? 'Yorumunuz yazar adınızla herkese açık görünür.'}</span>
        <span>
          {b.length}/{REVIEW_MAX_LEN}
        </span>
      </div>
      <p className="text-xs text-slate-500">
        Hakaret, reklam, kişisel veri (telefon, adres vb.) ve gerçeğe aykırı içerik yazmayın; bu tür yorumlar şikâyet üzerine kaldırılır.
        {as === 'business' && ' Yorumunuz işletmeniz adına yayınlanır.'}
      </p>
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" disabled={save.isPending || r < 1 || !!reviewTextProblem(b)}>
          {save.isPending && <Spinner />} {review ? 'Güncelle' : 'Yayınla'}
        </button>
        {review && (
          <button type="button" className="btn-secondary" onClick={() => (setEditing(false), setRating(null), setBody(null))}>
            Vazgeç
          </button>
        )}
      </div>
    </form>
  );
}

function ReportBox({ reviewId, as, onDone }: { reviewId: string; as: ReviewAs; onDone: () => void }) {
  const [reason, setReason] = useState<ReportReason>('abuse');
  const [note, setNote] = useState('');
  const send = useMutation({
    mutationFn: () => reviewApi.report(as, reviewId, { reason, note: note.trim() || null }),
    onSuccess: () => {
      toast.success('Şikâyetiniz iletildi', 'Yönetici inceleyecek.');
      onDone();
    },
    onError: (e) => toast.error('Şikâyet iletilemedi', apiErrorMessage(e)),
  });
  return (
    <div className="mt-2 space-y-2 rounded-lg bg-slate-50 p-2 dark:bg-slate-900/40">
      <select className="input" value={reason} onChange={(e) => setReason(e.target.value as ReportReason)} aria-label="Şikâyet nedeni">
        {REPORT_REASONS.map((r) => (
          <option key={r} value={r}>
            {REPORT_REASON_LABELS[r]}
          </option>
        ))}
      </select>
      <input className="input" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="Not (isteğe bağlı)" />
      <div className="flex gap-2">
        <button className="btn-danger-soft btn-sm" disabled={send.isPending} onClick={() => send.mutate()}>
          {send.isPending && <Spinner />} Şikâyet et
        </button>
        <button className="btn-ghost btn-sm" onClick={onDone}>
          Vazgeç
        </button>
      </div>
    </div>
  );
}

function ReviewItem({ r, as }: { r: PublicReview; as: ReviewAs | null }) {
  const [reporting, setReporting] = useState(false);
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <span className="font-medium">{r.authorName}</span>
          {r.authorKind === 'shop' && <span className="badge ml-1.5 bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200">İşletme</span>}
          {r.verified && (
            <span className="badge ml-1.5 bg-emerald-100 text-emerald-800" title="Bu işletmeyle gerçek bir iş/alışveriş kaydı bulunan yazar">
              ✓ Doğrulanmış müşteri
            </span>
          )}
        </div>
        <Stars value={r.rating} />
      </div>
      <p className="mt-1 whitespace-pre-wrap text-sm">{r.body}</p>
      <p className="mt-1 text-xs text-slate-500">
        {formatDate(r.createdAt)}
        {r.edited ? ' · düzenlendi' : ''}
      </p>
      {r.reply && (
        <div className="mt-2 rounded-lg border-l-4 border-blue-400 bg-slate-50 p-2 text-sm dark:bg-slate-900/40">
          <p className="text-xs font-semibold text-slate-500">İşletmenin yanıtı · {formatDate(r.reply.at)}</p>
          <p className="whitespace-pre-wrap">{r.reply.text}</p>
        </div>
      )}
      {as && !reporting && (
        <button className="mt-1 text-xs text-slate-500 underline hover:text-slate-800 relative before:absolute before:-inset-x-2 before:-inset-y-1 before:content-['']" onClick={() => setReporting(true)}>
          Şikâyet et
        </button>
      )}
      {as && reporting && <ReportBox reviewId={r.id} as={as} onDone={() => setReporting(false)} />}
    </li>
  );
}

/** Profil sayfasının yorum bölümü: puan özeti, yorum listesi, yorum yazma/düzenleme (müşteri hesabı ya da işletme yöneticisi). */
export function ReviewSection({ shop }: { shop: PublicShopDetail }) {
  const { as, why } = useReviewer();
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const list = useQuery({
    queryKey: ['public-reviews', shop.slug, page],
    queryFn: () => publicShowcase.reviews(shop.slug, page, 10),
    enabled: shop.reviews.enabled,
    placeholderData: (p) => p,
  });
  if (!shop.reviews.enabled) return null;
  const { count, average, distribution } = shop.reviews;
  const max = Math.max(1, ...distribution.map((d) => d.count));

  return (
    <section className="card space-y-4" aria-label="Yorumlar">
      <h2 className="text-base font-semibold">Yorumlar ve puan</h2>
      <div className="flex flex-wrap items-center gap-5">
        <div className="text-center">
          <div className="text-3xl font-bold">{count ? average.toFixed(1) : '—'}</div>
          <Stars value={average} />
          <div className="text-xs text-slate-500">{count} yorum</div>
        </div>
        <ul className="min-w-[10rem] flex-1 space-y-1 text-xs">
          {[...distribution].reverse().map((d) => (
            <li key={d.stars} className="flex items-center gap-2">
              <span className="w-6 text-right">{d.stars}★</span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                <span className="block h-full bg-amber-400" style={{ width: `${(d.count / max) * 100}%` }} />
              </span>
              <span className="w-6 text-slate-500">{d.count}</span>
            </li>
          ))}
        </ul>
      </div>

      {as ? (
        <ReviewForm slug={shop.slug} as={as} />
      ) : user ? (
        <p className="rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-600 dark:bg-slate-900/50 dark:text-slate-300">{why}</p>
      ) : (
        <p className="rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-600 dark:bg-slate-900/50 dark:text-slate-300">
          Yorum yazmak için{' '}
          <Link to="/login" className="font-medium text-blue-700 underline">
            giriş yapın
          </Link>{' '}
          ya da{' '}
          <Link to="/register" className="font-medium text-blue-700 underline">
            kayıt olun
          </Link>
          .
        </p>
      )}

      {list.isLoading ? (
        <LoadingBlock rows={1} />
      ) : !list.data?.items.length ? (
        <p className="text-sm text-slate-500">Henüz yorum yok. İlk yorumu siz yazın.</p>
      ) : (
        <>
          <ul className="divide-y divide-slate-200 dark:divide-slate-700">
            {list.data.items.map((r) => (
              <ReviewItem key={r.id} r={r} as={as} />
            ))}
          </ul>
          {list.data.meta.pageCount > 1 && (
            <div className="flex items-center justify-center gap-3 text-sm">
              <button className="btn-secondary btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                ← Önceki
              </button>
              <span className="text-slate-500">
                {page} / {list.data.meta.pageCount}
              </span>
              <button className="btn-secondary btn-sm" disabled={page >= list.data.meta.pageCount} onClick={() => setPage(page + 1)}>
                Sonraki →
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
