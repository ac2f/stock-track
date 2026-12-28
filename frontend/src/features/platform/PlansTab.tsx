import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createPlan, deletePlan, fetchPlans, updatePlan, usageText, type PlanInput, type PlanView } from '../../api/licensing.api';
import { confirmDialog } from '../../components/ConfirmDialog';
import { LoadingBlock, Spinner } from '../../components/ui/Loading';
import { SHOP_FEATURES } from '../../lib/shop';
import { apiErrorMessage, toast } from '../../lib/toast';
import { NumberInput } from '../../components/ui/NumberInput';
import { parseNumber } from '../../lib/numberText';

/** "" → null (sınırsız), sayı → sayı; geçersiz → undefined. */
function parseLimit(v: string): number | null | undefined {
  const t = v.trim();
  if (t === '' || t === '∞') return null;
  const n = parseNumber(t);
  return n !== null && Number.isInteger(n) && n >= 0 ? n : undefined;
}
const show = (n: number | null) => (n === null ? '∞' : String(n));

/** Paketler: ad, şube/çalışan/cihaz limitleri, açık özellikler, süre, fiyat metni. İşletmeye Platform > İşletmeler'den atanır. */
export function PlansTab() {
  const { data, isLoading } = useQuery({ queryKey: ['platform', 'plans'], queryFn: fetchPlans });
  const [creating, setCreating] = useState(false);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Paket limitleri işletmeye atandığında geçer; işletmeye özel değer paketi ezer. Limit alanında <b>∞</b> (ya da boş) sınırsız demektir.
        </p>
        {!creating && (
          <button className="btn-secondary shrink-0" onClick={() => setCreating(true)}>
            + Yeni paket
          </button>
        )}
      </div>
      {creating && <PlanForm onDone={() => setCreating(false)} />}
      {isLoading && <LoadingBlock rows={2} />}
      {data?.map((p) => <PlanCard key={p.id} plan={p} />)}
    </div>
  );
}

function PlanCard({ plan }: { plan: PlanView }) {
  const qc = useQueryClient();
  const [edit, setEdit] = useState(false);
  const del = useMutation({
    mutationFn: () => deletePlan(plan.id),
    onSuccess: () => {
      toast.success('Paket silindi');
      void qc.invalidateQueries({ queryKey: ['platform', 'plans'] });
    },
    onError: (e) => toast.error('Silinemedi', apiErrorMessage(e)),
  });
  const toggle = useMutation({
    mutationFn: () => updatePlan(plan.id, { isActive: !plan.isActive }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['platform', 'plans'] }),
    onError: (e) => toast.error('Güncellenemedi', apiErrorMessage(e)),
  });
  if (edit) return <PlanForm plan={plan} onDone={() => setEdit(false)} />;
  return (
    <article className="card space-y-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="flex flex-wrap items-center gap-2 font-semibold">
            {plan.name} <code className="text-xs text-slate-500">{plan.key}</code>
            {!plan.isActive && <span className="badge bg-slate-200 text-slate-700">Pasif</span>}
          </h3>
          {plan.description && <p className="text-sm text-slate-600 dark:text-slate-300">{plan.description}</p>}
        </div>
        <div className="text-right text-xs text-slate-500">
          <p>{plan.shopCount} işletmede</p>
          {plan.priceText && <p className="font-medium text-slate-700 dark:text-slate-200">{plan.priceText}</p>}
        </div>
      </div>
      <p className="text-sm">
        Şube <b>{show(plan.limits.branches)}</b> · Çalışan <b>{show(plan.limits.employees)}</b> · Cihaz <b>{show(plan.limits.devices)}</b> · Stok <b>{show(plan.limits.stockItems)}</b> · Bekleyen teklif <b>{show(plan.limits.pendingQuotes)}</b> · Cari <b>{show(plan.limits.customers)}</b> · Vitrin öne çıkarma <b>{show(plan.limits.showcaseFeatured)}</b> · Fiyat stratejisi <b>{show(plan.limits.priceStrategies)}</b>
        {plan.durationDays ? ` · süre ${plan.durationDays} gün` : ''}
      </p>
      <p className="text-xs text-slate-500">
        Açık özellikler: {SHOP_FEATURES.filter((f) => plan.features[f.key]).map((f) => f.label).join(', ') || '—'}
      </p>
      <div className="flex flex-wrap gap-2">
        <button className="btn-secondary btn-sm" onClick={() => setEdit(true)}>Düzenle</button>
        <button className="btn-ghost btn-sm" disabled={toggle.isPending} onClick={() => toggle.mutate()}>
          {plan.isActive ? 'Pasife al' : 'Etkinleştir'}
        </button>
        <button
          className="btn-danger-soft btn-sm"
          disabled={del.isPending || plan.shopCount > 0}
          title={plan.shopCount > 0 ? 'Kullanılan paket silinmez; pasife alın.' : undefined}
          onClick={async () => {
            if (await confirmDialog({ title: 'Paket silinsin mi?', message: `"${plan.name}" silinecek.`, confirmText: 'Sil', danger: true })) del.mutate();
          }}
        >
          Sil
        </button>
      </div>
    </article>
  );
}

function PlanForm({ plan, onDone }: { plan?: PlanView; onDone: () => void }) {
  const qc = useQueryClient();
  const [key, setKey] = useState(plan?.key ?? '');
  const [name, setName] = useState(plan?.name ?? '');
  const [description, setDescription] = useState(plan?.description ?? '');
  const [branches, setBranches] = useState(plan ? show(plan.limits.branches) : '1');
  const [employees, setEmployees] = useState(plan ? show(plan.limits.employees) : '1');
  const [devices, setDevices] = useState(plan ? show(plan.limits.devices) : '2');
  const [stockItems, setStockItems] = useState(plan ? show(plan.limits.stockItems) : '50');
  const [pendingQuotes, setPendingQuotes] = useState(plan ? show(plan.limits.pendingQuotes) : '2');
  const [customers, setCustomers] = useState(plan ? show(plan.limits.customers) : '50');
  const [showcaseFeatured, setShowcaseFeatured] = useState(plan ? show(plan.limits.showcaseFeatured) : '1');
  const [priceStrategies, setPriceStrategies] = useState(plan ? show(plan.limits.priceStrategies) : '1');
  const [duration, setDuration] = useState(plan?.durationDays ? String(plan.durationDays) : '');
  const [price, setPrice] = useState(plan?.priceText ?? '');
  const [features, setFeatures] = useState<Record<string, boolean>>(
    plan?.features ?? Object.fromEntries(SHOP_FEATURES.map((f) => [f.key, f.default])),
  );
  const save = useMutation({
    mutationFn: () => {
      const b = parseLimit(branches);
      const e = parseLimit(employees);
      const d = parseLimit(devices);
      const st = parseLimit(stockItems);
      const pq = parseLimit(pendingQuotes);
      const cu = parseLimit(customers);
      const sf = parseLimit(showcaseFeatured);
      const ps = parseLimit(priceStrategies);
      if ([b, e, d, st, pq, cu, sf, ps].some((x) => x === undefined)) throw new Error('Limitler boş (sınırsız), ∞ ya da 0 veya büyük tam sayı olmalı.');
      const input: PlanInput = {
        name: name.trim(),
        description: description.trim() || null,
        maxBranches: b,
        maxEmployees: e,
        maxDevices: d,
        maxStockItems: st,
        maxPendingQuotes: pq,
        maxCustomers: cu,
        maxShowcaseFeatured: sf,
        maxPriceStrategies: ps,
        features,
        durationDays: duration.trim() ? Number(duration) : null,
        priceText: price.trim() || null,
      };
      return plan ? updatePlan(plan.id, input) : createPlan({ ...input, key: key.trim() });
    },
    onSuccess: () => {
      toast.success('Paket kaydedildi');
      void qc.invalidateQueries({ queryKey: ['platform', 'plans'] });
      onDone();
    },
    onError: (e) => toast.error('Kaydedilemedi', apiErrorMessage(e)),
  });
  return (
    <section className="card space-y-3">
      <h3 className="font-semibold">{plan ? `Paketi düzenle: ${plan.name}` : 'Yeni paket'}</h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {!plan && (
          <label className="block">
            <span className="label">Kod (küçük harf, rakam, tire)</span>
            <input className="input" value={key} maxLength={40} onChange={(e) => setKey(e.target.value.toLowerCase())} placeholder="pro" />
          </label>
        )}
        <label className="block">
          <span className="label">Ad</span>
          <input className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="block sm:col-span-3">
          <span className="label">Açıklama</span>
          <input className="input" value={description} maxLength={500} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Şube limiti</span>
          <input className="input" value={branches} onChange={(e) => setBranches(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Çalışan limiti (yönetici hariç)</span>
          <input className="input" value={employees} onChange={(e) => setEmployees(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Açık cihaz limiti</span>
          <input className="input" value={devices} onChange={(e) => setDevices(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Stok kalemi limiti (aktif)</span>
          <input className="input" value={stockItems} onChange={(e) => setStockItems(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Bekleyen teklif limiti</span>
          <input className="input" value={pendingQuotes} onChange={(e) => setPendingQuotes(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Cari müşteri limiti (aktif)</span>
          <input className="input" value={customers} onChange={(e) => setCustomers(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Vitrinde öne çıkarma hakkı (şube başına)</span>
          <input className="input" value={showcaseFeatured} onChange={(e) => setShowcaseFeatured(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Fiyat stratejisi sayısı</span>
          <input className="input" value={priceStrategies} onChange={(e) => setPriceStrategies(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Atanınca kiralama süresi (gün; boş = değiştirme)</span>
          <NumberInput className="input" min={1} value={duration} onChange={(e) => setDuration(e.target.value)} />
        </label>
        <label className="block sm:col-span-2">
          <span className="label">Fiyat metni (işletme görür)</span>
          <input className="input" value={price} maxLength={120} onChange={(e) => setPrice(e.target.value)} placeholder="Aylık 499 TL" />
        </label>
      </div>
      <fieldset className="space-y-1.5">
        <legend className="text-sm font-semibold">Açık özellikler (atanınca işletmeye uygulanır)</legend>
        {SHOP_FEATURES.map((f) => (
          <label key={f.key} className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-5 w-5" checked={!!features[f.key]} onChange={(e) => setFeatures((s) => ({ ...s, [f.key]: e.target.checked }))} />
            {f.label}
          </label>
        ))}
      </fieldset>
      <p className="text-xs text-slate-500">Önizleme: Şube {usageText(0, parseLimit(branches) ?? null)} · Çalışan {usageText(0, parseLimit(employees) ?? null)} · Cihaz {usageText(0, parseLimit(devices) ?? null)} · Stok {usageText(0, parseLimit(stockItems) ?? null)} · Bekleyen teklif {usageText(0, parseLimit(pendingQuotes) ?? null)} · Cari {usageText(0, parseLimit(customers) ?? null)} · Vitrin öne çıkarma {usageText(0, parseLimit(showcaseFeatured) ?? null)} · Fiyat stratejisi {usageText(0, parseLimit(priceStrategies) ?? null)}</p>
      <div className="flex gap-2">
        <button className="btn-primary" disabled={save.isPending || !name.trim() || (!plan && !key.trim())} onClick={() => save.mutate()}>
          {save.isPending && <Spinner />} Kaydet
        </button>
        <button className="btn-ghost" onClick={onDone}>Vazgeç</button>
      </div>
    </section>
  );
}
