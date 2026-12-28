/**
 * Çevrimdışıyken hangi işlemler sıraya alınabilir? Gündelik, birbirinden
 * bağımsız kayıtlar: müşteri, tahsilat, teklif, satış, iş, gider, satın alma,
 * stok girişi. Silme, dönüştürme, ayar ve ekip işlemleri sunucu gerektirir —
 * çevrimdışıyken açık bir uyarıyla reddedilir.
 */
export interface QueueRule {
  method: string;
  pattern: RegExp;
  label: string;
  /** Yeni kayıt açar: geçici bir kimlik verilir, eşzamanlamada gerçeğiyle değişir. */
  creates?: boolean;
  /** Tarih verilmediyse sunucunun "şimdi" yazdığı alan (bkz. stampMoment). */
  moment?: string;
}

const ID = '[0-9a-f-]{36}';

const RULES: QueueRule[] = [
  { method: 'post', pattern: /^\/customers$/, label: 'Yeni müşteri', creates: true },
  { method: 'patch', pattern: new RegExp(`^/customers/${ID}$`), label: 'Müşteri düzenleme' },
  { method: 'post', pattern: new RegExp(`^/customers/${ID}/payments$`), label: 'Tahsilat / ödeme', creates: true, moment: 'paymentDate' },
  { method: 'post', pattern: new RegExp(`^/customers/${ID}/settle$`), label: 'İndirim / borç kapatma', moment: 'paymentDate' },
  { method: 'post', pattern: new RegExp(`^/customers/${ID}/discount$`), label: 'İndirim / borç kapatma', moment: 'occurredAt' },
  { method: 'post', pattern: /^\/quotes$/, label: 'Yeni teklif', creates: true },
  { method: 'patch', pattern: new RegExp(`^/quotes/${ID}$`), label: 'Teklif düzenleme' },
  { method: 'patch', pattern: new RegExp(`^/quotes/${ID}/status$`), label: 'Teklif durumu' },
  { method: 'post', pattern: /^\/sales$/, label: 'Satış', creates: true, moment: 'saleDate' },
  { method: 'post', pattern: /^\/processing$/, label: 'Yeni iş', creates: true, moment: 'processedAt' },
  { method: 'patch', pattern: new RegExp(`^/processing/${ID}$`), label: 'İş güncelleme' },
  { method: 'patch', pattern: new RegExp(`^/processing/${ID}/status$`), label: 'İş güncelleme', moment: 'completedAt' },
  { method: 'post', pattern: /^\/expenses$/, label: 'Gider', creates: true },
  { method: 'post', pattern: /^\/purchases$/, label: 'Satın alma', creates: true, moment: 'purchaseDate' },
  { method: 'post', pattern: /^\/plates$/, label: 'Stok girişi', creates: true },
];

/** `/customers?x=1` → `/customers` (taban adresten bağımsız yol). */
export function pathOf(url: string | undefined): string {
  if (!url) return '';
  const noQuery = url.split('?')[0];
  const m = noQuery.match(/\/api\/v\d+(\/.*)$/);
  return m ? m[1] : noQuery.startsWith('/') ? noQuery : `/${noQuery}`;
}

export function queueRule(method: string | undefined, url: string | undefined): QueueRule | null {
  const m = (method ?? 'get').toLowerCase();
  const path = pathOf(url);
  return RULES.find((r) => r.method === m && r.pattern.test(path)) ?? null;
}

/**
 * Sıraya alınan işlem YAPILDIĞI anı taşır: tarih alanı boşsa doldurulur. Yoksa sunucu gönderildiği anı yazıyor, cuma
 * internet yokken bitirilen iş pazartesi bitmiş ve borcu pazartesi yazılmış görünüyordu.
 * Borç kapatma ayrıca işaretlenir: para alınmıştır, borç bu arada değişse de sunucu geri çevirmez (yalnız görülen fark silinir).
 */
export function stampMoment(rule: QueueRule, body: unknown, now = new Date()): unknown {
  if (!rule.moment || !body || typeof body !== 'object' || Array.isArray(body)) return body;
  const raw = body as Record<string, unknown>;
  const b = raw.expectedBalance != null ? { ...raw, collectedOffline: true } : raw;
  if (b[rule.moment]) return b;
  if (rule.moment === 'completedAt' && b.status !== 'completed') return b;
  return { ...b, [rule.moment]: now.toISOString() };
}

/**
 * Aynı teklife sırada bekleyen bir düzenleme varsa sonraki işlem "gördüğüm kalem" izini taşımaz: ilki gönderilince
 * kalemler yeniden yazılır, kişinin kendi ikinci işlemi "başkası değiştirdi" diye geri çevrilirdi.
 */
export function dropStaleSeen(path: string, body: unknown, queued: { method: string; url: string }[]): unknown {
  if (!body || typeof body !== 'object' || !('seenItemId' in body)) return body;
  const quote = path.match(/^\/quotes\/[0-9a-f-]{36}/)?.[0];
  if (!quote || !queued.some((o) => o.method === 'patch' && o.url === quote)) return body;
  const { seenItemId: _seen, ...rest } = body as Record<string, unknown>;
  return rest;
}

/**
 * Hangi GET yanıtları cihazda saklanır? Çevrimdışı ekranların okuduğu
 * listeler ve kartlar saklanır. Saklanmayanlar: çevrimdışıyken anlamsız ya
 * da çok sık gelen yanıtlar (fiyat/maliyet hesapları, kuyruk sayacı,
 * Corel durumu ...).
 *
 * Arama yanıtları (`search` / `q` dolu) her harfte ayrı kayıt açmasın diye
 * yolun tek bir "arama havuzuna" katılır ('merge'): çevrimdışı aramada
 * (cacheSearch) daha önce bulunan kayıtlar yine bulunur.
 */
const NO_CACHE: RegExp[] = [
  /^\/health$/,
  // toplu fiyat (görünen satırlar): her satır kümesi ayrı kayıt olurdu.
  // Tek kalemin fiyatı (/plates/:id/pricing) ve fiyat ayarları SAKLANIR:
  // çevrimdışı teklifte önerilen fiyat ve konsinye komisyonu oradan gelir.
  /^\/plates\/pricing$/,
  /\/costs$/,
  /\/retail-suggestions$/,
  /\/prices\/compare$/,
  /^\/processing\/queue\/(count|plate-ids)$/,
  /^\/corel-runners/,
  /^\/exchange-rates\/convert$/,
  /^\/material-catalog\/duplicates$/,
  /^\/backups/,
  // Rehber, platform yönetimi, müşteri ağı sorguları ve kayıt: anlık ve başkalarının
  // bilgisi — cihazda SAKLANMAZ (özellikle telefon eşleşmesi sonuçları).
  /^\/directory/,
  /^\/platform/,
  /^\/customer-network/,
  // Saha: dosya içerikleri, pano ve takvim anlıktır (çevrimdışı saklanmaz).
  /^\/field\//,
  /^\/registration/,
  /^\/system\/cache/,
  // Yerel sunucu eşitleme durumu ve giden kutusu anlıktır.
  /^\/system\/sync/,
  /^\/sync\//,
];

export function cachePolicy(
  path: string,
  params?: Record<string, unknown>,
): 'store' | 'merge' | 'skip' {
  if (NO_CACHE.some((r) => r.test(path))) return 'skip';
  const term = params?.search ?? params?.q;
  if (term !== undefined && term !== null && String(term).trim() !== '') return 'merge';
  return 'store';
}
