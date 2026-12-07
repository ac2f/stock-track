import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { field, openFieldFile, PROOF_STATUS_LABEL, type ParentKind } from '../../api/field.api';
import { confirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingBlock, Spinner } from '../../components/ui/Loading';
import { formatDateTime } from '../../lib/format';
import { apiErrorMessage, toast } from '../../lib/toast';
import { ACCEPT, checkUpload, formatSize, PROOF_TONE } from './fieldHelpers';

/** Teklif/işe ek dosyalar (tasarım görseli, ölçü fotoğrafı, PDF). İşin eki müşteriye açılabilir (varsayılan gizli). */
export function AttachmentsSection({ kind, id, canWrite }: { kind: ParentKind; id: string; canWrite: boolean }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [visible, setVisible] = useState(false);
  const key = ['field', 'attachments', kind, id];
  const { data, isLoading } = useQuery({ queryKey: key, queryFn: () => field.attachments(kind, id) });
  const refresh = () => void qc.invalidateQueries({ queryKey: key });
  const upload = useMutation({
    mutationFn: (f: File) => field.addAttachment(kind, id, f, visible && kind === 'jobs'),
    onSuccess: () => {
      refresh();
      toast.success('Dosya eklendi');
    },
    onError: (e) => toast.error('Dosya eklenemedi', apiErrorMessage(e)),
  });
  const toggle = useMutation({
    mutationFn: (v: { id: string; on: boolean }) => field.setVisible(v.id, v.on),
    onSuccess: refresh,
    onError: (e) => toast.error('Değiştirilemedi', apiErrorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: (attId: string) => field.removeAttachment(attId),
    onSuccess: refresh,
    onError: (e) => toast.error('Silinemedi', apiErrorMessage(e)),
  });
  const pick = (f?: File) => {
    if (!f) return;
    const err = checkUpload(f);
    if (err) return void toast.error('Dosya eklenemedi', err);
    upload.mutate(f);
  };
  return (
    <section className="space-y-2" aria-label="Ek dosyalar">
      {canWrite && (
        <div className="flex flex-wrap items-center gap-2">
          <input ref={input} type="file" accept={ACCEPT} className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
          <button className="btn btn-primary btn-sm" disabled={upload.isPending} onClick={() => input.current?.click()}>
            {upload.isPending ? <Spinner /> : '＋ Dosya ekle'}
          </button>
          {kind === 'jobs' && (
            <label className="flex items-center gap-1.5 text-xs text-slate-600">
              <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} /> Müşteri de görsün
            </label>
          )}
          <span className="text-xs text-slate-500">JPG, PNG, WebP veya PDF · en çok 5 MB</span>
        </div>
      )}
      {isLoading && <LoadingBlock rows={2} />}
      {data?.length === 0 && <EmptyState compact icon="📎" title="Ek yok" hint="Tasarım görseli, ölçü fotoğrafı ya da PDF ekleyin." />}
      <ul className="space-y-1.5">
        {data?.map((a) => (
          <li key={a.id} className="card flex flex-wrap items-center justify-between gap-2 !p-2.5">
            <button className="min-w-0 flex-1 truncate text-left text-sm font-medium text-blue-700 dark:text-blue-300 hover:underline" onClick={() => void openFieldFile('attachments', a.id).catch((e) => toast.error('Açılamadı', apiErrorMessage(e)))}>
              {a.mimeType === 'application/pdf' ? '📄' : '🖼️'} {a.fileName}
            </button>
            <span className="text-xs text-slate-500">{formatSize(a.size)} · {formatDateTime(a.createdAt)}</span>
            {kind === 'jobs' && (
              <label className="flex items-center gap-1 text-xs">
                <input type="checkbox" checked={a.customerVisible} disabled={!canWrite || toggle.isPending} onChange={(e) => toggle.mutate({ id: a.id, on: e.target.checked })} />
                Müşteriye açık
              </label>
            )}
            {canWrite && (
              <button className="btn btn-danger-soft btn-sm" onClick={async () => { if (await confirmDialog({ message: `"${a.fileName}" silinsin mi?`, danger: true, confirmText: 'Sil' })) remove.mutate(a.id); }}>
                Sil
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Onaya sunulan tasarım/prova: yeni sürüm (Prova 1, 2 …) yükle, durumunu ve müşteri yanıtını gör. */
export function ProofsSection({ kind, id, canWrite }: { kind: ParentKind; id: string; canWrite: boolean }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const key = ['field', 'proofs', kind, id];
  const { data, isLoading } = useQuery({ queryKey: key, queryFn: () => field.proofs(kind, id), refetchInterval: 30_000 });
  const refresh = () => void qc.invalidateQueries({ queryKey: key });
  const add = useMutation({
    mutationFn: (f: File) => field.addProof(kind, id, f, { title: title.trim() || undefined, note: note.trim() || undefined }),
    onSuccess: (p) => {
      refresh();
      setTitle('');
      setNote('');
      toast.success(`${p.label} onaya sunuldu`, 'Müşteri panelinde ve portal bağlantısında görünür.');
    },
    onError: (e) => toast.error('Prova eklenemedi', apiErrorMessage(e)),
  });
  const withdraw = useMutation({
    mutationFn: (pid: string) => field.withdrawProof(pid),
    onSuccess: refresh,
    onError: (e) => toast.error('Geri çekilemedi', apiErrorMessage(e)),
  });
  return (
    <section className="space-y-2" aria-label="Prova onayı">
      <p className="text-xs text-slate-500">
        Müşteriye onaya sunulan tasarım. Yeni sürüm yüklenince önceki bekleyen sürüm geri çekilir; müşteri yalnız güncel olanı onaylar ya da düzeltme notu yazar.
      </p>
      {canWrite && (
        <div className="card space-y-2 !p-2.5">
          <div className="grid gap-2 sm:grid-cols-2">
            <input className="input" placeholder="Başlık (isteğe bağlı)" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
            <input className="input" placeholder="Müşteriye not (isteğe bağlı)" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <input ref={input} type="file" accept={ACCEPT} className="hidden" onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            const err = checkUpload(f);
            if (err) return void toast.error('Dosya eklenemedi', err);
            add.mutate(f);
          }} />
          <button className="btn btn-primary btn-sm" disabled={add.isPending} onClick={() => input.current?.click()}>
            {add.isPending ? <Spinner /> : `＋ Yeni prova yükle${data?.length ? ` (Prova ${Math.max(...data.map((p) => p.version)) + 1})` : ''}`}
          </button>
        </div>
      )}
      {isLoading && <LoadingBlock rows={2} />}
      {data?.length === 0 && <EmptyState compact icon="🎨" title="Prova yok" hint="Tasarımı müşteri onayına sunmak için bir görsel ya da PDF yükleyin." />}
      <ul className="space-y-1.5">
        {data?.map((p) => (
          <li key={p.id} className="card space-y-1 !p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button className="text-sm font-semibold text-blue-700 dark:text-blue-300 hover:underline" onClick={() => void openFieldFile('proofs', p.id).catch((e) => toast.error('Açılamadı', apiErrorMessage(e)))}>
                {p.label}{p.title ? ` · ${p.title}` : ''}
              </button>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${PROOF_TONE[p.status]}`}>{PROOF_STATUS_LABEL[p.status]}</span>
            </div>
            <p className="text-xs text-slate-500">
              {p.fileName} · {formatSize(p.size)} · sunuldu {formatDateTime(p.createdAt)}
            </p>
            {p.note && <p className="text-xs">Müşteriye not: {p.note}</p>}
            {p.respondedAt && (
              <p className="text-xs">
                {p.respondedBy ?? 'Müşteri'} {p.status === 'approved' ? 'onayladı' : 'düzeltme istedi'} · {formatDateTime(p.respondedAt)} ({p.respondedVia === 'portal' ? 'portal bağlantısı' : 'müşteri paneli'})
                {p.responseNote ? ` — "${p.responseNote}"` : ''}
              </p>
            )}
            {canWrite && p.status === 'pending' && (
              <button className="btn btn-secondary btn-sm" onClick={() => withdraw.mutate(p.id)} disabled={withdraw.isPending}>Geri çek</button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
