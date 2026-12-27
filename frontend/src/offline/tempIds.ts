/**
 * Çevrimdışı açılan kayıtların geçici kimliği → sunucudaki gerçek kimliği. Kuyruk gönderildikten sonra ekranda hâlâ
 * geçici kimlik durabilir (seçili müşteri, açık teklif formu): o kimlikle giden istek "bulunamadı" diye reddedilir,
 * girilen kayıt kaybolurdu. İstekler gönderilmeden önce buradan çevrilir. Yalnız rastgele kimlikler tutulur.
 */
const KEY = 'st_temp_ids';
const MAX = 300;
let map: Map<string, string> | null = null;

function load(): Map<string, string> {
  if (map) return map;
  try {
    map = new Map(JSON.parse(localStorage.getItem(KEY) ?? '[]') as [string, string][]);
  } catch {
    map = new Map();
  }
  return map;
}

export function rememberTempId(tempId: string, realId: string): void {
  const m = load();
  m.set(tempId, realId);
  while (m.size > MAX) m.delete(m.keys().next().value as string);
  try {
    localStorage.setItem(KEY, JSON.stringify([...m]));
  } catch {
    // Depo kapalı/dolu: bu oturum boyunca bellekten çalışır.
  }
}

/** Metindeki geçici kimlikleri gerçekleriyle değiştirir. */
export function resolveTempIds(text: string): string {
  let out = text;
  for (const [tempId, realId] of load()) if (out.includes(tempId)) out = out.split(tempId).join(realId);
  return out;
}

/** İstek gövdesi (nesne ya da JSON metni); dosya gövdelerine dokunulmaz. */
export function resolveBody<T>(data: T): T {
  if (!load().size || data == null) return data;
  if (typeof data === 'string') return resolveTempIds(data) as T;
  const proto = typeof data === 'object' ? Object.getPrototypeOf(data) : null;
  if (proto !== Object.prototype && !Array.isArray(data)) return data;
  const text = JSON.stringify(data);
  const next = resolveTempIds(text);
  return next === text ? data : (JSON.parse(next) as T);
}
