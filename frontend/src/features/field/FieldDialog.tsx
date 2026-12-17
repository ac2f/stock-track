import { slideTabs } from '../../components/motion/slideTabs';
import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import type { ParentKind } from '../../api/field.api';
import { AppointmentsSection } from './AppointmentsSection';
import { AttachmentsSection, ProofsSection } from './FilesTab';
import { StageSection } from './StageSection';

type Tab = 'files' | 'proofs' | 'stage' | 'appointments';

/**
 * Teklif ya da işin saha penceresi: ek dosyalar, müşteri onayına sunulan prova, (işte) aşama ve randevular.
 * Yetki bağlı kaydın alanına göre: teklif → Teklifler, iş → İş kuyruğu.
 */
export function FieldDialog({ kind, id, title, onClose }: { kind: ParentKind; id: string; title: string; onClose: () => void }) {
  const { can } = useAuth();
  const module = kind === 'quotes' ? 'quotes' : 'processing';
  const canWrite = can(module, 'write');
  const [tab, setTab] = useState<Tab>('files');
  const tabs: { id: Tab; label: string }[] = [
    { id: 'files', label: 'Dosyalar' },
    { id: 'proofs', label: 'Prova onayı' },
    ...(kind === 'jobs' ? [{ id: 'stage' as Tab, label: 'Aşama' }] : []),
    { id: 'appointments', label: 'Randevular' },
  ];
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl sm:rounded-2xl dark:bg-slate-900" role="dialog" aria-modal="true" aria-label={`${title} — saha`} onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-start justify-between gap-2">
          <h2 className="text-base font-bold">{title}</h2>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Kapat">✕</button>
        </div>
        <div ref={slideTabs} className="mb-3 flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 dark:bg-slate-800" role="tablist">
          {tabs.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={`min-h-[36px] shrink-0 rounded-lg px-3 text-sm font-medium ${tab === t.id ? 'bg-white shadow-sm dark:bg-slate-700' : 'text-slate-600 dark:text-slate-300'}`}>
              {t.label}
            </button>
          ))}
        </div>
        {tab === 'files' && <AttachmentsSection kind={kind} id={id} canWrite={canWrite} />}
        {tab === 'proofs' && <ProofsSection kind={kind} id={id} canWrite={canWrite} />}
        {tab === 'stage' && kind === 'jobs' && <StageSection jobId={id} canWrite={canWrite} />}
        {tab === 'appointments' && <AppointmentsSection jobId={kind === 'jobs' ? id : undefined} quoteId={kind === 'quotes' ? id : undefined} canWrite={canWrite} />}
      </div>
    </div>
  );
}
