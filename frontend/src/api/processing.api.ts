import { api } from './client';
import type {
  Paginated,
  ProcessingJob,
  ProcessingQueueGroup,
  ProcessingStatus,
} from '../types';

export interface QueueFilters {
  machineId?: string;
  categoryId?: string;
  customerId?: string;
  search?: string;
}

export async function fetchQueue(
  filters: QueueFilters = {},
): Promise<ProcessingQueueGroup[]> {
  const params: Record<string, string> = {};
  if (filters.machineId) params.machineId = filters.machineId;
  if (filters.categoryId) params.categoryId = filters.categoryId;
  if (filters.customerId) params.customerId = filters.customerId;
  if (filters.search) params.search = filters.search;
  const { data } = await api.get<ProcessingQueueGroup[]>('/processing/queue', {
    params: Object.keys(params).length ? params : undefined,
  });
  return data;
}

/** Kuyruktaki (bekleyen/işlenen) iş sayısı — menü rozeti için hafif uç. */
/** 11 Kuyruk sırasını kaydet (sürükle-bırak): işler bu sırayla dizilir. */
export async function reorderQueue(ids: string[]): Promise<{ updated: number }> {
  const { data } = await api.patch<{ updated: number }>('/processing/queue/order', { ids });
  return data;
}

export async function fetchQueueCount(): Promise<{ count: number }> {
  const { data } = await api.get<{ count: number }>('/processing/queue/count');
  return data;
}

/** Kuyruktaki işlerin plaka kimlikleri (teklif formundaki "kuyrukta" uyarısı). */
export async function fetchQueuePlateIds(): Promise<string[]> {
  const { data } = await api.get<string[]>('/processing/queue/plate-ids');
  return data;
}

export type MinutesSource = 'manual' | 'iyicam' | 'billed' | 'area';

/** Makinenin önündeki iş (yalnız günlük saati yazılmış makineler). */
export interface MachineLoad {
  machineId: string;
  machineName: string;
  minutes: number;
  unknownJobs: number;
  finishDay: string | null;
  jobs: { id: string; minutes: number | null; source: MinutesSource | null; finishDay: string }[];
}

export async function fetchMachineLoad(): Promise<MachineLoad[]> {
  return (await api.get<MachineLoad[]>('/processing/machine-load')).data;
}

export interface ProcessingHistoryFilters {
  status?: ProcessingStatus;
  from?: string;
  to?: string;
  // Geçmişte ürün bulmayı kolaylaştıran süzgeçler: sahip (müşteri), malzeme
  // türü (kategori) ve serbest metin (plaka adı / müşteri adı).
  customerId?: string;
  categoryId?: string;
  search?: string;
  page?: number;
  limit?: number;
}

/** Geçmiş üretim işleri (tarih aralığı + durum ile). */
export async function fetchProcessingHistory(
  filters: ProcessingHistoryFilters,
): Promise<Paginated<ProcessingJob>> {
  const { data } = await api.get<Paginated<ProcessingJob>>('/processing', {
    params: filters,
  });
  return data;
}

/** Tek iş (iş föyü / telefondan başla-bitir). */
export async function fetchProcessingJob(id: string): Promise<ProcessingJob & { machine?: { name: string } | null }> {
  const { data } = await api.get<ProcessingJob & { machine?: { name: string } | null }>(`/processing/${id}`);
  return data;
}

export interface CompleteOptions {
  finalAmount?: number;
  /** Fire/kalan parça: kesimden artan parçanın ebadı (mm). İkisi de verilirse
   * kesik plaka olarak stoğa eklenir (sahiplik korunur). */
  offcutWidthMm?: number;
  offcutHeightMm?: number;
  /** "Tamamla" öncesi kullanıcının seçtiği işlenme/tamamlanma tarihleri (ops.). */
  processedAt?: string;
  completedAt?: string;
  /** Toplu işlemde kalem başına bildirim çıkmasın (özet tek bildirimdir). */
  silent?: boolean;
}

export async function setProcessingStatus(
  id: string,
  status: ProcessingStatus,
  opts: CompleteOptions = {},
): Promise<ProcessingJob> {
  const { data } = await api.patch<ProcessingJob>(`/processing/${id}/status`, {
    status,
    ...(opts.finalAmount != null ? { finalAmount: opts.finalAmount } : {}),
    ...(opts.offcutWidthMm != null ? { offcutWidthMm: opts.offcutWidthMm } : {}),
    ...(opts.offcutHeightMm != null
      ? { offcutHeightMm: opts.offcutHeightMm }
      : {}),
    ...(opts.processedAt ? { processedAt: opts.processedAt } : {}),
    ...(opts.completedAt ? { completedAt: opts.completedAt } : {}),
  }, { silent: opts.silent });
  return data;
}

export interface UpdateProcessingJobInput {
  processedAt?: string;
  completedAt?: string;
  /** Söz verilen gün; null günü kaldırır. */
  promisedDate?: string | null;
  note?: string;
  /** Tahmini süre (dakika); null elle yazılanı kaldırır. */
  estimatedMinutes?: number | null;
}

/** Tamamlanmış/var olan işin tarihlerini ve notunu düzenler. */
export async function updateProcessingJob(
  id: string,
  input: UpdateProcessingJobInput,
): Promise<ProcessingJob> {
  const { data } = await api.patch<ProcessingJob>(`/processing/${id}`, input);
  return data;
}

export interface BulkUpdateProcessingInput {
  ids: string[];
  processedAt?: string;
  completedAt?: string;
  /** Tamamlanma tarihi her işin işlenme gününe eşitlensin. */
  sameDay?: boolean;
  note?: string;
}

export interface BulkUpdateProcessingResult {
  updated: number;
  failed: { id: string; reason: string }[];
}

/** Seçilen işlerin tarihlerini/notunu tek seferde düzenler (tutar ve stok değişmez). */
export async function bulkUpdateProcessingJobs(
  input: BulkUpdateProcessingInput,
): Promise<BulkUpdateProcessingResult> {
  const { data } = await api.patch<BulkUpdateProcessingResult>('/processing/bulk', input);
  return data;
}

/** Geçmiş işi sil: stoğu iade eder + cari hareketini ekstreden düşer. */
export async function deleteProcessingJob(id: string): Promise<void> {
  await api.delete(`/processing/${id}`);
}

// ── Tekrarlayan işler ──
export interface RecurringJob {
  id: string;
  customerId: string;
  customer?: { name: string };
  title: string;
  serviceTypeId?: string | null;
  billingUnit: string;
  quantity: number;
  unitPrice: number;
  period: 'week' | 'month';
  every: number;
  nextRunOn: string;
  lastRunOn?: string | null;
  active: boolean;
  note?: string | null;
}

export type RecurringJobInput = Pick<RecurringJob, 'customerId' | 'title' | 'unitPrice' | 'period' | 'nextRunOn'> &
  Partial<Pick<RecurringJob, 'quantity' | 'every' | 'active' | 'note' | 'billingUnit'>>;

export async function fetchRecurringJobs(): Promise<RecurringJob[]> {
  const { data } = await api.get<RecurringJob[]>('/recurring-jobs');
  return data;
}

export async function createRecurringJob(input: RecurringJobInput): Promise<RecurringJob> {
  const { data } = await api.post<RecurringJob>('/recurring-jobs', input);
  return data;
}

export async function updateRecurringJob(id: string, input: Partial<RecurringJobInput>): Promise<RecurringJob> {
  const { data } = await api.patch<RecurringJob>(`/recurring-jobs/${id}`, input);
  return data;
}

export async function deleteRecurringJob(id: string): Promise<void> {
  await api.delete(`/recurring-jobs/${id}`);
}

export async function runRecurringJob(id: string, nextRunOn: string): Promise<{ jobId: string; nextRunOn: string }> {
  const { data } = await api.post<{ jobId: string; nextRunOn: string }>(`/recurring-jobs/${id}/run`, { nextRunOn });
  return data;
}
