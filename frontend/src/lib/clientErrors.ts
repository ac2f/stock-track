import { API_URL } from '../api/client';

/**
 * Tarayıcı hatalarını sunucuya bildirir (POST /client-errors). Kişisel veri yok: yalnız ileti, yığın ve sayfa YOLU
 * (sorgu/parça atılır). Axios DEĞİL düz fetch: çevrimdışı kuyruğa girmez, oturum yenileme döngüsüne karışmaz.
 * Sayfa ömrü boyunca en çok MAX bildirim, aynı ileti bir kez (hata fırtınası sunucuyu/hız sınırını doldurmasın).
 */
export type ClientErrorKind = 'boundary' | 'onerror' | 'unhandledrejection';

const MAX = 8;
const sent = new Set<string>();

export function buildClientError(kind: ClientErrorKind, error: unknown, path: string = window.location.pathname) {
  const e = error as { message?: unknown; stack?: unknown } | string | null | undefined;
  const message = typeof e === 'string' ? e : String(e?.message ?? 'Bilinmeyen hata');
  const stack = typeof e === 'object' && e && typeof e.stack === 'string' ? e.stack : undefined;
  return {
    kind,
    message: message.slice(0, 500),
    ...(stack ? { stack: stack.slice(0, 4000) } : {}),
    url: path.split(/[?#]/)[0].slice(0, 300),
    appVersion: String(import.meta.env.VITE_APP_VERSION ?? '').slice(0, 40) || undefined,
  };
}

export function reportClientError(kind: ClientErrorKind, error: unknown): void {
  try {
    const body = buildClientError(kind, error);
    if (sent.size >= MAX || sent.has(body.message)) return;
    sent.add(body.message);
    void fetch(`${API_URL}/client-errors`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    /* raporlama asla uygulamayı bozmamalı */
  }
}

/** window.onerror ve unhandledrejection dinleyicileri (bir kez kurulur). */
export function installClientErrorReporting(): void {
  window.addEventListener('error', (ev) => {
    // Kaynak yükleme hataları (img/script) ErrorEvent değildir; kendi betiğimizin hataları raporlanır.
    if (ev.error || ev.message) reportClientError('onerror', ev.error ?? ev.message);
  });
  window.addEventListener('unhandledrejection', (ev) => {
    reportClientError('unhandledrejection', ev.reason);
  });
}
