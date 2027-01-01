import { useState } from 'react';
import { customerNoticesApi } from '../api/customerNotices.api';
import { apiErrorMessage, toast } from '../lib/toast';

/** Hazır metni müşterinin WhatsApp'ında açar; mesajı kullanıcı gönderir. */
export async function openWaNotify(relatedType: 'quote' | 'job', relatedId: string): Promise<void> {
  // Açılır pencere engelleyicisine takılmamak için sekme tıklamada hemen açılır, adres sonra verilir.
  const w = window.open('', '_blank');
  try {
    const r = await customerNoticesApi.waLink(relatedType, relatedId);
    if (!r.phone) {
      w?.close();
      toast.error('Müşterinin telefonu yok', 'Müşteri kaydına telefon ekleyin.');
      return;
    }
    if (w) w.location.href = r.url;
    else window.location.href = r.url;
  } catch (e) {
    w?.close();
    toast.error('Bağlantı hazırlanamadı', apiErrorMessage(e));
  }
}

/**
 * "WhatsApp ile bildir": işletmenin kendi WhatsApp'ı ile hazır metni müşteriye açar (wa.me).
 * Otomatik bildirim kapalı/yapılandırılmamış olsa bile her zaman çalışan yedek yoldur; mesajı kullanıcı kendisi gönderir.
 */
export function WaNotifyButton({ relatedType, relatedId, className = 'btn-ghost btn-sm' }: { relatedType: 'quote' | 'job'; relatedId: string; className?: string }) {
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    await openWaNotify(relatedType, relatedId);
    setBusy(false);
  }
  return (
    <button type="button" className={className} disabled={busy} onClick={() => void go()} title="Hazır metinle WhatsApp'ı açar; mesajı siz gönderirsiniz">
      WhatsApp ile bildir
    </button>
  );
}
