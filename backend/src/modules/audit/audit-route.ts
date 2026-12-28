/**
 * Bir yazma isteğinin rotasından denetim kaydının "ne" ve "hangi işlem"
 * alanlarını çıkarır. Servis açıkça `audit.record(...)` yazmadıysa genel
 * kayıt bununla yazılır.
 *
 *   POST   /customers                     → customers / create
 *   PATCH  /customers/:id                 → customers:<id> / update
 *   DELETE /customers/:id                 → customers:<id> / delete
 *   POST   /quotes/:id/convert            → quotes:<id> / convert
 *   DELETE /customers/:id/portal-token    → customers:<id> / portal-token.delete
 *   POST   /customers/:id/payments        → customers:<id> / payments
 *   DELETE /customers/:cid/payments/:pid  → payments:<pid> / delete (üst: customers:<cid>)
 *   POST   /auth/login                    → auth / login
 */

export type HttpWriteMethod = 'POST' | 'PUT' | 'PATCH' | 'DELETE';

const VERB: Record<HttpWriteMethod, string> = {
  POST: 'create',
  PUT: 'update',
  PATCH: 'update',
  DELETE: 'delete',
};

/** Parametresiz POST'ta işlem adı olarak okunan son bölümler (kaynak değil eylem). */
const ACTION_SEGMENTS = new Set([
  'login',
  'logout',
  'refresh',
  'accept',
  'register',
  'export',
  'import',
  'restore',
  'cleanup',
  'reload',
  'test',
  'send',
  'publish',
  'approve',
  'reject',
  'settle',
  'convert',
  'cancel',
  'bulk',
]);

export interface RouteAudit {
  entity: string;
  entityId: string | null;
  action: string;
  /** İç içe rotada üst kayıt (ör. ödemenin müşterisi). */
  parent?: { entity: string; id: string };
}

/**
 * Çalışan uçları (`/shops/:id/members...`) dükkân bağlamı dışındadır; işletme rotadan okunur ki yönetici kendi
 * geçmişinde görsün. İşletmenin kendisini değiştiren uç (sistem sahibinin gizli notu, paket) bilerek dışarıda.
 */
export function memberRouteShopId(r: RouteAudit): string | undefined {
  if (r.parent?.entity === 'shops' && r.entity === 'members') return r.parent.id;
  if (r.entity === 'shops' && r.action === 'members') return r.entityId ?? undefined;
  return undefined;
}

/**
 * @param routePath Express rota kalıbı (`/api/v1/customers/:id`); önek ve sürüm atılır.
 * @param params   Rota parametreleri.
 */
export function auditFromRoute(
  method: string,
  routePath: string,
  params: Record<string, string | undefined> = {},
  globalPrefix = 'api',
): RouteAudit {
  const verb = VERB[(method.toUpperCase() as HttpWriteMethod)] ?? method.toLowerCase();
  const prefix = globalPrefix.replace(/^\/+|\/+$/g, '');
  const segs = routePath
    .split('/')
    .filter(Boolean)
    .filter((s, i) => !(i === 0 && s === prefix))
    .filter((s, i, arr) => !(i === 0 && /^v\d+$/.test(s) && arr.length > 1));

  let lastParam = -1;
  segs.forEach((s, i) => {
    if (s.startsWith(':')) lastParam = i;
  });

  if (lastParam < 0) {
    const last = segs[segs.length - 1];
    if (segs.length > 1 && last && ACTION_SEGMENTS.has(last)) {
      return { entity: segs.slice(0, -1).join('/'), entityId: null, action: last };
    }
    return { entity: segs.join('/') || '-', entityId: null, action: verb };
  }

  const paramName = segs[lastParam].slice(1).replace(/\?$/, '');
  const entityId = params[paramName] ?? null;
  // Parametreden önceki ilk sabit bölüm kaynaktır.
  let entity = '-';
  for (let i = lastParam - 1; i >= 0; i--) {
    if (!segs[i].startsWith(':')) {
      entity = segs[i];
      break;
    }
  }
  const trailing = segs.slice(lastParam + 1).filter((s) => !s.startsWith(':'));
  let action = verb;
  if (trailing.length) {
    const t = trailing.join('.');
    action = verb === 'create' ? t : `${t}.${verb}`;
  }

  // Üst kayıt: son parametreden önceki parametre (ör. /customers/:customerId/payments/:paymentId).
  let parent: RouteAudit['parent'];
  for (let i = lastParam - 1; i >= 1; i--) {
    if (segs[i].startsWith(':')) {
      const id = params[segs[i].slice(1)];
      if (id && !segs[i - 1].startsWith(':')) parent = { entity: segs[i - 1], id };
      break;
    }
  }
  return parent ? { entity, entityId, action, parent } : { entity, entityId, action };
}
