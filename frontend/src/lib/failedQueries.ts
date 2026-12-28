import type { Query } from '@tanstack/react-query';

/** `meta.ambient`: kabuğun kendi sorgusu (menü rozeti, kur, marka). Yüklenmemesi ekrandaki listeyi şüpheli kılmaz. */
type Checked = Pick<Query, 'state' | 'meta'> & { getObserversCount: () => number };

/**
 * Ekranda duran, sunucu hatası ya da kopan bağlantı yüzünden hiç yüklenemeyen sorgu mu? 4xx (yetki yok, kayıt yok)
 * sunucunun bilinçli yanıtıdır, sayılmaz; eski verisi duran sorgu da boş görünmez.
 */
export function isFailedQuery(q: Checked): boolean {
  if (q.state.status !== 'error' || q.state.data !== undefined || q.getObserversCount() === 0 || q.meta?.ambient) return false;
  const status = (q.state.error as { response?: { status?: number } } | null)?.response?.status;
  return status === undefined || status >= 500 || status === 408 || status === 429;
}
