import { slideTabs } from '../../components/motion/slideTabs';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  REPORT_REASON_LABELS,
  shopPath,
  showcaseAdminApi,
  type AdminReview,
  type AdminReviewStatus,
  type ReportReason,
} from '../../api/showcase.api';
import { confirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingBlock, Spinner } from '../../components/ui/Loading';
import { formatDate } from '../../lib/format';
import { apiErrorMessage, toast } from '../../lib/toast';
import { Stars } from '../showcase/Stars';

const STATUS_LABEL: Record<AdminReviewStatus, string> = { reported: 'Şikâyetli', hidden: 'Gizlenenler', all: 'Hepsi' };

function Pager({ page, count, onPage }: { page: number; count: number; onPage: (n: number) => void }) {
  if (count <= 1) return null;
  return (
    <div className="flex items-center justify-center gap-3 text-sm">
      <button className="btn-secondary btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        ← Önceki
      </button>
      <span className="text-slate-500">
        {page} / {count}
      </span>
      <button className="btn-secondary btn-sm" disabled={page >= count} onClick={() => onPage(page + 1)}>
        Sonraki →
      </button>
    </div>
  );
}

/** Notu sorarak çalışır: tarayıcının prompt'u yerine satır içi alan. */
function ReviewRow({ r, onChanged }: { r: AdminReview; onChanged: () => void }) {
  const [note, setNote] = useState('');
  const [hiding, setHiding] = useState(false);
  const done = () => {
    setHiding(false);
    setNote('');
    onChanged();
  };
  const onError = (e: unknown) => toast.error('İşlem yapılamadı', apiErrorMessage(e));
  const hide = useMutation({ mutationFn: () => showcaseAdminApi.hideReview(r.id, note.trim() || null), onSuccess: done, onError });
  const unhide = useMutation({ mutationFn: () => showcaseAdminApi.unhideReview(r.id), onSuccess: done, onError });
  const dismiss = useMutation({ mutationFn: () => showcaseAdminApi.dismissReports(r.id), onSuccess: done, onError });
  const busy = hide.isPending || unhide.isPending || dismiss.isPending;
  return (
    <li className="space-y-1.5 py-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">
          {r.authorName} <span className="text-xs font-normal text-slate-500">({r.authorKind === 'business' ? 'işletme' : 'müşteri'}) →</span>{' '}
          {r.slug ? (
            <Link className="text-blue-700 underline dark:text-blue-300" to={shopPath(r.slug)} target="_blank">
              {r.shopName}
            </Link>
          ) : (
            r.shopName
          )}
        </span>
        <Stars value={r.rating} />
      </div>
      <p className="whitespace-pre-wrap">{r.body}</p>
      <p className="text-xs text-slate-500">
        {formatDate(r.createdAt)}
        {r.verified ? ' · doğrulanmış' : ''}
        {r.status === 'hidden' ? ` · GİZLİ${r.hiddenNote ? ` (${r.hiddenNote})` : ''}` : ''}
      </p>
      {r.reports.length > 0 && (
        <ul className="space-y-0.5 rounded-lg bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          {r.reports.map((x, i) => (
            <li key={i}>
              {x.status === 'open' ? '● ' : '○ '}
              {REPORT_REASON_LABELS[x.reason as ReportReason] ?? x.reason}
              {x.note ? ` — ${x.note}` : ''} · {formatDate(x.at)}
            </li>
          ))}
        </ul>
      )}
      {hiding ? (
        <div className="flex flex-wrap items-center gap-2">
          <input className="input !w-72" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Gizleme notu (isteğe bağlı)" />
          <button className="btn-danger btn-sm" disabled={busy} onClick={() => hide.mutate()}>
            {hide.isPending && <Spinner />} Gizle
          </button>
          <button className="btn-ghost btn-sm" onClick={() => setHiding(false)}>
            Vazgeç
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {r.status === 'hidden' ? (
            <button className="btn-secondary btn-sm" disabled={busy} onClick={() => unhide.mutate()}>
              Yeniden yayınla
            </button>
          ) : (
            <button className="btn-danger-soft btn-sm" disabled={busy} onClick={() => setHiding(true)}>
              Yayından kaldır
            </button>
          )}
          {r.openReports > 0 && (
            <button className="btn-secondary btn-sm" disabled={busy} onClick={() => dismiss.mutate()}>
              Şikâyeti geçersiz say
            </button>
          )}
        </div>
      )}
    </li>
  );
}

function ReviewQueue() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<AdminReviewStatus>('reported');
  const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ['platform', 'showcase', 'reviews', status, page], queryFn: () => showcaseAdminApi.reviews(status, page, 10), placeholderData: (p) => p });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['platform', 'showcase'] });
  return (
    <section className="card space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Yorum kuyruğu</h2>
        <div ref={slideTabs} className="flex gap-1" role="tablist">
          {(Object.keys(STATUS_LABEL) as AdminReviewStatus[]).map((s) => (
            <button
              key={s}
              role="tab"
              aria-selected={status === s}
              className={`min-h-[34px] rounded-lg px-3 text-sm ${status === s ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200'}`}
              onClick={() => (setStatus(s), setPage(1))}
            >
              {STATUS_LABEL[s]}
            </button>
          ))}
        </div>
      </div>
      {q.isLoading ? (
        <LoadingBlock rows={1} />
      ) : !q.data?.items.length ? (
        <EmptyState icon="✅" title={status === 'reported' ? 'Bekleyen şikâyet yok' : 'Kayıt yok'} compact />
      ) : (
        <>
          <ul className="divide-y divide-slate-200 dark:divide-slate-700">
            {q.data.items.map((r) => (
              <ReviewRow key={r.id} r={r} onChanged={refresh} />
            ))}
          </ul>
          <Pager page={page} count={q.data.meta.pageCount} onPage={setPage} />
        </>
      )}
    </section>
  );
}

function FeaturedList() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['platform', 'showcase', 'featured'], queryFn: showcaseAdminApi.featured });
  const remove = useMutation({
    mutationFn: (id: string) => showcaseAdminApi.removeFeatured(id, null),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['platform', 'showcase'] }),
    onError: (e) => toast.error('Kaldırılamadı', apiErrorMessage(e)),
  });
  return (
    <section className="card space-y-2">
      <h2 className="text-base font-semibold">Öne çıkarılanlar</h2>
      {q.isLoading ? (
        <LoadingBlock rows={1} />
      ) : !q.data?.length ? (
        <EmptyState icon="⭐" title="Öne çıkarılan öğe yok" compact />
      ) : (
        <ul className="divide-y divide-slate-200 dark:divide-slate-700">
          {q.data.map((it) => (
            <li key={it.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
              <span className={`badge ${it.live ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200'}`}>{it.live ? 'Yayında' : 'Pasif/süresi doldu'}</span>
              <div className="min-w-[10rem] flex-1">
                <div className="font-medium">
                  {it.shopName}
                  {it.title ? ` — ${it.title}` : ''}
                </div>
                <div className="text-xs text-slate-500">
                  {it.kind === 'profile' ? 'profil' : 'kart'} · {it.endsAt ? `bitiş ${formatDate(it.endsAt)}` : 'süresiz'}
                </div>
              </div>
              <button
                className="btn-danger-soft btn-sm"
                disabled={remove.isPending}
                onClick={async () => {
                  if (await confirmDialog({ message: `"${it.shopName}" öne çıkarması kaldırılsın mı?`, danger: true, confirmText: 'Kaldır' })) remove.mutate(it.id);
                }}
              >
                Kaldır
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Profiles() {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ['platform', 'showcase', 'profiles', page], queryFn: () => showcaseAdminApi.profiles(page, 10), placeholderData: (p) => p });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['platform', 'showcase'] });
  const onError = (e: unknown) => toast.error('İşlem yapılamadı', apiErrorMessage(e));
  const hide = useMutation({ mutationFn: (id: string) => showcaseAdminApi.hideProfile(id, null), onSuccess: refresh, onError });
  const unhide = useMutation({ mutationFn: (id: string) => showcaseAdminApi.unhideProfile(id), onSuccess: refresh, onError });
  return (
    <section className="card space-y-2">
      <h2 className="text-base font-semibold">Herkese açık profiller</h2>
      <p className="text-xs text-slate-500">Uygunsuz bir profili yayından kaldırabilirsiniz; işletme kendisi yeniden açamaz (öne çıkarma ve fotoğraflar da görünmez).</p>
      {q.isLoading ? (
        <LoadingBlock rows={1} />
      ) : !q.data?.items.length ? (
        <EmptyState icon="🪪" title="Herkese açık profil yok" compact />
      ) : (
        <>
          <ul className="divide-y divide-slate-200 dark:divide-slate-700">
            {q.data.items.map((p) => (
              <li key={p.shopId} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <div className="min-w-[10rem] flex-1">
                  <div className="font-medium">
                    {p.moderationHidden ? (
                      p.name
                    ) : (
                      <Link className="text-blue-700 underline dark:text-blue-300" to={shopPath(p.slug)} target="_blank">
                        {p.name}
                      </Link>
                    )}
                  </div>
                  <div className="text-xs text-slate-500">
                    {[p.district, p.province].filter(Boolean).join('/') || '—'} · {p.photos} fotoğraf · {p.reviews} yorum
                    {p.moderationHidden ? ` · ENGELLİ${p.moderationNote ? ` (${p.moderationNote})` : ''}` : ''}
                  </div>
                </div>
                {p.moderationHidden ? (
                  <button className="btn-secondary btn-sm" disabled={unhide.isPending} onClick={() => unhide.mutate(p.shopId)}>
                    Engeli kaldır
                  </button>
                ) : (
                  <button
                    className="btn-danger-soft btn-sm"
                    disabled={hide.isPending}
                    onClick={async () => {
                      if (await confirmDialog({ message: `"${p.name}" profili yayından kaldırılsın mı?`, danger: true, confirmText: 'Yayından kaldır' })) hide.mutate(p.shopId);
                    }}
                  >
                    Yayından kaldır
                  </button>
                )}
              </li>
            ))}
          </ul>
          <Pager page={page} count={q.data.meta.pageCount} onPage={setPage} />
        </>
      )}
    </section>
  );
}

/** Platform › Yorumlar: şikâyet kuyruğu, öne çıkarılanlar ve profil moderasyonu. */
export function ShowcaseModerationTab() {
  const stats = useQuery({ queryKey: ['platform', 'showcase', 'stats'], queryFn: showcaseAdminApi.stats });
  const s = stats.data;
  return (
    <div className="space-y-4">
      {s && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(
            [
              ['Açık şikâyet', s.openReports],
              ['Gizlenen yorum', s.hiddenReviews],
              ['Açık profil', s.publicProfiles],
              ['Yayındaki öne çıkarma', s.liveFeatured],
            ] as const
          ).map(([label, n]) => (
            <div key={label} className="card text-center">
              <div className="text-2xl font-bold">{n}</div>
              <div className="text-xs text-slate-500">{label}</div>
            </div>
          ))}
        </div>
      )}
      <ReviewQueue />
      <FeaturedList />
      <Profiles />
    </div>
  );
}
