import { todayIso, daysAgoIso } from '../../lib/format';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createInstallationLicense,
  createIssuedLicense,
  fetchExpiringBusinesses,
  fetchIssuedLicense,
  fetchIssuedLicenses,
  fetchLimitsOverview,
  fetchPlans,
  fetchSigner,
  LIMIT_KEYS,
  LIMIT_LABELS,
  reviseIssuedLicense,
  revokeIssuedLicense,
  usageText,
  type ExpiringBusiness,
  type IssuedLicense,
  type IssuedLicenseStatus,
  type LimitKey,
} from '../../api/licensing.api';
import { confirmDialog } from '../../components/ConfirmDialog';
import { LoadingBlock, Spinner } from '../../components/ui/Loading';
import { SHOP_FEATURES } from '../../lib/shop';
import { apiErrorMessage, toast } from '../../lib/toast';
import { parseNumber } from '../../lib/numberText';
import { closeSaved } from '../../lib/closeSaved';

const STATUS: Record<IssuedLicenseStatus, { label: string; cls: string }> = {
  active: { label: 'Geçerli', cls: 'bg-emerald-100 text-emerald-800' },
  superseded: { label: 'Yenisi var', cls: 'bg-slate-100 text-slate-600' },
  revoked: { label: 'İptal', cls: 'bg-red-100 text-red-800' },
};

/** "" → boş (dokunma), ∞ → sınırsız, sayı → sayı; geçersiz → 'bad'. */
function parseDraft(v: string): number | null | undefined | 'bad' {
  const t = v.trim();
  if (t === '') return undefined;
  if (t === '∞') return null;
  const n = parseNumber(t);
  return n !== null && Number.isInteger(n) && n >= 0 ? n : 'bad';
}

const dateText = (d: string | null) => d ?? 'süresiz';
const daysText = (n: number | null) => (n === null ? '' : n < 0 ? `${-n} gün önce bitti` : n === 0 ? 'bugün bitiyor' : `${n} gün kaldı`);

async function copyKey(id: string) {
  try {
    const { license } = await fetchIssuedLicense(id);
    await navigator.clipboard.writeText(license.key ?? '');
    toast.success('Lisans anahtarı kopyalandı');
  } catch (e) {
    toast.error('Kopyalanamadı', apiErrorMessage(e));
  }
}

/**
 * Platform › Lisans: panelden işletme lisansı oluşturma/düzenleme/iptal, süresi bitmek üzere olanlar ve kurulum
 * lisansı üretimi. Yalnız sistem sahibi (sunucuda da rol denetimi vardır). İmzalama özel anahtarı sunucudadır.
 */
export function IssuedLicensesPanel() {
  const signer = useQuery({ queryKey: ['platform', 'signer'], queryFn: fetchSigner });
  const [form, setForm] = useState<{ license?: IssuedLicense; shopId?: string; extendDays?: number } | null>(null);
  const can = !!signer.data?.configured;
  return (
    <div className="space-y-4">
      <section className="card space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-semibold">Lisans anahtarları (işletme)</h2>
          {signer.data &&
            (can ? (
              <span className="badge bg-emerald-100 text-emerald-800">İmzalama anahtarı hazır</span>
            ) : (
              <span className="badge bg-amber-100 text-amber-900">İmzalama anahtarı yapılandırılmamış</span>
            ))}
          <button className="btn-primary btn-sm ml-auto" disabled={!can} onClick={() => setForm({})}>
            Yeni lisans oluştur
          </button>
        </div>
        <p className="text-xs text-slate-500">
          Her işletme için imzalı (Ed25519) bir anahtar üretilir; işletme kimliği anahtara gömülüdür, başka işletmede geçersizdir. Lisans
          oluşturma/düzenleme işletmenin limitlerini ve abonelik bitişini günceller. Düzenleme yeni sürüm açar, eski sürüm iptal olur.
        </p>
        {signer.data && !can && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-900/30 dark:text-amber-100">
            {signer.data.reason ?? 'Sunucuda LICENSE_SIGNING_KEY tanımlı değil.'} Anahtar tanımlanmadan lisans üretilmez (imzasız kayıt tutulmaz).
          </p>
        )}
      </section>

      {form && <LicenseForm key={form.license?.id ?? form.shopId ?? 'new'} initial={form} onDone={() => setForm(closeSaved((f) => f.license?.id ?? f.shopId, form.license?.id ?? form.shopId))} />}
      <ExpiringList canSign={can} onCreate={(shopId) => setForm({ shopId })} onEdit={(l, extendDays) => setForm({ license: l, extendDays })} />
      <LicenseList canSign={can} onEdit={(l) => setForm({ license: l })} />
      <InstallationCard canSign={can} trusted={!!signer.data?.trustedByServer} />
    </div>
  );
}

function ExpiringList({ canSign, onCreate, onEdit }: { canSign: boolean; onCreate: (shopId: string) => void; onEdit: (l: IssuedLicense, extendDays?: number) => void }) {
  const qc = useQueryClient();
  const [days, setDays] = useState(30);
  const { data, isLoading } = useQuery({ queryKey: ['platform', 'licenses', 'expiring', days], queryFn: () => fetchExpiringBusinesses(days) });
  const extend = useMutation({
    mutationFn: ({ id, n }: { id: string; n: number }) => reviseIssuedLicense(id, { extendDays: n }),
    onSuccess: (l) => {
      toast.success(`Süre uzatıldı: ${dateText(l.expiresAt)} (yeni sürüm v${l.version})`);
      void qc.invalidateQueries({ queryKey: ['platform'] });
    },
    onError: (e) => toast.error('Uzatılamadı', apiErrorMessage(e)),
  });
  const openEdit = async (b: ExpiringBusiness, n?: number) => {
    if (!b.license) return onCreate(b.shopId);
    const { license } = await fetchIssuedLicense(b.license.id);
    onEdit(license, n);
  };
  return (
    <section className="card space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold">Süresi bitmek üzere olanlar</h3>
        <select className="input w-auto" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Gün aralığı">
          {[7, 30, 60, 90].map((d) => (
            <option key={d} value={d}>{d} gün içinde</option>
          ))}
        </select>
      </div>
      {isLoading ? (
        <LoadingBlock rows={2} />
      ) : !data?.length ? (
        <p className="text-sm text-slate-500">Bu aralıkta bitecek ya da süresi dolmuş işletme yok.</p>
      ) : (
        <ul className="divide-y divide-slate-200 dark:divide-slate-700">
          {data.map((b) => (
            <li key={b.shopId} className="flex flex-wrap items-center gap-2 py-2 text-sm">
              <div className="min-w-[12rem] flex-1">
                <div className="font-medium">{b.name}</div>
                <div className={`text-xs ${b.daysLeft < 0 ? 'text-red-700' : 'text-slate-500'}`}>
                  Bitiş {b.subscriptionUntil} · {daysText(b.daysLeft)}
                  {b.license ? ` · ${b.license.licenseCode} v${b.license.version}` : ' · lisans kaydı yok'}
                </div>
                <div className="mt-0.5 flex flex-wrap gap-1 text-xs">
                  {(['stockItems', 'pendingQuotes', 'customers', 'showcaseFeatured', 'priceStrategies'] as LimitKey[]).map((k) => (
                    <span key={k} className={`badge ${b.over.includes(k) ? 'bg-red-100 text-red-800' : 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200'}`}>
                      {LIMIT_LABELS[k]} {usageText(b.usage[k], b.limits[k])}
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {b.license ? (
                  <>
                    {[30, 90].map((n) => (
                      <button key={n} className="btn-secondary btn-sm" disabled={!canSign || extend.isPending} onClick={() => extend.mutate({ id: b.license!.id, n })}>
                        +{n} gün
                      </button>
                    ))}
                    <button className="btn-ghost btn-sm" disabled={!canSign} onClick={() => void openEdit(b)}>Ek limit tanımla</button>
                  </>
                ) : (
                  <button className="btn-secondary btn-sm" disabled={!canSign} onClick={() => onCreate(b.shopId)}>Lisans oluştur</button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function LicenseList({ canSign, onEdit }: { canSign: boolean; onEdit: (l: IssuedLicense) => void }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<IssuedLicenseStatus | 'all'>('active');
  const [period, setPeriod] = useState<'' | 'expiring' | 'expired'>('');
  const [shopId, setShopId] = useState('');
  const [q, setQ] = useState('');
  const shops = useQuery({ queryKey: ['platform', 'limits'], queryFn: fetchLimitsOverview });
  const { data, isLoading } = useQuery({
    queryKey: ['platform', 'licenses', 'list', status, period, shopId, q],
    queryFn: () =>
      fetchIssuedLicenses({
        kind: 'business',
        status,
        shopId: shopId || undefined,
        expiringInDays: period === 'expiring' ? 30 : undefined,
        expired: period === 'expired' ? true : undefined,
        q: q.trim() || undefined,
      }),
  });
  const revoke = useMutation({
    mutationFn: (l: IssuedLicense) => revokeIssuedLicense(l.id, {}),
    onSuccess: () => {
      toast.success('Lisans iptal edildi');
      void qc.invalidateQueries({ queryKey: ['platform'] });
    },
    onError: (e) => toast.error('İptal edilemedi', apiErrorMessage(e)),
  });
  return (
    <section className="card space-y-3">
      <h3 className="text-base font-semibold">Lisans kayıtları</h3>
      <div className="flex flex-wrap gap-2">
        <select className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value as IssuedLicenseStatus | 'all')} aria-label="Durum">
          <option value="active">Geçerli</option>
          <option value="all">Tümü (geçmiş dahil)</option>
          <option value="superseded">Yenisi alınmış</option>
          <option value="revoked">İptal edilmiş</option>
        </select>
        <select className="input w-auto" value={period} onChange={(e) => setPeriod(e.target.value as '' | 'expiring' | 'expired')} aria-label="Süre">
          <option value="">Süre: hepsi</option>
          <option value="expiring">30 gün içinde bitecek</option>
          <option value="expired">Süresi dolmuş</option>
        </select>
        <select className="input w-auto" value={shopId} onChange={(e) => setShopId(e.target.value)} aria-label="İşletme">
          <option value="">Tüm işletmeler</option>
          {(shops.data ?? []).map((s) => (
            <option key={s.shopId} value={s.shopId}>{s.name}</option>
          ))}
        </select>
        <input className="input w-auto" placeholder="Ara (işletme, kod)" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {isLoading ? (
        <LoadingBlock rows={3} />
      ) : !data?.length ? (
        <p className="text-sm text-slate-500">Kayıt yok.</p>
      ) : (
        <ul className="divide-y divide-slate-200 dark:divide-slate-700">
          {data.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
              <div className="min-w-[14rem] flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium">{l.shopName ?? l.licensee}</span>
                  <span className={`badge ${STATUS[l.status].cls}`}>{STATUS[l.status].label}</span>
                  {l.status === 'active' && l.expired && <span className="badge bg-red-600 text-white">süresi doldu</span>}
                </div>
                <div className="text-xs text-slate-500">
                  {l.licenseCode} · v{l.version} · bitiş {dateText(l.expiresAt)}
                  {l.status === 'active' && l.daysLeft !== null ? ` (${daysText(l.daysLeft)})` : ''} · {l.issuedByName ?? '—'} · {new Date(l.issuedAt).toLocaleDateString('tr-TR')}
                </div>
                <div className="text-xs text-slate-500">
                  {l.limits
                    ? LIMIT_KEYS.map((k) => `${LIMIT_LABELS[k]} ${l.limits![k] === null ? '∞' : (l.limits![k] ?? '—')}`).join(' · ')
                    : ''}
                </div>
                {l.revokeReason && <div className="text-xs text-red-700">İptal nedeni: {l.revokeReason}</div>}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button className="btn-secondary btn-sm" onClick={() => void copyKey(l.id)}>Anahtarı kopyala</button>
                {l.status === 'active' && (
                  <>
                    <button className="btn-ghost btn-sm" disabled={!canSign} onClick={() => onEdit(l)}>Düzenle</button>
                    <button
                      className="btn-danger-soft btn-sm"
                      disabled={revoke.isPending}
                      onClick={async () => {
                        if (await confirmDialog({ title: 'Lisans iptal edilsin mi?', message: 'Anahtar geçersiz sayılır. İşletmenin mevcut limitleri ve bitişi değişmez; veriler silinmez.', confirmText: 'İptal et', danger: true })) {
                          revoke.mutate(l);
                        }
                      }}
                    >
                      İptal et
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Oluştur (license yok) ya da düzenle (license var: yeni sürüm). */
function LicenseForm({ initial, onDone }: { initial: { license?: IssuedLicense; shopId?: string; extendDays?: number }; onDone: () => void }) {
  const qc = useQueryClient();
  const lic = initial.license;
  const shops = useQuery({ queryKey: ['platform', 'limits'], queryFn: fetchLimitsOverview });
  const plans = useQuery({ queryKey: ['platform', 'plans'], queryFn: fetchPlans });
  const today = todayIso();
  const plus = (d: number) => daysAgoIso(-d);
  const [shopId, setShopId] = useState(lic?.shopId ?? initial.shopId ?? '');
  const [expiresAt, setExpiresAt] = useState(lic?.expiresAt ?? plus(365));
  const [extend, setExtend] = useState(initial.extendDays ? String(initial.extendDays) : '');
  const [planKey, setPlanKey] = useState(lic?.planKey ?? '');
  const [limits, setLimits] = useState<Record<LimitKey, string>>(() => {
    const row = shops.data?.find((s) => s.shopId === (lic?.shopId ?? initial.shopId));
    return Object.fromEntries(
      LIMIT_KEYS.map((k) => {
        const v = lic ? lic.limits?.[k] : row?.limits[k];
        return [k, v === undefined ? '' : v === null ? '∞' : String(v)];
      }),
    ) as Record<LimitKey, string>;
  });
  const [features, setFeatures] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(SHOP_FEATURES.map((f) => [f.key, lic?.features ? lic.features.includes(f.key) : f.default])),
  );
  const [note, setNote] = useState(lic?.note ?? '');
  const save = useMutation({
    mutationFn: () => {
      const lim: Partial<Record<LimitKey, number | null>> = {};
      for (const k of LIMIT_KEYS) {
        const v = parseDraft(limits[k]);
        if (v === 'bad') throw new Error(`${LIMIT_LABELS[k]} limiti boş, ∞ ya da 0 veya büyük tam sayı olmalı.`);
        if (v !== undefined) lim[k] = v;
      }
      if (lic) {
        return reviseIssuedLicense(lic.id, {
          ...(extend.trim() ? { extendDays: Number(extend) } : { expiresAt }),
          planKey: planKey || undefined,
          limits: lim,
          features,
          note: note.trim() || null,
        });
      }
      if (!shopId) throw new Error('İşletme seçin.');
      return createIssuedLicense({ shopId, expiresAt, planKey: planKey || undefined, limits: lim, features, note: note.trim() || undefined });
    },
    onSuccess: (l) => {
      toast.success(lic ? `Yeni sürüm oluşturuldu (v${l.version}); eski sürüm iptal edildi` : 'Lisans oluşturuldu');
      void qc.invalidateQueries({ queryKey: ['platform'] });
      onDone();
    },
    onError: (e) => toast.error('Kaydedilemedi', apiErrorMessage(e)),
  });
  return (
    <section className="card space-y-3">
      <h3 className="font-semibold">{lic ? `Lisansı düzenle: ${lic.shopName ?? lic.licensee} (${lic.licenseCode} v${lic.version} → v${lic.version + 1})` : 'Yeni işletme lisansı'}</h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {!lic && (
          <label className="block sm:col-span-2">
            <span className="label">İşletme</span>
            <select className="input" value={shopId} onChange={(e) => setShopId(e.target.value)}>
              <option value="">Seçin…</option>
              {(shops.data ?? []).map((s) => (
                <option key={s.shopId} value={s.shopId}>{s.name}</option>
              ))}
            </select>
          </label>
        )}
        <label className="block">
          <span className="label">Bitiş tarihi</span>
          <input className="input" type="date" min={today} value={expiresAt} disabled={!!extend.trim()} onChange={(e) => setExpiresAt(e.target.value)} />
        </label>
        {lic && (
          <label className="block">
            <span className="label">ya da süreyi uzat (gün)</span>
            <input className="input" inputMode="numeric" value={extend} onChange={(e) => setExtend(e.target.value.replace(/\D/g, ''))} placeholder="örn. 30" />
          </label>
        )}
        <label className="block">
          <span className="label">Paket</span>
          <select className="input" value={planKey} onChange={(e) => setPlanKey(e.target.value)}>
            <option value="">{lic ? 'Değiştirme' : 'İşletmenin paketi'}</option>
            {(plans.data ?? []).filter((p) => p.isActive).map((p) => (
              <option key={p.key} value={p.key}>{p.name}</option>
            ))}
          </select>
        </label>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">Limitler</legend>
        <p className="text-xs text-slate-500">Boş = mevcut değer kalır, ∞ = sınırsız. Dolunca yalnız yeni ekleme engellenir; var olan veriler silinmez.</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {LIMIT_KEYS.map((k) => (
            <label key={k} className="block">
              <span className="label">{LIMIT_LABELS[k]}</span>
              <input className="input" inputMode="numeric" value={limits[k]} onChange={(e) => setLimits((s) => ({ ...s, [k]: e.target.value }))} />
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="space-y-1.5">
        <legend className="text-sm font-semibold">Özellikler</legend>
        {SHOP_FEATURES.map((f) => (
          <label key={f.key} className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-5 w-5" checked={!!features[f.key]} onChange={(e) => setFeatures((s) => ({ ...s, [f.key]: e.target.checked }))} />
            {f.label}
          </label>
        ))}
      </fieldset>
      <label className="block">
        <span className="label">Not (işletme görmez)</span>
        <input className="input" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <div className="flex gap-2">
        <button className="btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>
          {save.isPending && <Spinner />} {lic ? 'Yeni sürümü imzala' : 'Lisansı oluştur'}
        </button>
        <button className="btn-ghost" onClick={onDone}>Vazgeç</button>
      </div>
    </section>
  );
}

/** Kurulum lisansı (STL1): yazılımı çalıştıran firmaya; aynı imzalama anahtarıyla. */
function InstallationCard({ canSign, trusted }: { canSign: boolean; trusted: boolean }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [licensee, setLicensee] = useState('');
  const [max, setMax] = useState('');
  const [expires, setExpires] = useState('');
  const [features, setFeatures] = useState<Record<string, boolean>>(Object.fromEntries(SHOP_FEATURES.map((f) => [f.key, true])));
  const [apply, setApply] = useState(false);
  const [out, setOut] = useState<string | null>(null);
  const gen = useMutation({
    mutationFn: () =>
      createInstallationLicense({
        licensee: licensee.trim(),
        maxBusinesses: max.trim() ? Number(max) : null,
        expiresAt: expires || null,
        features: SHOP_FEATURES.every((f) => features[f.key]) ? null : SHOP_FEATURES.filter((f) => features[f.key]).map((f) => f.key),
        apply,
      }),
    onSuccess: (r) => {
      setOut(r.license.key ?? null);
      toast.success(r.applied ? 'Kurulum lisansı üretildi ve etkinleştirildi' : 'Kurulum lisansı üretildi');
      void qc.invalidateQueries({ queryKey: ['platform'] });
    },
    onError: (e) => toast.error('Üretilemedi', apiErrorMessage(e)),
  });
  return (
    <section className="card space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-semibold">Kurulum lisansı üret</h3>
        <button className="btn-ghost btn-sm" onClick={() => setOpen((o) => !o)}>{open ? 'Kapat' : 'Aç'}</button>
      </div>
      {open && (
        <>
          <p className="text-xs text-slate-500">
            Yazılımı çalıştıran firmaya verilen anahtar (en çok işletme, bitiş, izinli özellikler). Üretilen anahtarı o kurulumda Platform › Lisans alanına yapıştırın.
            {!trusted && ' Bu sunucu bu imzalama anahtarını doğrulayıcı olarak tanımıyor (LICENSE_PUBLIC_KEY); yalnız başka kurulum için üretebilirsiniz, burada etkinleştiremezsiniz.'}
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block"><span className="label">Lisans sahibi</span><input className="input" maxLength={160} value={licensee} onChange={(e) => setLicensee(e.target.value)} /></label>
            <label className="block"><span className="label">En çok işletme (boş = sınırsız)</span><input className="input" inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, ''))} /></label>
            <label className="block"><span className="label">Bitiş (boş = süresiz)</span><input className="input" type="date" value={expires} onChange={(e) => setExpires(e.target.value)} /></label>
          </div>
          <fieldset className="space-y-1.5">
            <legend className="text-sm font-semibold">İzinli özellikler</legend>
            {SHOP_FEATURES.map((f) => (
              <label key={f.key} className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="h-5 w-5" checked={!!features[f.key]} onChange={(e) => setFeatures((s) => ({ ...s, [f.key]: e.target.checked }))} />
                {f.label}
              </label>
            ))}
          </fieldset>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-5 w-5" checked={apply} disabled={!trusted} onChange={(e) => setApply(e.target.checked)} />
            Üretince bu kurulumda etkinleştir
          </label>
          <button className="btn-primary" disabled={!canSign || gen.isPending || licensee.trim().length < 2} onClick={() => gen.mutate()}>
            {gen.isPending && <Spinner />} Üret
          </button>
          {out && (
            <div className="space-y-1">
              <textarea className="input min-h-[72px] py-2 font-mono text-xs" readOnly value={out} onFocus={(e) => e.currentTarget.select()} />
              <button className="btn-secondary btn-sm" onClick={() => void navigator.clipboard.writeText(out).then(() => toast.success('Kopyalandı'))}>Kopyala</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
