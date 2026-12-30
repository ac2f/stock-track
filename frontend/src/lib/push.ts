import { alertsApi, type PushKeys } from '../api/alerts.api';

/** Telefonun/bilgisayarın bildirim çubuğu: bu cihazın durumu ve aboneliği. */
export type PushSupport = 'ok' | 'ios-install' | 'insecure' | 'none';

export function pushSupport(
  env: { secure: boolean; sw: boolean; push: boolean; ios: boolean; standalone: boolean } = {
    secure: window.isSecureContext,
    sw: 'serviceWorker' in navigator,
    push: 'PushManager' in window && 'Notification' in window,
    ios: /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1),
    standalone: window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true,
  },
): PushSupport {
  if (!env.secure) return 'insecure';
  // iPhone/iPad'de yalnız ana ekrana eklenmiş uygulama bildirim alabilir.
  if (env.ios && !env.standalone) return 'ios-install';
  return env.sw && env.push ? 'ok' : 'none';
}

export function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const raw = atob((key + '='.repeat((4 - (key.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

const sameKey = (a: ArrayBuffer | null | undefined, key: string) => {
  if (!a) return false;
  const x = new Uint8Array(a);
  const y = keyBytes(key);
  return x.length === y.length && x.every((v, i) => v === y[i]);
};

function toKeys(sub: PushSubscription): PushKeys {
  const j = sub.toJSON();
  return { endpoint: sub.endpoint, p256dh: j.keys?.p256dh ?? '', auth: j.keys?.auth ?? '' };
}

async function current(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ?? null;
}

/** Bu cihaz seçili işletmenin bildirimlerini alıyor mu? */
export async function pushOn(): Promise<boolean> {
  const sub = await current();
  if (!sub || Notification.permission !== 'granted') return false;
  return (await alertsApi.pushState(sub.endpoint)).on;
}

/** İzin ister ve bu cihazı seçili işletmeye bağlar. */
export async function enablePush(): Promise<void> {
  if ((await Notification.requestPermission()) !== 'granted') {
    throw new Error('Bildirim izni verilmedi. Tarayıcı ya da telefon ayarlarından bu siteye bildirim izni verin.');
  }
  const { key } = await alertsApi.pushState();
  const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register('/sw.js'));
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub.options.applicationServerKey, key)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
  await alertsApi.subscribe(toKeys(sub));
}

export async function disablePush(): Promise<void> {
  const sub = await current();
  if (sub) await alertsApi.unsubscribe(sub.endpoint);
}

/** Oturum açılınca: cihazın eski kayıtları yeni oturuma bağlanır (yoksa bildirim kesilirdi). Sessizce dener. */
export async function touchPush(): Promise<void> {
  if (!('serviceWorker' in navigator) || !('Notification' in window) || Notification.permission !== 'granted') return;
  const sub = await current();
  if (sub) await alertsApi.touch(toKeys(sub));
}
