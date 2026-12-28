import { useFailedQueries } from '../hooks/useFailedQueries';
import { useNetState } from '../offline/network';

/** Sunucu bir bilgiyi veremediğinde görünür: boş liste ve sıfır tutar "kayıt yok" sanılmasın. Çevrimdışıyken OfflineBar söyler. */
export function LoadFailedBar() {
  const { failed, retry } = useFailedQueries();
  const { online } = useNetState();
  if (!failed || !online) return null;
  return (
    <div
      role="alert"
      className="no-print flex items-center gap-2 border-b border-red-300 bg-red-100 px-3 py-2 text-sm text-red-900 dark:border-red-800 dark:bg-red-900/40 dark:text-red-100 sm:px-4"
    >
      <span className="shrink-0 text-base leading-none" aria-hidden>
        ⚠️
      </span>
      <span className="min-w-0 flex-1">Bazı bilgiler yüklenemedi. Boş ya da eksik görünen yerler gerçek durumu göstermeyebilir.</span>
      <button type="button" className="btn-secondary btn-sm shrink-0" onClick={retry}>
        Yeniden dene
      </button>
    </div>
  );
}
