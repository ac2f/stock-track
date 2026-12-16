import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { previewMorningSummary } from '../../api/settings.api';
import { toast } from '../../lib/toast';

/**
 * 📤 Günün özeti: sabah özetinin bugünkü hâli; WhatsApp'tan paylaşılır ya da kopyalanır
 * (Telegram'a her sabah kendiliğinden gider — Ayarlar › Sabah özeti).
 */
export function DailySummaryCard() {
  const [open, setOpen] = useState(false);
  const { data: text, isLoading } = useQuery({ queryKey: ['morning-summary-preview'], queryFn: previewMorningSummary, enabled: open });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text ?? '');
      toast.success('Özet kopyalandı.');
    } catch {
      toast.error('Kopyalanamadı.');
    }
  };
  return (
    <section className="card space-y-3" aria-label="Günün özeti">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex-1 font-semibold">📤 Günün özeti</h2>
        <button type="button" className="btn-secondary btn-sm" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? 'Gizle' : 'Göster'}
        </button>
        {open && text && (
          <>
            <button type="button" className="btn-secondary btn-sm" onClick={copy}>
              📋 Kopyala
            </button>
            <a className="btn-success btn-sm" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">
              WhatsApp'ta paylaş
            </a>
          </>
        )}
      </div>
      {open && (isLoading ? <p className="text-sm text-slate-500">Hazırlanıyor…</p> : <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-900">{text}</pre>)}
    </section>
  );
}
