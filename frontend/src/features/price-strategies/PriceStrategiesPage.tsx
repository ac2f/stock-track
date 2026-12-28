import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { copySharedStrategy, deletePriceStrategy, fetchPriceStrategies, previewSharedStrategy, setStrategyShared, type PriceStrategy } from '../../api/priceStrategies.api';
import { confirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingBlock } from '../../components/ui/Loading';
import { PageHeader } from '../../components/ui/PageHeader';
import { useAuth } from '../../context/AuthContext';
import { useUrlParam } from '../../hooks/useUrlParam';
import { formatDateTime } from '../../lib/format';
import { apiErrorMessage, toast } from '../../lib/toast';
import { StrategyEditor } from './StrategyEditor';

const copyText = (text: string, done: string) => void navigator.clipboard?.writeText(text).then(() => toast.success(done), () => toast.error('Kopyalanamadı', text));

/** Fiyat Stratejileri: işletmenin kendi fiyat hesaplama algoritmaları; oluşturma, deneme, paylaşma ve kopya alma. */
export function PriceStrategiesPage() {
  const { can } = useAuth();
  const canWrite = can('strategies', 'write');
  const qc = useQueryClient();
  const refresh = () => void qc.invalidateQueries({ queryKey: ['price-strategies'] });
  const { data } = useQuery({ queryKey: ['price-strategies', 'list'], queryFn: fetchPriceStrategies });
  const [editing, setEditing] = useState<PriceStrategy | 'new' | null>(null);
  const [importCode, setImportCode] = useState<string | null>(null);
  useUrlParam('al', (code) => setImportCode(code));

  const remove = useMutation({ mutationFn: deletePriceStrategy, onSuccess: () => { refresh(); toast.success('Strateji silindi'); }, onError: (e) => toast.error('Silinemedi', apiErrorMessage(e)) });
  const share = useMutation({ mutationFn: (v: { id: string; on: boolean }) => setStrategyShared(v.id, v.on), onSuccess: refresh, onError: (e) => toast.error('Paylaşım değişmedi', apiErrorMessage(e)) });

  if (editing)
    return (
      <div>
        <PageHeader icon="🧮" title={editing === 'new' ? 'Yeni fiyat stratejisi' : editing.name} help="fiyat-stratejileri" />
        <StrategyEditor strategy={editing === 'new' ? undefined : editing} canWrite={canWrite} onClose={() => setEditing(null)} />
      </div>
    );

  const slots = data?.slots;
  const full = !!slots && slots.limit !== null && slots.used >= slots.limit;
  const link = (code: string) => `${window.location.origin}/price-strategies?al=${code}`;

  return (
    <div className="space-y-3">
      <PageHeader
        icon="🧮"
        title="Fiyat Stratejileri"
        help="fiyat-stratejileri"
        subtitle="Kendi fiyat hesaplama kuralınızı kurun, deneyin ve teklifte işleme kaleminde uygulayın. Başka işletmeler, siz paylaşmadıkça göremez."
        actions={
          canWrite && (
            <>
              <button className="btn-secondary btn-sm" onClick={() => setImportCode('')}>
                Paylaşılanı al
              </button>
              <button className="btn-primary btn-sm" disabled={full} onClick={() => setEditing('new')}>
                + Yeni strateji
              </button>
            </>
          )
        }
      />
      {slots && (
        <p className="text-xs text-slate-500">
          Strateji hakkı: <b>{slots.used}</b> / {slots.limit === null ? 'sınırsız' : slots.limit}
          {full && canWrite && ' · Sınırınız dolu: yeni strateji oluşturamaz ve kopya alamazsınız, var olanlar çalışmaya devam eder. Sınırı sistem yöneticisi artırabilir.'}
        </p>
      )}
      {importCode !== null && canWrite && <ImportPanel key={importCode} initial={importCode} onDone={() => { setImportCode(null); refresh(); }} onClose={() => setImportCode(null)} />}
      {!data ? (
        <LoadingBlock />
      ) : !data.items.length ? (
        <EmptyState icon="🧮" title="Henüz fiyat stratejisi yok" hint="Saat ücretiniz, açılış ücretiniz ve katsayılarınızla kendi hesabınızı kurun; teklif hazırlayan herkes tek dokunuşla uygulasın." />
      ) : (
        <ul className="space-y-2">
          {data.items.map((s) => (
            <li key={s.id} className="card space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="break-words text-sm font-semibold">{s.name}</h2>
                  <p className="text-xs text-slate-500">
                    Kimlik no: <b className="select-all text-slate-700 dark:text-slate-200">{s.code}</b> · {s.definition.steps.length} adım · {formatDateTime(s.updatedAt)}
                    {s.copiedFromCode && ` · ${s.copiedFromCode} numaralının kopyası`}
                  </p>
                  {s.description && <p className="mt-1 whitespace-pre-line break-words text-xs">{s.description}</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button className="btn-secondary btn-sm" onClick={() => setEditing(s)}>
                    {canWrite ? 'Düzenle ve dene' : 'Aç'}
                  </button>
                  {canWrite && (
                    <button
                      className="btn-danger-soft btn-sm"
                      disabled={remove.isPending}
                      onClick={async () => {
                        if (await confirmDialog({ title: 'Strateji silinsin mi?', message: `“${s.name}” silinecek. Bu stratejiyle hazırlanmış teklifler ve fiyatları değişmez.`, confirmText: 'Sil', danger: true })) remove.mutate(s.id);
                      }}
                    >
                      Sil
                    </button>
                  )}
                </div>
              </div>
              {canWrite && (
                <div className="rounded-lg bg-slate-50 p-2 text-xs dark:bg-slate-800/60">
                  <label className="flex items-center gap-2 font-medium">
                    <input type="checkbox" className="h-5 w-5" checked={s.shared} disabled={share.isPending} onChange={(e) => share.mutate({ id: s.id, on: e.target.checked })} />
                    Başka işletmelerle paylaş
                  </label>
                  {s.shared ? (
                    <div className="mt-1.5 space-y-1.5">
                      <p>
                        Bu numarayı ya da bağlantıyı bilen her işletme formülleri ve sabitleri görüp kendi kopyasını oluşturabilir. Numara tekliflerinizde de yazdığından işiniz bitince paylaşımı kapatın. Müşteri, ciro ve teklif bilgileri aktarılmaz; alınmış kopyalar sizde kalan stratejiyi etkilemez.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button className="btn-secondary btn-sm" onClick={() => copyText(s.code, 'Numara kopyalandı')}>
                          Numarayı kopyala
                        </button>
                        <button className="btn-secondary btn-sm" onClick={() => copyText(link(s.code), 'Bağlantı kopyalandı')}>
                          Bağlantıyı kopyala
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-1 text-slate-500">Kapalı: yalnız sizin işletmeniz görür.</p>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ImportPanel({ initial, onDone, onClose }: { initial: string; onDone: () => void; onClose: () => void }) {
  const [code, setCode] = useState(initial);
  const preview = useMutation({ mutationFn: previewSharedStrategy });
  const copy = useMutation({
    mutationFn: copySharedStrategy,
    onSuccess: (s) => {
      toast.success('Kopya oluşturuldu', `${s.name} · yeni kimlik no ${s.code}`);
      onDone();
    },
  });
  const p = preview.data;
  const error = copy.error ?? preview.error;
  return (
    <form
      className="card space-y-2"
      aria-label="Paylaşılan stratejiyi al"
      onSubmit={(e) => {
        e.preventDefault();
        copy.reset();
        preview.mutate(code.trim());
      }}
    >
      <h2 className="text-sm font-semibold">Paylaşılan stratejiyi al</h2>
      <p className="text-xs text-slate-500">Size verilen kimlik numarasını yazın. Kendi kopyanız oluşur ve strateji hakkınızdan bir yer kullanır; değiştirmeniz karşı tarafı etkilemez.</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="block min-w-0 flex-1 basis-48">
          <span className="label">Kimlik numarası</span>
          <input className="input" autoFocus placeholder="FS-XXXXXXXX" maxLength={16} value={code} onChange={(e) => { setCode(e.target.value); preview.reset(); }} />
        </label>
        <button className="btn-secondary" disabled={!code.trim() || preview.isPending}>
          {preview.isPending ? 'Aranıyor…' : 'Göster'}
        </button>
        <button type="button" className="btn-ghost" onClick={onClose}>
          Vazgeç
        </button>
      </div>
      {error && <p role="alert" className="text-xs text-red-700 dark:text-red-300">{apiErrorMessage(error, 'Bulunamadı.')}</p>}
      {p && (
        <div className="space-y-2 rounded-lg border border-slate-200 p-2 text-xs dark:border-slate-700">
          <p className="text-sm font-semibold">
            {p.name} <span className="font-normal text-slate-500">· {p.code}</span>
          </p>
          {p.description && <p className="whitespace-pre-line break-words">{p.description}</p>}
          <p className="text-slate-500">
            {p.constants} sabit · sorulanlar: {p.inputs.join(', ') || 'yok'} · adımlar: {p.steps.join(' → ')}
          </p>
          {p.own ? (
            <p>Bu strateji zaten sizin işletmenizde.</p>
          ) : (
            <button type="button" className="btn-primary btn-sm" disabled={copy.isPending} onClick={() => copy.mutate(p.code)}>
              {copy.isPending ? 'Kopyalanıyor…' : 'Kopyamı oluştur'}
            </button>
          )}
        </div>
      )}
    </form>
  );
}
