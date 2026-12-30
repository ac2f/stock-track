import type { LoyaltyTier } from './customers.api';
import type { CustomerSegment } from '../types';
import { api } from './client';
import type { ChangeRequest } from './changeRequests.api';

/** İşletme/proje kimliği — belgelerde ve arayüz başlığında kullanılır. */
export interface BusinessSettings {
  name: string;
  address: string;
  phone: string;
  taxNo: string;
  /** Yalnız sistem sahibine dolu gelir (işletmeye boş). */
  logoPath: string;
  /** Yalnız sistem sahibine dolu gelir (işletmeye boş). */
  portalBaseUrl: string;
  defaultCurrency: string;
  /** Onaylı logo yüklü mü. */
  hasLogo?: boolean;
  /** Onay bekleyen işletme bilgisi talebi (yalnız güncelleme yanıtında). */
  pendingChange?: ChangeRequest | null;
}

export interface UpdateBusinessInput {
  businessName?: string;
  businessAddress?: string;
  businessPhone?: string;
  businessTaxNo?: string;
  businessLogoPath?: string;
  portalBaseUrl?: string;
}

export async function fetchBusinessSettings(): Promise<BusinessSettings> {
  const { data } = await api.get<BusinessSettings>('/settings/business');
  return data;
}

export async function updateBusinessSettings(
  input: UpdateBusinessInput,
): Promise<BusinessSettings> {
  const { data } = await api.put<BusinessSettings>('/settings/business', input);
  return data;
}

// ── Telegram ────────────────────────────────────────────────────────────
/** Ayarın nereden geldiği: arayüz (db) · .env dosyası (env) · tanımsız. */
export type SettingSource = 'db' | 'env' | 'none';

/**
 * Telegram durumu. İKİ görünüm: işletme yalnız kendi sohbetini, konu hedeflerini
 * ve botun kullanıcı adını görür (bot jetonu, yedek sohbeti, yetkili kullanıcılar
 * ve başka işletmeler sunucudan HİÇ gelmez); sistem sahibi (`ownerView`) hepsini
 * görür, jeton yine yalnızca maskeli.
 */
export interface TelegramSettings {
  /** Bildirimler gidebilir durumda mı (bot hazır ve sohbet tanımlı). */
  configured: boolean;
  /** Sistem botu hazır mı (jetonun kendisi değil, yalnız var/yok). */
  botReady: boolean;
  /** Botun kullanıcı adı (@olmadan): işletme botu kendi grubuna bununla ekler. */
  botUsername: string | null;
  /** Bu dükkânın bildirim sohbeti. */
  chatId: string;
  /** Konu başına hedefler (satış, stok, Corel ...). */
  routes: TelegramRoute[];
  ownerView: boolean;

  // ── Yalnız sistem sahibine gelir ──
  tokenSet?: boolean;
  tokenMasked?: string;
  tokenSource?: SettingSource;
  chatIdSource?: SettingSource;
  backupChatId?: string;
  /** Yedeğin gerçekte gideceği sohbet (backupChatId boşsa chatId). */
  effectiveBackupChatId?: string;
  backupCron?: string;
  /** Telegram'dan işlem yapabilecek kullanıcı kimlikleri. */
  allowedUserIds?: string[];
  /** Bildirim sohbetini kullanan diğer dükkânlar. */
  chatSharedWith?: string[];
}

export type TelegramTopic = 'sales' | 'payments' | 'stock' | 'debt' | 'morning' | 'corel';

/** Bir konunun hedefi: bildirim sohbeti, başka sohbet ya da kapalı. */
export interface TelegramRoute {
  topic: TelegramTopic;
  label: string;
  hint: string;
  mode: 'default' | 'chat' | 'off';
  chatId: string;
  effectiveChatId: string;
  /** Aynı sohbete gönderen diğer dükkânlar. */
  sharedWith: string[];
}

export interface UpdateTelegramInput {
  /** Gönderilmezse değişmez; boş gönderilirse temizlenir (.env'e düşer). */
  telegramBotToken?: string;
  telegramChatId?: string;
  backupTelegramChatId?: string;
  /** Virgülle ayrılmış Telegram kullanıcı kimlikleri. */
  telegramAllowedUserIds?: string;
  /** Konu başına hedefler; verilen nesne öncekinin yerine geçer. */
  telegramRoutes?: Partial<Record<TelegramTopic, { chatId?: string; off?: boolean }>>;
}

export async function fetchTelegramSettings(): Promise<TelegramSettings> {
  const { data } = await api.get<TelegramSettings>('/settings/telegram');
  return data;
}

export async function updateTelegramSettings(
  input: UpdateTelegramInput,
): Promise<TelegramSettings> {
  const { data } = await api.put<TelegramSettings>('/settings/telegram', input);
  return data;
}

export interface TelegramReloadResult {
  ok: boolean;
  botUsername?: string;
  botName?: string;
  chatId: string;
  backupChatId: string;
  error?: string;
}

/** Telegram'ı yeniden başlatır: ayarları tazeler ve jetonu doğrular. */
export async function reloadTelegram(): Promise<TelegramReloadResult> {
  const { data } = await api.post<TelegramReloadResult>(
    '/notifications/telegram/reload',
  );
  return data;
}

/** Ayarlardaki sohbete (konu verilirse o konunun sohbetine) deneme mesajı gönderir. */
export async function testTelegram(topic?: TelegramTopic): Promise<{
  success: boolean;
  error?: string;
  chatId: string;
}> {
  const { data } = await api.post<{
    success: boolean;
    error?: string;
    chatId: string;
  }>('/notifications/telegram/test', undefined, { params: topic ? { topic } : undefined });
  return data;
}

// ── Klasör oluşturucu (runner) ──────────────────────────────────────────
/** Dükkânın klasör oluşturucusu: runner bu dükkânın anahtarıyla bağlanınca okur. */
export interface FolderSettings {
  shopName: string;
  enabled: boolean;
  /** Belirteçte kullanılan kod (yazılan ya da dükkân adından). */
  code: string;
  /** Yazılan kod; boş = dükkân adından. */
  customCode: string;
  materialSaleFolders: boolean;
  dayRoot: string;
}

export async function fetchFolderSettings(): Promise<FolderSettings> {
  const { data } = await api.get<FolderSettings>('/settings/folders');
  return data;
}

export async function updateFolderSettings(
  input: Partial<{ enabled: boolean; code: string; materialSaleFolders: boolean; dayRoot: string }>,
): Promise<FolderSettings> {
  const { data } = await api.put<FolderSettings>('/settings/folders', input);
  return data;
}

// ── Fiyatlandırma ───────────────────────────────────────────────────────
export interface PricingSettings {
  /** Perakende fiyatın üzerine eklenen genel kâr yüzdesi. */
  saleMarkupPercent: number;
  /** Başkasının malzemesi satılırken varsayılan komisyon yüzdesi. */
  consignmentCommissionPercent: number;
}

export async function fetchPricingSettings(): Promise<PricingSettings> {
  const { data } = await api.get<PricingSettings>('/settings/pricing');
  return data;
}

export async function updatePricingSettings(
  input: Partial<PricingSettings>,
): Promise<PricingSettings> {
  const { data } = await api.put<PricingSettings>('/settings/pricing', input);
  return data;
}

// ── Mali belgeler (KDV, vade) ───────────────────────────────────────────
export interface FinanceSettings {
  /** KDV açık mı? Kapalıyken bütün belgeler ve toplamlar eskisi gibidir. */
  vatEnabled: boolean;
  /** Kalemde oran verilmezse uygulanan KDV oranı (yüzde). */
  vatDefaultRate: number;
  vatPriceMode: 'excluded' | 'included';
  /** Müşteride ve belgede vade verilmezse varsayılan ödeme koşulu (gün). */
  defaultPaymentTermDays: number;
}

export async function fetchFinanceSettings(): Promise<FinanceSettings> {
  const { data } = await api.get<FinanceSettings>('/settings/finance');
  return data;
}

export async function updateFinanceSettings(input: Partial<FinanceSettings>): Promise<FinanceSettings> {
  const { data } = await api.put<FinanceSettings>('/settings/finance', input);
  return data;
}

/** total: ebat, adet, toplam · measure: ölçü ve toplam · full: ölçü × birim fiyat. */
export type DocDetail = 'total' | 'measure' | 'full';

export const DOC_DETAIL_LABELS: Record<DocDetail, string> = {
  total: 'Yalnız toplam',
  measure: 'Ölçü + toplam',
  full: 'Tam detay (birim fiyatlı)',
};

// ── Görünüm tercihleri ──────────────────────────────────────────────────
export interface DisplaySettings {
  /**
   * Cari ekstresinde "Geri al" düğmeleri görünsün mü? Varsayılan KAPALI —
   * ekran müşteriye gösterildiğinde yanlış anlaşılmasın diye.
   */
  showLedgerUndo: boolean;
  /** Ekstre, satış/iş özeti ve portalda ayrıntı (varsayılan: yalnız toplam). */
  statementDetail?: DocDetail;
  /** Müşteriye giden teklifte ayrıntı (varsayılan: tam). */
  quoteDetail?: DocDetail;
}

export async function fetchDisplaySettings(): Promise<DisplaySettings> {
  const { data } = await api.get<DisplaySettings>('/settings/display');
  return data;
}

export async function updateDisplaySettings(
  input: Partial<DisplaySettings>,
): Promise<DisplaySettings> {
  const { data } = await api.put<DisplaySettings>('/settings/display', input);
  return data;
}

// ── Corel entegrasyonu ──────────────────────────────────────────────────
/**
 * CorelDRAW eklentisinin (ac2f pack) anahtarı. Eklenti müşteri ve stok
 * listesini bu anahtarla okur; boşken entegrasyon kapalıdır.
 */
export interface CorelIntegration {
  enabled: boolean;
  apiKey: string;
}

export async function fetchCorelIntegration(): Promise<CorelIntegration> {
  const { data } = await api.get<CorelIntegration>('/settings/corel');
  return data;
}

/** Yeni anahtar üretir; eski anahtar o anda geçersiz olur. */
export async function rotateCorelKey(): Promise<CorelIntegration> {
  const { data } = await api.post<CorelIntegration>('/settings/corel/rotate');
  return data;
}

/** Anahtarı siler, entegrasyonu kapatır. */
export async function disableCorelIntegration(): Promise<CorelIntegration> {
  const { data } = await api.delete<CorelIntegration>('/settings/corel');
  return data;
}

// ── İşleme / hizmet fiyatlandırması (m², metre, süre, adet) ─────────────
/**
 * İşleme kaleminin birim ücretleri: m², metre, süre (saatlik ücret + asgari
 * süre) ve adet. Makine hızları ve asgari alan yalnız Corel özelliği açık
 * işletmeye gelir (aksi hâlde alan hiç yoktur).
 */
export interface CutPricing {
  /** Saatlik ücret (süreyle fiyat). */
  hourlyRate: number;
  /** İş en az bu kadar dakikadan faturalanır. */
  minMinutes: number;
  /** m² ücreti (m² ile fiyat). */
  areaRate: number;
  /** Metre ücreti (metre ile fiyat). */
  meterRate: number;
  /** Adet ücreti (adetle fiyat). */
  pieceRate: number;
  currency: string;
  /** Asgari fiyatlandırma: m² / metre / adetle fiyatlanan kalem en az bu kadardan faturalanır. */
  minArea?: number;
  minMeters?: number;
  minPieces?: number;
  // ── Yalnız Corel özelliği açık işletmeye ──
  /** Kesim (ilerleme) hızı, mm/sn. */
  feedMmS?: number;
  /** Boşta gezme hızı, mm/sn. */
  rapidMmS?: number;
  /** Kontur başına dalma/kalkma süresi, sn. */
  plungeSec?: number;
  /** Paso derinliği (mm); 0 = tek paso. */
  passDepthMm?: number;
}

export async function fetchCutPricing(): Promise<CutPricing> {
  const { data } = await api.get<CutPricing>('/settings/cut-pricing');
  return data;
}

export async function updateCutPricing(
  input: Partial<Omit<CutPricing, 'currency'>>,
): Promise<CutPricing> {
  const { data } = await api.put<CutPricing>('/settings/cut-pricing', input);
  return data;
}

// ── Sabah özeti ─────────────────────────────────────────────────────────
export interface MorningSummarySettings {
  enabled: boolean;
  /** Gönderim zamanı (cron, Türkiye saati). */
  cron: string;
}

export async function fetchMorningSummary(): Promise<MorningSummarySettings> {
  const { data } = await api.get<MorningSummarySettings>('/settings/morning-summary');
  return data;
}

export async function updateMorningSummary(
  enabled: boolean,
): Promise<MorningSummarySettings> {
  const { data } = await api.put<MorningSummarySettings>('/settings/morning-summary', {
    enabled,
  });
  return data;
}

/** Bugünün özeti (göndermeden). */
export async function previewMorningSummary(): Promise<string> {
  const { data } = await api.get<{ text: string }>('/notifications/morning-summary');
  return data.text;
}

/** Özeti şimdi Telegram'a gönderir. */
export async function sendMorningSummary(): Promise<string> {
  const { data } = await api.post<{ text: string }>('/notifications/morning-summary/send');
  return data.text;
}

// ── Müşteri grupları ve sadakat ──
export interface CustomerPricingSettings {
  segmentDiscounts: Partial<Record<CustomerSegment, number>>;
  loyaltyTiers: LoyaltyTier[];
}

export async function fetchCustomerPricing(): Promise<CustomerPricingSettings> {
  const { data } = await api.get<CustomerPricingSettings>('/settings/customer-pricing');
  return data;
}

export async function updateCustomerPricing(input: Partial<CustomerPricingSettings>): Promise<CustomerPricingSettings> {
  const { data } = await api.put<CustomerPricingSettings>('/settings/customer-pricing', input);
  return data;
}
