import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import type { ParentKind } from '../../api/field.api';
import { FieldDialog } from './FieldDialog';

/** Teklif/iş kartındaki "Saha" düğmesi: ek dosya, prova onayı, aşama ve randevu penceresini açar. */
export function FieldButton({ kind, id, title, className = 'btn-secondary btn-sm' }: { kind: ParentKind; id: string; title: string; className?: string }) {
  const { can } = useAuth();
  const [open, setOpen] = useState(false);
  // Pencere iş kuyruğu alanını da okur (aşama, randevu): yetkisi olmayana düğme gösterilmez.
  if (!can(kind === 'quotes' ? 'quotes' : 'processing')) return null;
  return (
    <>
      <button type="button" className={className} title="Dosyalar, prova onayı, aşama ve randevular" onClick={() => setOpen(true)}>
        📎 Saha
      </button>
      {open && <FieldDialog kind={kind} id={id} title={title} onClose={() => setOpen(false)} />}
    </>
  );
}
