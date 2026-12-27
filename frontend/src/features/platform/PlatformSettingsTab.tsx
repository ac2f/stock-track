import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchCacheStatus, fetchPlatformSettings, flushCache, updatePlatformSettings } from '../../api/platform.api';
import { customerNoticesApi } from '../../api/customerNotices.api';
import { confirmDialog } from '../../components/ConfirmDialog';
import { LoadingBlock, Spinner } from '../../components/ui/Loading';
import { apiErrorMessage, toast } from '../../lib/toast';
import { NumberInput } from '../../components/ui/NumberInput';

/** Kayıt kuralları (açık mı, onay gerekir mi, deneme süresi) ve önbellek (Redis) durumu. */
export function PlatformSettingsTab() {
  return (
    <div className="space-y-4">
      <RegistrationCard />
      <NoticeChannelsCard />
      <CacheCard />
    </div>
  );
}

/** Müşteri bildirim kanallarının platform durumu (sırlar gösterilmez; yalnız "yapılandırılmış mı"). */
function NoticeChannelsCard() {
  const { data } = useQuery({ queryKey: ['platform', 'notice-channels'], queryFn: customerNoticesApi.platformChannels });
  if (!data) return null;
  const badge = (ok: boolean, yes: string, no: string) => (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${ok ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>{ok ? yes : no}</span>
  );
  return (
    <section className="card space-y-2">
      <h3 className="text-sm font-semibold">Müşteri bildirim kanalları</h3>
      <ul className="space-y-1 text-sm">
        <li className="flex items-center justify-between gap-2">
          <span>E-posta (SMTP)</span>
          {badge(data.email.provider === 'smtp' && data.email.configured, 'Yapılandırılmış', 'Yapılandırılmamış (günlüğe yazılır, gönderilmez)')}
        </li>
        <li className="flex items-center justify-between gap-2">
          <span>WhatsApp (sistem kimliği)</span>
          {badge(data.whatsapp.configured, 'Yapılandırılmış', 'Yok (işletme kendi kimliğini girebilir)')}
        </li>
      </ul>
      <p className="text-xs text-slate-500">Çıkış bağlantısı tabanı: {data.publicApiUrl}. Ayrıntı: docs/ISLETIM.md.</p>
    </section>
  );
}

function RegistrationCard() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['platform', 'settings'], queryFn: fetchPlatformSettings });
  const [trial, setTrial] = useState('14');
  useEffect(() => {
    if (data) setTrial(String(data.trialDays));
  }, [data]);
  const save = useMutation({
    mutationFn: updatePlatformSettings,
    onSuccess: (s) => {
      qc.setQueryData(['platform', 'settings'], s);
      qc.invalidateQueries({ queryKey: ['registration-options'] });
      toast.success('Kaydedildi');
    },
    onError: (e) => toast.error('Kaydedilemedi', apiErrorMessage(e)),
  });
  if (!data) return <LoadingBlock rows={2} />;
  return (
    <section className="card space-y-4">
      <div>
        <h2 className="text-base font-semibold">İşletme kaydı</h2>
        <p className="text-xs text-slate-500">
          Kayıt formu: <code>/register</code>. Her yeni işletme kendi boş sistemiyle başlar.
        </p>
      </div>
      <label className="flex items-start gap-3">
        <input type="checkbox" className="mt-1 h-5 w-5" checked={data.registrationOpen} disabled={save.isPending} onChange={(e) => save.mutate({ registrationOpen: e.target.checked })} />
        <span>
          <span className="block text-sm font-medium">Herkese açık kayıt açık</span>
          <span className="block text-xs text-slate-500">Kapalıyken form çalışmaz; işletme eklemek sizin elinizdedir.</span>
        </span>
      </label>
      <label className="flex items-start gap-3">
        <input type="checkbox" className="mt-1 h-5 w-5" checked={data.registrationAutoApprove} disabled={save.isPending} onChange={(e) => save.mutate({ registrationAutoApprove: e.target.checked })} />
        <span>
          <span className="block text-sm font-medium">Kayıtları otomatik onayla</span>
          <span className="block text-xs text-slate-500">Kapalıyken her yeni işletme "Onay bekliyor" olur ve siz onaylayana kadar giremez.</span>
        </span>
      </label>
      <label className="block">
        <span className="label">Müşteri hesabı kaydı (sektör dışı müşteriler)</span>
        <select className="input !w-auto" value={data.customerRegistration} disabled={save.isPending} onChange={(e) => save.mutate({ customerRegistration: e.target.value as 'open' | 'approval' | 'closed' })}>
          <option value="open">Açık — hemen etkin</option>
          <option value="approval">Onaylı — siz onaylayana kadar bekler</option>
          <option value="closed">Kapalı</option>
        </select>
      </label>
      <label className="flex items-start gap-3">
        <input type="checkbox" className="mt-1 h-5 w-5" checked={data.advancedFinance} disabled={save.isPending} onChange={(e) => save.mutate({ advancedFinance: e.target.checked })} />
        <span>
          <span className="block text-sm font-medium">Gelişmiş mali özellikler (tüm işletmeler için varsayılan)</span>
          <span className="block text-xs text-slate-500">
            KDV/tevkifat, resmî biçimli belge numarası, kredi limiti, çek/senet, taksit planı ve e-Fatura taslağı. Öntanımlı KAPALI:
            ürün yalnız stok takip aracıdır, ödeme tutarları işletmenin kendi notlarıdır. İşletme satırından işletme işletme
            açıp kapatabilirsiniz (işletmeye özel değer bu varsayılanı geçer).
          </span>
        </span>
      </label>
      <label className="flex items-start gap-3">
        <input type="checkbox" className="mt-1 h-5 w-5" checked={data.showcaseEnabled} disabled={save.isPending} onChange={(e) => save.mutate({ showcaseEnabled: e.target.checked })} />
        <span>
          <span className="block text-sm font-medium">Vitrin (herkese açık işletme sayfaları) açık</span>
          <span className="block text-xs text-slate-500">
            Kapalıyken /vitrin ve /i/kısa-ad sayfaları içerik göstermez; işletmeler profillerini yine düzenleyebilir.
          </span>
        </span>
      </label>
      <label className="flex items-start gap-3">
        <input type="checkbox" className="mt-1 h-5 w-5" checked={data.reviewsEnabled} disabled={save.isPending} onChange={(e) => save.mutate({ reviewsEnabled: e.target.checked })} />
        <span>
          <span className="block text-sm font-medium">Yorum ve puanlar açık</span>
          <span className="block text-xs text-slate-500">Kapalıyken yeni yorum yazılamaz ve mevcut yorumlar/puanlar herkese açık sayfalarda gösterilmez.</span>
        </span>
      </label>
      <div className="flex flex-wrap items-end gap-2">
        <label className="block">
          <span className="label">Deneme süresi (gün; 0 = süresiz)</span>
          <NumberInput className="input !w-32" min={0} max={3650} value={trial} onChange={(e) => setTrial(e.target.value)} />
        </label>
        <button className="btn-primary" disabled={save.isPending || Number(trial) === data.trialDays || trial === ''} onClick={() => save.mutate({ trialDays: Number(trial) })}>
          {save.isPending && <Spinner />} Kaydet
        </button>
      </div>
    </section>
  );
}

function CacheCard() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['platform', 'cache'], queryFn: fetchCacheStatus, refetchInterval: 15_000 });
  const flush = useMutation({
    mutationFn: flushCache,
    onSuccess: (r) => {
      toast.success('Önbellek temizlendi', `${r.removed} grup silindi.`);
      qc.invalidateQueries({ queryKey: ['platform', 'cache'] });
    },
    onError: (e) => toast.error('Temizlenemedi', apiErrorMessage(e)),
  });
  if (isLoading || !data) return <LoadingBlock rows={2} />;
  const modeText = data.mode === 'redis' ? (data.ready ? 'Redis — bağlı' : 'Redis — BAĞLANTI YOK (veritabanından okunuyor)') : data.mode === 'memory' ? 'Süreç içi bellek (Redis yok)' : 'Kapalı';
  const tone = data.mode === 'redis' && !data.ready ? 'text-red-700' : data.mode === 'redis' ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300';
  return (
    <section className="card space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">Önbellek</h2>
          <p className={`text-sm font-medium ${tone}`}>{modeText}</p>
        </div>
        <button
          className="btn-secondary btn-sm"
          disabled={flush.isPending}
          onClick={async () => {
            if (await confirmDialog({ title: 'Önbellek temizlensin mi?', message: 'Veri silinmez; yalnız ilk okumalar bir an yavaşlar.', confirmText: 'Temizle' })) flush.mutate();
          }}
        >
          {flush.isPending && <Spinner />} Önbelleği temizle
        </button>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <Stat label="İsabet oranı" value={data.hitRatio === null ? '—' : `%${data.hitRatio}`} />
        <Stat label="İsabet / ıska" value={`${data.hits} / ${data.misses}`} />
        <Stat label="Otomatik silme" value={String(data.invalidations)} />
        <Stat label="Hata" value={String(data.errors)} warn={data.errors > 0} />
      </dl>
      {data.flushPending && <p className="text-xs font-medium text-amber-700">Redis kapalıyken değişiklik oldu: bağlantı gelince önbellek baştan kurulacak.</p>}
      {data.redis && (
        <p className="text-xs text-slate-500">
          Redis belleği: {data.redis.used_memory_human} · en çok {data.redis.maxmemory_human === '0B' ? 'sınırsız' : data.redis.maxmemory_human} · {data.redis.maxmemory_policy} · {data.redis.keys} anahtar
        </p>
      )}
      {Object.keys(data.byGroup).length > 0 && (
        <details className="text-xs text-slate-600 dark:text-slate-300">
          <summary className="cursor-pointer font-medium">Gruplara göre</summary>
          <ul className="mt-1 grid grid-cols-1 gap-x-4 sm:grid-cols-2">
            {Object.entries(data.byGroup).map(([g, v]) => (
              <li key={g}>
                <b>{g}</b>: {v.hits} isabet, {v.misses} ıska
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function Stat({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/40">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className={`text-lg font-semibold ${warn ? 'text-red-600' : ''}`}>{value}</dd>
    </div>
  );
}
