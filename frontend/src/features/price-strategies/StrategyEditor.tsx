import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { fetchStrategyVocabulary, savePriceStrategy, testPriceStrategy, type ManualInputType, type PriceStrategy, type StrategyProblem, type StrategyValues } from '../../api/priceStrategies.api';
import { NumberInput } from '../../components/ui/NumberInput';
import { useDebounced } from '../../hooks/useDebounced';
import { useLeaveGuard } from '../../hooks/useLeaveGuard';
import { formatMoney, formatNumber } from '../../lib/format';
import { constantRow, draftToBody, draftToDefinition, emptyStrategy, insertAt, moveRow, newConstant, newInput, newStep, optionList, strategyToDraft, type StrategyDraft } from '../../lib/strategyDraft';
import { apiErrorMessage, toast } from '../../lib/toast';
import { AskField } from './AskField';

const FUNCTIONS: { text: string; caret: number; title: string }[] = [
  { text: 'enküçük(; )', caret: 8, title: 'En küçüğü: enküçük(1; iş sayısı / 10)' },
  { text: 'enbüyük(; )', caret: 8, title: 'En büyüğü: enbüyük(EnAz; Tutar)' },
  { text: 'eğer(; ; )', caret: 5, title: 'Koşul: eğer(Yük > 30; doğruysa; değilse)' },
  { text: 'yukarıyuvarla(; 10)', caret: 14, title: 'Belirli bir kata yukarı: yukarıyuvarla(Tutar; 10)' },
  { text: 'yuvarla(; 2)', caret: 8, title: 'Yuvarlama: yuvarla(sayı; basamak)' },
  { text: 'karekök()', caret: 8, title: 'Karekök' },
  { text: 'küpkök()', caret: 7, title: 'Küpkök' },
  { text: 'kök(; )', caret: 4, title: "n'inci kök: kök(sayı; n)" },
  { text: 'ln()', caret: 3, title: 'Doğal logaritma' },
  { text: '^', caret: 1, title: 'Üs: Yük^3' },
];

function Problem({ children }: { children?: ReactNode }) {
  return children ? (
    <p role="alert" className="mt-1 text-xs font-medium text-red-700 dark:text-red-300">
      ⚠️ {children}
    </p>
  ) : null;
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40" aria-label={label} title={label} onClick={onClick}>
      ✕
    </button>
  );
}

/** Strateji düzenleyicisi: sabitler, sorulacak girdiler, adımlar ve yazdıkça yenilenen deneme. */
export function StrategyEditor({ strategy, canWrite, onClose }: { strategy?: PriceStrategy; canWrite: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const rootRef = useRef<HTMLDivElement>(null);
  useLeaveGuard(rootRef);
  const [d, setD] = useState<StrategyDraft>(() => (strategy ? strategyToDraft(strategy) : emptyStrategy()));
  const [samples, setSamples] = useState<StrategyValues>({});
  const formulaRefs = useRef(new Map<number, HTMLTextAreaElement>());
  const [lastStep, setLastStep] = useState<number | null>(null);
  const { data: vocabulary } = useQuery({ queryKey: ['price-strategies', 'vocabulary'], queryFn: fetchStrategyVocabulary, staleTime: 300_000 });

  const definition = useMemo(() => draftToDefinition(d), [d]);
  const tried = useDebounced(useMemo(() => ({ definition, samples }), [definition, samples]), 350);
  const { data: test, error: testError } = useQuery({
    queryKey: ['price-strategies', 'test', tried],
    queryFn: () => testPriceStrategy(tried.definition, tried.samples),
    placeholderData: keepPreviousData,
    gcTime: 0,
    retry: false,
  });
  const problems: StrategyProblem[] = test && !test.valid ? test.problems : [];
  const problemOf = (where: StrategyProblem['where'], row: number) => problems.find((p) => p.where === where && p.index !== null && (where === 'constant' ? constantRow(d, p.index) : p.index) === row)?.message;
  const outcome = test?.valid ? test.outcome : null;

  const save = useMutation({
    mutationFn: () => savePriceStrategy(draftToBody(d), strategy),
    onSuccess: (s) => {
      void qc.invalidateQueries({ queryKey: ['price-strategies'] });
      toast.success('Strateji kaydedildi', `${s.name} · ${s.code}`);
      onClose();
    },
    onError: (e) => toast.error('Kaydedilmedi', apiErrorMessage(e)),
  });

  const row = <K extends 'constants' | 'inputs' | 'steps'>(k: K, i: number, p: Partial<StrategyDraft[K][number]>) => setD((x) => ({ ...x, [k]: x[k].map((r, n) => (n === i ? { ...r, ...p } : r)) }));
  const drop = (k: 'constants' | 'inputs' | 'steps', i: number) => setD((x) => ({ ...x, [k]: (x[k] as unknown[]).filter((_, n) => n !== i) }));

  const insert = (piece: string, caretIn = piece.length) => {
    const target = d.steps.find((s) => s.id === lastStep) ?? d.steps[d.steps.length - 1];
    if (!target) return;
    const el = formulaRefs.current.get(target.id);
    const r = insertAt(target.formula, piece, el && lastStep === target.id ? el.selectionStart : target.formula.length);
    row('steps', d.steps.indexOf(target), { formula: r.text });
    const caret = r.caret - piece.length + caretIn;
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(caret, caret);
    });
  };
  const lastIndex = Math.max(0, d.steps.findIndex((s) => s.id === lastStep));
  const chips: { title: string; names: { name: string; title: string }[] }[] = [
    { title: 'Sistemden', names: (vocabulary?.system ?? []).map((s) => ({ name: s.name, title: `${s.label}${s.unit ? ` (${s.unit})` : ''}` })) },
    { title: 'Sabitler', names: d.constants.filter((c) => c.name.trim()).map((c) => ({ name: c.name.trim(), title: `${c.value} ${c.unit}` })) },
    { title: 'Sorulanlar', names: d.inputs.filter((c) => c.name.trim()).map((c) => ({ name: c.name.trim(), title: 'Teklif hazırlanırken sorulur' })) },
    { title: 'Önceki adımlar', names: d.steps.slice(0, lastIndex).filter((c) => c.name.trim()).map((c) => ({ name: c.name.trim(), title: c.formula })) },
  ];
  const nameMissing = d.name.trim().length < 2;
  const blocked = nameMissing ? 'Stratejiye bir ad verin.' : problems.length ? 'Kırmızı uyarıları düzeltin; hatalı formül kaydedilmez.' : null;

  return (
    <div ref={rootRef} className="space-y-3">
      <fieldset disabled={!canWrite} className="min-w-0 space-y-3">
        <section className="card grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_12rem]">
          <label className="block">
            <span className="label">Strateji adı</span>
            <input className="input" maxLength={120} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder="Örn. Lazer kesim fiyatı" />
          </label>
          <label className="block">
            <span className="label">Müşteri geçmişi (son kaç gün)</span>
            <NumberInput className="input" inputMode="numeric" min={1} max={3650} step={1} value={d.days} onChange={(e) => setD({ ...d, days: e.target.value })} />
          </label>
          <label className="block sm:col-span-2">
            <span className="label">Açıklama (isteğe bağlı)</span>
            <textarea className="input" rows={2} maxLength={1000} value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} />
          </label>
          <div className="sm:col-span-2">{problems.filter((p) => p.where === 'definition').map((p, i) => <Problem key={i}>{p.message}</Problem>)}</div>
        </section>

        <section className="card space-y-2" aria-label="Sabitler">
          <h2 className="text-sm font-semibold">Sabitler</h2>
          <p className="text-xs text-slate-500">Saat ücreti, açılış ücreti, katsayılar… Formülde adıyla geçer; buradan değiştirince formüle dokunmanız gerekmez.</p>
          {d.constants.map((c, i) => (
            <div key={c.id}>
              <div className="flex items-start gap-2">
                <div className="grid min-w-0 flex-1 grid-cols-2 gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_6rem_minmax(0,2fr)]">
                  <input className="input" maxLength={40} placeholder="Ad (ör. Saat ücreti)" aria-label={`${i + 1}. sabitin adı`} value={c.name} onChange={(e) => row('constants', i, { name: e.target.value })} />
                  <NumberInput className="input" inputMode="decimal" placeholder="Değer" aria-label={`${i + 1}. sabitin değeri`} value={c.value} onChange={(e) => row('constants', i, { value: e.target.value })} />
                  <input className="input" maxLength={20} placeholder="Birim" aria-label={`${i + 1}. sabitin birimi`} value={c.unit} onChange={(e) => row('constants', i, { unit: e.target.value })} />
                  <input className="input" maxLength={200} placeholder="Not" aria-label={`${i + 1}. sabitin notu`} value={c.note} onChange={(e) => row('constants', i, { note: e.target.value })} />
                </div>
                <RemoveButton label={`${i + 1}. sabiti sil`} onClick={() => drop('constants', i)} />
              </div>
              <Problem>{problemOf('constant', i)}</Problem>
            </div>
          ))}
          <button type="button" className="btn-secondary btn-sm" onClick={() => setD({ ...d, constants: [...d.constants, newConstant()] })}>
            + Sabit ekle
          </button>
        </section>

        <section className="card space-y-2" aria-label="Sorulacak girdiler">
          <h2 className="text-sm font-semibold">Teklifte sorulacak girdiler</h2>
          <p className="text-xs text-slate-500">
            Sistemin bilmediği, o işe özel bilgiler (ör. zorluk, acil mi). m², adet, kesim metresi, makine süresi, müşterinin iş sayısı ve cirosu zaten sistemden gelir; bulunamayanı teklif sırasında elle yazarsınız.
          </p>
          {d.inputs.map((c, i) => (
            <div key={c.id} className="rounded-lg border border-slate-200 p-2 dark:border-slate-700">
              <div className="flex items-start gap-2">
                <div className="grid min-w-0 flex-1 grid-cols-2 gap-2 sm:grid-cols-4">
                  <label className="col-span-2 block">
                    <span className="label">Ad</span>
                    <input className="input" maxLength={40} aria-label={`${i + 1}. girdinin adı`} value={c.name} onChange={(e) => row('inputs', i, { name: e.target.value })} />
                  </label>
                  <label className="block">
                    <span className="label">Tür</span>
                    <select className="input" value={c.type} onChange={(e) => row('inputs', i, { type: e.target.value as ManualInputType, default: '' })}>
                      <option value="number">Sayı</option>
                      <option value="select">Seçenek listesi</option>
                      <option value="bool">Evet / Hayır</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="label">Birim</span>
                    <input className="input" maxLength={20} value={c.unit} onChange={(e) => row('inputs', i, { unit: e.target.value })} />
                  </label>
                  {c.type === 'select' && (
                    <label className="col-span-2 block">
                      <span className="label">Seçenekler (her satıra bir tane)</span>
                      <textarea className="input" rows={3} value={c.options} onChange={(e) => row('inputs', i, { options: e.target.value })} />
                      <span className="mt-0.5 block text-[11px] text-slate-500">Formülde: eğer({c.name.trim() || 'Ad'} = "{optionList(c.options)[0] ?? 'seçenek'}"; 1,2; 1)</span>
                    </label>
                  )}
                  <label className="block">
                    <span className="label">Varsayılan</span>
                    {c.type === 'number' ? (
                      <NumberInput className="input" inputMode="decimal" value={c.default} onChange={(e) => row('inputs', i, { default: e.target.value })} />
                    ) : (
                      <select className="input" value={c.default} onChange={(e) => row('inputs', i, { default: e.target.value })}>
                        <option value="">Yok</option>
                        {c.type === 'bool' ? (
                          <>
                            <option value="1">Evet</option>
                            <option value="0">Hayır</option>
                          </>
                        ) : (
                          optionList(c.options).map((o) => <option key={o}>{o}</option>)
                        )}
                      </select>
                    )}
                  </label>
                  <label className="flex items-center gap-2 self-end pb-2 text-sm">
                    <input type="checkbox" className="h-5 w-5" checked={c.required} onChange={(e) => row('inputs', i, { required: e.target.checked })} />
                    Zorunlu
                  </label>
                </div>
                <RemoveButton label={`${i + 1}. girdiyi sil`} onClick={() => drop('inputs', i)} />
              </div>
              <Problem>{problemOf('input', i)}</Problem>
            </div>
          ))}
          <button type="button" className="btn-secondary btn-sm" onClick={() => setD({ ...d, inputs: [...d.inputs, newInput()] })}>
            + Girdi ekle
          </button>
        </section>

        <section className="card space-y-2" aria-label="Adımlar">
          <h2 className="text-sm font-semibold">Hesap adımları</h2>
          <p className="text-xs text-slate-500">Yukarıdan aşağı hesaplanır; bir adım öncekileri adıyla kullanır. Son adım kalemin toplam fiyatını (TL) verir. Ondalık virgülle, işlev içindeki ayırıcı noktalı virgülle yazılır.</p>
          {d.steps.map((s, i) => (
            <div key={s.id} className={`rounded-lg border p-2 ${i === d.steps.length - 1 ? 'border-blue-300 dark:border-blue-800' : 'border-slate-200 dark:border-slate-700'}`}>
              <div className="flex items-start gap-2">
                <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-[11rem_minmax(0,1fr)]">
                  <input className="input" maxLength={40} placeholder={`${i + 1}. adımın adı`} aria-label={`${i + 1}. adımın adı`} value={s.name} onChange={(e) => row('steps', i, { name: e.target.value })} />
                  <textarea
                    ref={(el) => {
                      if (el) formulaRefs.current.set(s.id, el);
                      else formulaRefs.current.delete(s.id);
                    }}
                    className="input font-mono text-sm"
                    rows={Math.min(4, 1 + Math.floor(s.formula.length / 60))}
                    maxLength={500}
                    spellCheck={false}
                    placeholder="Örn. Açılış + Saat ücreti / 60 * dakika"
                    aria-label={`${i + 1}. adımın formülü`}
                    value={s.formula}
                    onFocus={() => setLastStep(s.id)}
                    onChange={(e) => row('steps', i, { formula: e.target.value })}
                  />
                </div>
                <div className="flex shrink-0">
                  <button type="button" className="h-9 w-7 disabled:opacity-30" disabled={i === 0} aria-label={`${i + 1}. adımı yukarı taşı`} onClick={() => setD({ ...d, steps: moveRow(d.steps, i, -1) })}>
                    ↑
                  </button>
                  <button type="button" className="h-9 w-7 disabled:opacity-30" disabled={i === d.steps.length - 1} aria-label={`${i + 1}. adımı aşağı taşı`} onClick={() => setD({ ...d, steps: moveRow(d.steps, i, 1) })}>
                    ↓
                  </button>
                  <RemoveButton label={`${i + 1}. adımı sil`} onClick={() => drop('steps', i)} />
                </div>
              </div>
              <p className="mt-1 text-right text-xs text-slate-500">
                {i === d.steps.length - 1 && <span className="mr-2 font-medium text-blue-700 dark:text-blue-300">fiyat</span>}
                {outcome?.steps[i] && (
                  <>
                    = <b className="text-slate-800 dark:text-slate-100">{formatNumber(outcome.steps[i].value, 4)}</b>
                  </>
                )}
              </p>
              <Problem>{problemOf('step', i) ?? (outcome && !outcome.ok && outcome.failedStep === i ? outcome.message : undefined)}</Problem>
            </div>
          ))}
          <button type="button" className="btn-secondary btn-sm" onClick={() => setD({ ...d, steps: [...d.steps, newStep()] })}>
            + Adım ekle
          </button>
          {canWrite && (
            <div className="space-y-1.5 rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60">
              <p className="text-xs text-slate-500">Dokununca imlecin olduğu formüle eklenir:</p>
              {chips.map((g) =>
                g.names.length ? (
                  <div key={g.title} className="flex flex-wrap items-center gap-1">
                    <span className="w-24 shrink-0 text-[11px] text-slate-500">{g.title}</span>
                    {g.names.map((n, i) => (
                      <button key={i} type="button" className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-600 dark:bg-slate-800" title={n.title} onClick={() => insert(n.name)}>
                        {n.name}
                      </button>
                    ))}
                  </div>
                ) : null,
              )}
              <div className="flex flex-wrap items-center gap-1">
                <span className="w-24 shrink-0 text-[11px] text-slate-500">İşlevler</span>
                {FUNCTIONS.map((f) => (
                  <button key={f.text} type="button" className="rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-600 dark:bg-slate-800" title={f.title} onClick={() => insert(f.text, f.caret)}>
                    {f.text}
                  </button>
                ))}
              </div>
              {!!vocabulary?.materials.length && <p className="text-[11px] text-slate-500">Malzeme türü tırnakla karşılaştırılır, ör. malzeme = "{vocabulary.materials[0]}"</p>}
            </div>
          )}
        </section>
      </fieldset>

      <section className="card space-y-2" aria-label="Deneme">
        <h2 className="text-sm font-semibold">Örnek değerlerle dene</h2>
        <p className="text-xs text-slate-500">Yalnız deneme içindir, kaydedilmez. Her adımın sonucu yukarıda, adımın altında görünür.</p>
        {testError ? (
          <Problem>{apiErrorMessage(testError, 'Deneme yapılamadı.')}</Problem>
        ) : test?.valid ? (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {test.asks.map((a) => (
                <AskField key={a.key} ask={a} value={samples[a.key]} onChange={(v) => setSamples((x) => ({ ...x, [a.key]: v }))} />
              ))}
            </div>
            {outcome?.ok ? (
              <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200" aria-live="polite">
                Fiyat: <b className="text-lg">{formatMoney(outcome.price)}</b>
              </p>
            ) : (
              <p className="text-xs text-slate-600 dark:text-slate-300" aria-live="polite">
                {outcome?.message}
              </p>
            )}
          </>
        ) : (
          <p className="text-xs text-slate-500">{problems.length ? 'Önce yukarıdaki uyarıları düzeltin.' : 'Hazırlanıyor…'}</p>
        )}
      </section>

      <div className="flex flex-wrap items-center justify-end gap-2">
        {canWrite && blocked && <span className="text-xs text-slate-500">{blocked}</span>}
        <button type="button" className="btn-secondary" onClick={onClose}>
          {canWrite ? 'Vazgeç' : 'Kapat'}
        </button>
        {canWrite && (
          <button type="button" className="btn-primary" disabled={!!blocked || save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? 'Kaydediliyor…' : 'Kaydet'}
          </button>
        )}
      </div>
    </div>
  );
}
