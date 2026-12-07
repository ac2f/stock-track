import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import {
  applyImport,
  downloadImportTemplate,
  previewImport,
  type ImportKind,
  type ImportMode,
  type ImportPreview,
  type ImportRowStatus,
} from '../../api/stock.api';
import { useAuth } from '../../context/AuthContext';
import { checkImportFile } from '../../lib/stockCount';
import { apiErrorMessage, toast } from '../../lib/toast';
import type { ShopModule } from '../../types';

const KINDS: { kind: ImportKind; label: string; module: ShopModule; hint: string }[] = [
  { kind: 'materials', label: 'Malzeme / stok', module: 'stock', hint: 'Tür, ebat, miktar, fiyat. Stok kodu doluysa yinelenen kontrolü o kodla yapılır.' },
  { kind: 'customers', label: 'Müşteriler (cari)', module: 'customers', hint: 'Yinelenen: vergi no, telefon; ikisi de yoksa ad.' },
  { kind: 'suppliers', label: 'Tedarikçiler', module: 'purchases', hint: 'Yinelenen: vergi no, telefon; ikisi de yoksa ad.' },
];

const STATUS: Record<ImportRowStatus, { label: string; cls: string }> = {
  new: { label: 'Yeni', cls: 'bg-emerald-50 text-emerald-700' },
  update: { label: 'Güncellenecek', cls: 'bg-blue-50 text-blue-700' },
  skip: { label: 'Atlanacak', cls: 'bg-slate-100 text-slate-600' },
  error: { label: 'Hata', cls: 'bg-red-50 text-red-700' },
};

/** Excel/CSV'den toplu içe aktarma: şablon → önizleme (satır satır) → onayla. Hata varsa hiçbir şey yazılmaz. */
export function ImportPanel({ initialKind }: { initialKind?: ImportKind }) {
  const qc = useQueryClient();
  const { can } = useAuth();
  const allowed = KINDS.filter((k) => can(k.module, 'write'));
  const [kind, setKind] = useState<ImportKind>(initialKind ?? allowed[0]?.kind ?? 'materials');
  const [mode, setMode] = useState<ImportMode>('skip');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const reset = () => {
    setFile(null);
    setPreview(null);
    if (input.current) input.current.value = '';
  };
  const run = useMutation({
    mutationFn: (f: File) => previewImport(kind, f, mode),
    onSuccess: setPreview,
    onError: (e) => toast.error('Dosya okunamadı', apiErrorMessage(e)),
  });
  const apply = useMutation({
    mutationFn: () => applyImport(kind, file!, mode),
    onSuccess: (r) => {
      void qc.invalidateQueries();
      toast.success('İçe aktarıldı', `${r.created} yeni, ${r.updated} güncellendi, ${r.skipped} atlandı.`);
      reset();
    },
    onError: (e) => toast.error('İçe aktarılamadı', apiErrorMessage(e)),
  });

  if (!allowed.length) return <p className="text-sm text-slate-500">İçe aktarma için stok, müşteri ya da satın alma yazma izni gerekir.</p>;
  const meta = KINDS.find((k) => k.kind === kind)!;

  const pick = (f: File | undefined) => {
    setPreview(null);
    if (!f) return setFile(null);
    const err = checkImportFile(f);
    if (err) {
      toast.error('Dosya kabul edilmedi', err);
      reset();
      return;
    }
    setFile(f);
    run.mutate(f);
  };

  return (
    <div className="space-y-3">
      <section className="card space-y-2 !p-3">
        <div className="grid gap-2 sm:grid-cols-3">
          <label className="text-xs">
            <span className="label">Ne aktarılacak?</span>
            <select className="input" value={kind} onChange={(e) => { setKind(e.target.value as ImportKind); reset(); }}>
              {allowed.map((k) => <option key={k.kind} value={k.kind}>{k.label}</option>)}
            </select>
          </label>
          <label className="text-xs">
            <span className="label">Kayıt zaten varsa</span>
            <select className="input" value={mode} onChange={(e) => { setMode(e.target.value as ImportMode); setPreview(null); if (file) run.mutate(file); }}>
              <option value="skip">Atla</option>
              <option value="update">Güncelle (dolu alanlarla)</option>
            </select>
          </label>
          <div className="flex items-end gap-2">
            <button className="btn-secondary btn-sm" onClick={() => void downloadImportTemplate(kind, 'xlsx')}>Excel şablonu</button>
            <button className="btn-secondary btn-sm" onClick={() => void downloadImportTemplate(kind, 'csv')}>CSV şablonu</button>
          </div>
        </div>
        <p className="text-xs text-slate-500">
          {meta.hint} En çok 2000 satır ve 5 MB; .xlsx ya da .csv. Formüller ve makrolar yok sayılır. Hatalı satır varsa hiçbir kayıt yazılmaz.
        </p>
        <input ref={input} type="file" accept=".xlsx,.csv" className="input" onChange={(e) => pick(e.target.files?.[0])} aria-label="İçe aktarılacak dosya" />
      </section>

      {run.isPending && <p className="text-sm text-slate-500">Dosya inceleniyor…</p>}
      {preview && (
        <section className="card space-y-2 !p-3">
          <div className="flex flex-wrap gap-2 text-xs">
            {(Object.keys(STATUS) as ImportRowStatus[]).map((s) => (
              <span key={s} className={`rounded-full px-2 py-0.5 ${STATUS[s].cls}`}>{STATUS[s].label}: {preview.counts[s]}</span>
            ))}
          </div>
          {preview.warnings.map((w) => <p key={w} className="text-xs text-amber-700">⚠ {w}</p>)}
          {preview.unknownColumns.length > 0 && (
            <p className="text-xs text-amber-700">Tanınmayan sütunlar yok sayıldı: {preview.unknownColumns.join(', ')}</p>
          )}
          <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto text-sm">
            {preview.rows.map((r) => (
              <li key={r.row} className="flex items-start gap-2 py-1.5">
                <span className="w-10 shrink-0 text-xs text-slate-400">#{r.row}</span>
                <span className={`shrink-0 rounded px-1.5 text-xs ${STATUS[r.status].cls}`}>{STATUS[r.status].label}</span>
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{r.label}</span>
                  {r.messages.map((m) => <span key={m} className="block text-xs text-slate-500">{m}</span>)}
                </span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <button
              className="btn-primary"
              disabled={apply.isPending || preview.counts.error > 0 || preview.counts.new + preview.counts.update === 0}
              onClick={() => apply.mutate()}
            >
              Onayla ve aktar ({preview.counts.new} yeni{preview.counts.update ? `, ${preview.counts.update} güncelleme` : ''})
            </button>
            <button className="btn-ghost" onClick={reset}>Vazgeç</button>
            {preview.counts.error > 0 && <span className="self-center text-xs text-red-600">Hatalı satırları düzeltip dosyayı yeniden seçin.</span>}
          </div>
        </section>
      )}
    </div>
  );
}
