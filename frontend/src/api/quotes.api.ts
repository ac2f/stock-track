import type { QuoteReply } from '../lib/quoteReply';
import type { QuoteLineMeasure } from '../lib/quoteLineMeasure';
import { api, API_URL } from './client';
import { customerOrigin } from './system.api';
import type { Paginated, Quote, QuoteAnswer, QuoteItem, QuoteItemInput, QuoteStatus } from '../types';

export interface QuoteFilters {
  buyerCustomerId?: string;
  status?: QuoteStatus;
  plateId?: string;
  categoryId?: string; // malzeme türü (pleksi, alüminyum kompozit…)
  from?: string; // ISO tarih (YYYY-MM-DD)
  to?: string;
  /** Teklif no ya da müşteri adı. */
  search?: string;
  page?: number;
  limit?: number;
}

export async function fetchQuotes(
  filters: QuoteFilters,
): Promise<Paginated<Quote>> {
  const { data } = await api.get<Paginated<Quote>>('/quotes', {
    params: filters,
  });
  return data;
}

/**
 * Tek teklif, kalemlerin malzeme ayrıntılarıyla (liste yanıtı hafiftir:
 * kalemlerin plaka/şablon bilgisi yoktur). Düzenleme formu bunu kullanır.
 */
export async function fetchQuote(id: string): Promise<Quote> {
  const { data } = await api.get<Quote>(`/quotes/${id}`);
  return data;
}

/** Teklifin müşteriye gönderilmiş eski hâli; `items` ve `fields` kayıttaki teklifle aynı biçimdedir. */
export interface QuoteVersion {
  version: number;
  total: number | string;
  sentAt: string | null;
  replacedAt: string;
  replacedBy: string | null;
  acceptedAt: string | null;
  answers: QuoteAnswer[];
  fields: Partial<Quote>;
  items: QuoteItem[];
}

export interface QuoteHistory {
  current: { version: number; sentAt: string | null; answers: QuoteAnswer[] };
  versions: QuoteVersion[];
}

export async function fetchQuoteVersions(id: string): Promise<QuoteHistory> {
  const { data } = await api.get<QuoteHistory>(`/quotes/${id}/versions`);
  return data;
}

export interface CreateQuoteInput {
  buyerCustomerId: string;
  ownerCustomerId?: string;
  /** İşin yapıldığı makine (yalnız rapor/kuyruk). */
  machineId?: string;
  currency?: string;
  note?: string;
  validUntil?: string;
  /** Teklif tarihi (geriye dönük giriş), YYYY-MM-DD. */
  quoteDate?: string;
  /** Söz verilen teslim günü, YYYY-MM-DD; null kaldırır. */
  promisedDate?: string | null;
  /** Runner bu teklif için kendiliğinden klasör açmasın. */
  skipFolders?: boolean;
  /** Bu teklifte hizmet kombinasyonu indirimi uygulanmasın. */
  discountOff?: boolean;
  /** Bu teklifte asgari fiyatlandırma uygulanmasın (kalemdeki tercih ezer). */
  minimumOff?: boolean;
  /** Fiyatlar KDV hariç mi dahil mi ('none': bu belgede KDV yok); boşsa işletme ayarı. */
  vatMode?: 'none' | 'excluded' | 'included';
  /** Ödeme koşulu (gün); boşsa müşteri/işletme varsayılanı. */
  paymentTermDays?: number;
  /**
   * Kaydederken tek adımda ilerlet: 'convert' kabul + satış/işlemeye dönüştür,
   * 'complete' bunlara ek olarak işlemeleri kalem tarihleriyle tamamla.
   */
  finalize?: 'convert' | 'complete';
  /** Düzenlemede: müşterinin bekleyen değişiklik isteği kabul edildi. */
  acceptRevision?: boolean;
  /** Yeni teklifte: bu teklifin yerine verilir (numarası "eski/2") ve müşteriye yazılan açıklama. */
  replacesId?: string;
  replyNote?: string;
  /** Toplam fiyat: kalem fiyatı yerine tek tutar (kalem fiyatları yalnız iç dağılımın ağırlığı olur). */
  totalPrice?: number;
  items: QuoteItemInput[];
}

export async function createQuote(input: CreateQuoteInput): Promise<Quote> {
  const { data } = await api.post<Quote>('/quotes', input);
  return data;
}

/** #8 Onaylanmamış (taslak/gönderildi/red) teklifi tümüyle yeniden yazar. */
export async function updateQuote(
  id: string,
  input: CreateQuoteInput & { seenItemId?: string },
): Promise<Quote> {
  const { data } = await api.patch<Quote>(`/quotes/${id}`, input);
  return data;
}

/** Teklifi (onaylı/dönüşmüş de olsa) makineye bağlar; fiyat, stok ve cari değişmez. */
export async function setQuoteMachine(
  id: string,
  input: { machineId: string | null; items?: { id: string; machineId: string | null }[] },
): Promise<Quote> {
  const { data } = await api.patch<Quote>(`/quotes/${id}/machine`, input);
  return data;
}

export async function setQuoteStatus(
  id: string,
  status: QuoteStatus,
  /** Ekranda görülen bir kalemin kimliği: teklif bu arada düzenlendiyse sunucu işlemi yapmaz (409). */
  seenItemId?: string,
): Promise<Quote> {
  const { data } = await api.patch<Quote>(`/quotes/${id}/status`, { status, seenItemId });
  return data;
}

/** Müşterinin değişiklik isteğini nedeniyle reddeder; teklif bu haliyle geçerli kalır. */
export async function rejectQuoteRevision(id: string, note: string): Promise<Quote> {
  const { data } = await api.post<Quote>(`/quotes/${id}/revision/reject`, { note });
  return data;
}

export async function convertQuote(
  id: string,
  opts: { completeProcessing?: boolean; creditOverride?: boolean; seenItemId?: string } = {},
): Promise<{ saleId?: string; processingJobIds: string[] }> {
  const { data } = await api.post<{
    saleId?: string;
    processingJobIds: string[];
  }>(`/quotes/${id}/convert`, {
    completeProcessing: opts.completeProcessing ?? false,
    creditOverride: opts.creditOverride || undefined,
    seenItemId: opts.seenItemId,
  });
  return data;
}

/**
 * Teklifi sil: teklife ait tüm kuyruk (işleme) işlerini ve (dönüştürülmüşse)
 * satışı geri alır → ilgili borçlar cari ekstreden düşer.
 */
/** İşe dönüşmüş teklifin klasörlerini dükkân bilgisayarından yeniden ister. */
export async function requestQuoteFolders(id: string): Promise<Quote> {
  const { data } = await api.post<Quote>(`/quotes/${id}/request-folders`);
  return data;
}

export async function deleteQuote(id: string): Promise<void> {
  await api.delete(`/quotes/${id}`);
}

// ── Onaylı teklif fiyat düzeltme (10 dakikalık pencere) ──

export interface PriceEditWindow {
  open: boolean;
  until: string | null;
  openedBy: string | null;
  minutes: number;
  scopeDays: number;
}

export async function fetchPriceEditWindow(): Promise<PriceEditWindow> {
  const { data } = await api.get<PriceEditWindow>('/quotes/price-edit');
  return data;
}

export async function setPriceEditWindow(open: boolean): Promise<PriceEditWindow> {
  const { data } = await api.post<PriceEditWindow>(`/quotes/price-edit/${open ? 'open' : 'close'}`);
  return data;
}

export interface RepricePlan {
  quoteId: string;
  quoteNo: string;
  applied: boolean;
  items: { id: string; name: string; oldUnitPrice: number; newUnitPrice: number; oldLineTotal: number; newLineTotal: number }[];
  oldTotal: number;
  newTotal: number;
  discountAmount: number;
  sale: { id: string; oldTotal: number; newTotal: number } | null;
  jobs: { id: string; title: string; status: string; billed: boolean; oldTotal: number; newTotal: number }[];
  ledger: { customerId: string; name: string; delta: number }[];
}

export type RepriceLines = { itemId: string; unitPrice: number }[];

export async function repriceQuote(id: string, items: RepriceLines, preview: boolean, totalPrice?: number): Promise<RepricePlan> {
  const { data } = await api.post<RepricePlan>(`/quotes/${id}/reprice${preview ? '/preview' : ''}`, { items, totalPrice });
  return data;
}

// ── Bağlantıyla paylaşım, hatırlatma, istatistik, şablonlar ──

export async function shareQuote(id: string): Promise<{ token: string; quoteNo: string; status: QuoteStatus; date: string; revisedAt: string | null }> {
  const { data } = await api.post(`/quotes/${id}/share`);
  return data;
}

export async function unshareQuote(id: string): Promise<void> {
  await api.delete(`/quotes/${id}/share`);
}

export async function markQuoteReminded(id: string): Promise<Quote> {
  const { data } = await api.post<Quote>(`/quotes/${id}/remind`);
  return data;
}

/** Müşteriye gönderilen herkese açık teklif adresi. */
export function quoteShareUrl(token: string): string {
  return `${customerOrigin()}/teklif/${token}`;
}

export type LostReason = 'price' | 'time' | 'competitor' | 'no_need' | 'no_answer' | 'other';
export const LOST_REASONS: { value: LostReason; label: string }[] = [
  { value: 'price', label: 'Fiyat yüksek' },
  { value: 'time', label: 'Teslim süresi' },
  { value: 'competitor', label: 'Rakibe gitti' },
  { value: 'no_need', label: 'İhtiyaç kalmadı' },
  { value: 'no_answer', label: 'Yanıt yok' },
  { value: 'other', label: 'Diğer' },
];

export async function rejectQuote(id: string, lostReason: LostReason, lostNote?: string): Promise<Quote> {
  const { data } = await api.patch<Quote>(`/quotes/${id}/status`, { status: 'rejected', lostReason, lostNote });
  return data;
}

export interface QuoteStats {
  from: string;
  to: string;
  total: number;
  won: { count: number; amount: number };
  lost: { count: number; amount: number };
  open: { count: number; amount: number };
  conversionRate: number | null;
  avgDaysToAccept: number | null;
  lostReasons: { reason: string; label: string; count: number }[];
}

export async function fetchQuoteStats(from?: string, to?: string): Promise<QuoteStats> {
  const { data } = await api.get<QuoteStats>('/quotes/stats', { params: { from, to } });
  return data;
}

export interface QuoteTemplate {
  id: string;
  name: string;
  description?: string | null;
  note?: string | null;
  items: Partial<QuoteItemInput>[];
  usageCount: number;
}

export async function fetchQuoteTemplates(): Promise<QuoteTemplate[]> {
  const { data } = await api.get<QuoteTemplate[]>('/quotes/templates');
  return data;
}

export async function saveQuoteTemplate(input: { name: string; description?: string; note?: string; items: Partial<QuoteItemInput>[] }): Promise<QuoteTemplate> {
  const { data } = await api.post<QuoteTemplate>('/quotes/templates', input);
  return data;
}

export async function markQuoteTemplateUsed(id: string): Promise<QuoteTemplate> {
  const { data } = await api.post<QuoteTemplate>(`/quotes/templates/${id}/use`, undefined, { silent: true });
  return data;
}

export async function deleteQuoteTemplate(id: string): Promise<void> {
  await api.delete(`/quotes/templates/${id}`);
}

// ── Herkese açık teklif sayfası (oturumsuz; sade fetch) ──

export interface PublicQuote {
  business: { name: string; phone: string | null; address: string | null };
  quoteNo: string;
  status: QuoteStatus;
  date: string;
  validUntil: string | null;
  expired: boolean;
  currency: string;
  customerName: string | null;
  note: string | null;
  subtotal: number;
  discountAmount: number;
  discountLabel: string | null;
  vatTotal: number;
  total: number;
  /** Başka birimdeki karşılığı (işletme kapattıysa yok). */
  equivalent?: { amount: number; currency: string; rates: Record<string, number> } | null;
  items: { strategyCode?: string | null; name: string; description: string | null; kind: string; quantity: number; unit: string | null; measure?: QuoteLineMeasure | null; widthMm: number | null; heightMm: number | null; sheetWidthMm?: number | null; sheetHeightMm?: number | null; unitPrice: number | null; lineTotal: number | null }[];
  decision: 'accepted' | 'rejected' | 'revision' | null;
  decisionNote: string | null;
  decidedAt: string | null;
  canRespond: boolean;
  reply?: QuoteReply | null;
  replacesNo?: string | null;
  /** Görülen hâlin izi; yanıtla geri gönderilir (eski sunucuda yok). */
  revision?: string;
}

async function publicFetch<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, init);
  } catch {
    throw new Error('Sunucuya ulaşılamadı.');
  }
  const json = (await res.json().catch(() => null)) as { data?: T; message?: string | string[] } | null;
  if (!res.ok) {
    const m = json?.message;
    throw new Error(Array.isArray(m) ? m.join(' · ') : (m ?? 'Bağlantı geçersiz veya iptal edilmiş.'));
  }
  return (json?.data ?? json) as T;
}

export const fetchPublicQuote = (token: string, preview = false) => publicFetch<PublicQuote>(`/public/quotes/${token}${preview ? '?preview=1' : ''}`);

export const respondPublicQuote = (token: string, decision: 'accept' | 'reject' | 'revision' | 'note', note?: string, name?: string, seen?: string) =>
  publicFetch<PublicQuote>(`/public/quotes/${token}/${decision}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ note: note || undefined, name: name || undefined, seen }),
  });

export interface SuggestedDay {
  day: string | null;
  machineName: string | null;
  unknownJobs: number;
}

/** Makinelerin önündeki işe bakarak önerilen teslim günü. `work`: `makine:dakika,…`. */
export async function fetchSuggestedDay(work: string): Promise<SuggestedDay> {
  return (await api.get<SuggestedDay>('/quotes/suggested-day', { params: { work } })).data;
}
