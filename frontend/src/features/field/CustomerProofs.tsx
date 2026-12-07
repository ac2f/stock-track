import { useState } from 'react';
import { PROOF_STATUS_LABEL, type CustomerJobFile, type CustomerProof } from '../../api/field.api';
import { formatDateTime } from '../../lib/format';
import { formatSize, PROOF_TONE } from './fieldHelpers';

/**
 * Müşteri tarafı prova listesi (panel ve portal ortak): dosyayı aç, onayla ya da düzeltme notu yaz.
 * İç not, maliyet, personel bilgisi gelmez; sunucu yalnız müşteriye açık alanları döndürür.
 */
export function CustomerProofList({
  proofs,
  onOpen,
  onRespond,
  busy,
}: {
  proofs: CustomerProof[];
  onOpen: (p: CustomerProof) => void;
  onRespond: (p: CustomerProof, decision: 'approve' | 'revision', note: string) => void;
  busy: boolean;
}) {
  const [revising, setRevising] = useState<string | null>(null);
  const [note, setNote] = useState('');
  return (
    <ul className="space-y-2">
      {proofs.map((p) => (
        <li key={p.id} className="card space-y-1.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <button className="text-left font-semibold text-blue-700 hover:underline dark:text-blue-300" onClick={() => onOpen(p)}>
                {p.label}{p.title ? ` · ${p.title}` : ''}
              </button>
              <p className="text-xs text-slate-500">
                {p.shop.name} · {p.subject.kind === 'quote' ? `Teklif ${p.subject.quoteNo ?? ''}` : (p.subject.jobName ?? 'İş')} · {formatDateTime(p.createdAt)} · {formatSize(p.size)}
              </p>
            </div>
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${PROOF_TONE[p.status]}`}>{PROOF_STATUS_LABEL[p.status]}</span>
          </div>
          {p.note && <p className="text-sm">{p.note}</p>}
          {p.respondedAt && (
            <p className="text-xs text-slate-500">
              Yanıtınız: {formatDateTime(p.respondedAt)}{p.responseNote ? ` — "${p.responseNote}"` : ''}
            </p>
          )}
          {p.canRespond && revising !== p.id && (
            <div className="flex flex-wrap gap-2 pt-1">
              <button className="btn-success btn-sm" disabled={busy} onClick={() => onRespond(p, 'approve', '')}>Onayla</button>
              <button className="btn-secondary btn-sm" disabled={busy} onClick={() => { setRevising(p.id); setNote(''); }}>Düzeltme iste</button>
            </div>
          )}
          {p.canRespond && revising === p.id && (
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (note.trim()) onRespond(p, 'revision', note.trim());
              }}
            >
              <textarea className="input" rows={3} maxLength={1000} required autoFocus placeholder="Neyin değişmesini istiyorsunuz?" value={note} onChange={(e) => setNote(e.target.value)} />
              <div className="flex gap-2">
                <button type="submit" className="btn-primary btn-sm" disabled={busy || !note.trim()}>Gönder</button>
                <button type="button" className="btn-ghost btn-sm" onClick={() => setRevising(null)}>Vazgeç</button>
              </div>
            </form>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Müşteriye açılmış iş dosyaları (tasarım görseli, ölçü fotoğrafı …). */
export function CustomerFileList({ files, onOpen }: { files: CustomerJobFile[]; onOpen: (f: CustomerJobFile) => void }) {
  return (
    <ul className="space-y-1.5">
      {files.map((f) => (
        <li key={f.id} className="card flex flex-wrap items-center justify-between gap-2 !p-2.5 text-sm">
          <button className="min-w-0 truncate text-left font-medium text-blue-700 hover:underline dark:text-blue-300" onClick={() => onOpen(f)}>
            {f.mimeType === 'application/pdf' ? '📄' : '🖼️'} {f.fileName}
          </button>
          <span className="text-xs text-slate-500">{f.jobName} · {formatSize(f.size)}</span>
        </li>
      ))}
    </ul>
  );
}
