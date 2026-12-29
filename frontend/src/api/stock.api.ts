import { api } from './client';
import { downloadFile } from './documents.api';
import type { Paginated } from '../types';

/** Stok hareketi (hareket defteri satırı). Miktar işaretlidir: giriş +, çıkış −. */
export interface StockMovement {
  id: string;
  createdAt: string;
  plateId: string;
  plateName: string | null;
  sku: string | null;
  warehouseId: string;
  ownerCustomerId: string | null;
  type: MovementType;
  typeLabel: string;
  quantity: number;
  balanceAfter: number;
  unit: string | null;
  refType: string | null;
  refId: string | null;
  userId: string | null;
  note: string | null;
}

export type MovementType =
  | 'initial'
  | 'purchase'
  | 'sale'
  | 'processing'
  | 'transfer_in'
  | 'transfer_out'
  | 'ownership'
  | 'adjustment'
  | 'count'
  | 'return'
  | 'depletion';

export const MOVEMENT_LABELS: Record<MovementType, string> = {
  initial: 'İlk giriş',
  purchase: 'Alış',
  sale: 'Satış',
  processing: 'İşleme',
  transfer_in: 'İşletmeler arası giriş',
  transfer_out: 'İşletmeler arası çıkış',
  ownership: 'Sahiplik devri',
  adjustment: 'Düzeltme',
  count: 'Sayım farkı',
  return: 'İade / iptal',
  depletion: 'Tükenme',
};

export interface MovementFilters {
  plateId?: string;
  warehouseId?: string;
  type?: MovementType | '';
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

function qs(params: object): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params as Record<string, unknown>)) {
    if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
  }
  const s = q.toString();
  return s ? `?${s}` : '';
}

export async function fetchMovements(f: MovementFilters): Promise<Paginated<StockMovement>> {
  const { data } = await api.get<Paginated<StockMovement>>(`/stock/movements${qs(f)}`);
  return data;
}

/** Filtreli hareketleri CSV olarak indirir. */
export function downloadMovementsCsv(f: MovementFilters): Promise<void> {
  const { page: _p, limit: _l, ...rest } = f;
  return downloadFile(`/stock/movements/export${qs(rest)}`, 'stok-hareketleri.csv');
}

/* ---------------------------- Sayım ---------------------------- */

export type CountStatus = 'open' | 'approved' | 'cancelled';

export interface StockCountSummary {
  id: string;
  title: string;
  status: CountStatus;
  warehouseId: string | null;
  categoryId: string | null;
  note: string | null;
  createdAt: string;
  decidedAt: string | null;
  lineCount: number;
  countedCount: number;
  diffCount: number;
}

export interface CountLine {
  id: string;
  plateId: string;
  plateName: string | null;
  sku: string | null;
  unit: string | null;
  /** Tek tabaka: yalnız 1 (var) ya da 0 (yok) sayılır. */
  sheet?: boolean;
  warehouseId: string;
  expectedQty: number;
  countedQty: number | null;
  diff: number | null;
  appliedDelta: number | null;
  note: string | null;
}

export interface StockCountDetail extends Omit<StockCountSummary, 'lineCount' | 'countedCount' | 'diffCount'> {
  lines: CountLine[];
  /** Sayılanların izi; onayda geri gönderilir. */
  revision?: string;
}

export async function fetchCounts(): Promise<StockCountSummary[]> {
  const { data } = await api.get<StockCountSummary[]>('/stock/counts');
  return data;
}

export async function fetchCount(id: string): Promise<StockCountDetail> {
  const { data } = await api.get<StockCountDetail>(`/stock/counts/${id}`);
  return data;
}

export async function createCount(input: {
  title?: string;
  warehouseId?: string;
  categoryId?: string;
  note?: string;
}): Promise<{ id: string }> {
  const { data } = await api.post<{ id: string }>('/stock/counts', input);
  return data;
}

export async function saveCountLines(
  id: string,
  lines: { lineId: string; countedQty: number | null }[],
): Promise<void> {
  await api.put(`/stock/counts/${id}/lines`, { lines });
}

export async function approveCount(id: string, seen?: string): Promise<{ applied: number; unchanged: number; skipped: number }> {
  const { data } = await api.post<{ applied: number; unchanged: number; skipped: number }>(`/stock/counts/${id}/approve`, { seen });
  return data;
}

export async function cancelCount(id: string): Promise<void> {
  await api.post(`/stock/counts/${id}/cancel`);
}

/* ------------------------ Toplu içe aktarma ------------------------ */

export type ImportKind = 'materials' | 'customers' | 'suppliers';
export type ImportMode = 'skip' | 'update';
export type ImportRowStatus = 'new' | 'update' | 'skip' | 'error';

export interface ImportPreview {
  kind: ImportKind;
  mode: ImportMode;
  total: number;
  counts: Record<ImportRowStatus, number>;
  warnings: string[];
  unknownColumns: string[];
  rows: { row: number; status: ImportRowStatus; messages: string[]; label: string }[];
}

export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;

export function downloadImportTemplate(kind: ImportKind, format: 'xlsx' | 'csv'): Promise<void> {
  return downloadFile(`/stock/import/${kind}/template?format=${format}`, `sablon-${kind}.${format}`);
}

function form(file: File, mode: ImportMode): FormData {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('mode', mode);
  return fd;
}

export async function previewImport(kind: ImportKind, file: File, mode: ImportMode): Promise<ImportPreview> {
  const { data } = await api.post<ImportPreview>(`/stock/import/${kind}/preview`, form(file, mode));
  return data;
}

export async function applyImport(
  kind: ImportKind,
  file: File,
  mode: ImportMode,
): Promise<{ created: number; updated: number; skipped: number }> {
  const { data } = await api.post<{ created: number; updated: number; skipped: number }>(
    `/stock/import/${kind}/apply`,
    form(file, mode),
  );
  return data;
}

/* ---------------------- Kurulum sihirbazı ---------------------- */

export type SetupStepKey = 'business' | 'catalog' | 'stock' | 'team';

export interface SetupState {
  status: 'pending' | 'completed' | 'dismissed';
  /** Sunucunun kuralı (yönetici + hesap 14 günden yeni + bekliyor + bir daha gösterme yok). Arayüz aynı kuralı setup-rule.ts'te de uygular. */
  suggested: boolean;
  neverShow: boolean;
  shopCreatedAt: string | null;
  steps: { key: SetupStepKey; done: boolean; skipped: boolean }[];
  counts: { plates: number; customers: number };
}

export async function fetchSetup(): Promise<SetupState> {
  const { data } = await api.get<SetupState>('/shop-setup');
  return data;
}

export async function markSetupStep(step: SetupStepKey, action: 'done' | 'skip'): Promise<SetupState> {
  const { data } = await api.post<SetupState>(`/shop-setup/steps/${step}`, { action });
  return data;
}

export async function finishSetup(never = false): Promise<SetupState> {
  const { data } = await api.post<SetupState>('/shop-setup/finish', { never });
  return data;
}

export async function dismissSetup(never = false): Promise<SetupState> {
  const { data } = await api.post<SetupState>('/shop-setup/dismiss', { never });
  return data;
}

export async function reopenSetup(): Promise<SetupState> {
  const { data } = await api.post<SetupState>('/shop-setup/reopen');
  return data;
}

/** Müşterinin sizdeki malından kalan; eş tabakalar tek satırdır (`plateIds`). */
export interface OwnerStock {
  plateIds: string[];
  name: string;
  isSheet: boolean;
  unit: string;
  widthMm: number;
  heightMm: number;
  quantity: number;
}

/** Müşteri malının bir hareketi: geldi, işte kullanıldı, satıldı … (tutar yok). */
export interface OwnerEntry {
  plateIds: string[];
  name: string;
  at: string;
  day: string | null;
  type: MovementType;
  label: string;
  refId: string | null;
  isSheet: boolean;
  unit: string;
  quantity: number;
  cutWidthMm: number;
  cutHeightMm: number;
  leftQuantity: number;
  leftWidthMm: number;
  leftHeightMm: number;
  jobName: string | null;
  quoteNo: string | null;
  forCustomer: string | null;
}

export interface OwnerMaterials {
  remaining: OwnerStock[];
  entries: OwnerEntry[];
}

export async function fetchOwnerMaterials(customerId: string): Promise<OwnerMaterials> {
  const { data } = await api.get<OwnerMaterials>(`/stock/owners/${customerId}/materials`);
  return data;
}

// ── Stok geçmişi ──
export type HistoryKind = 'in' | 'cut' | 'sold';

/** Geçmişin bir satırı (backend: stock/stock-history.service.ts). */
export interface StockHistoryRow {
  id: string;
  kind: HistoryKind | 'other';
  day: string;
  at: string;
  plateId: string;
  name: string;
  label: string;
  quantity: number;
  unit: string | null;
  widthMm: number | null;
  heightMm: number | null;
  lengthM: number | null;
  customer: string | null;
  quoteNo: string | null;
  supplier: string | null;
  by: string | null;
  note: string | null;
  refType: string | null;
  refId: string | null;
  removed: { quantity: number; by: string | null; at: string } | null;
  removable: boolean;
}

export interface HistoryFilters {
  kind?: HistoryKind | '';
  search?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export async function fetchStockHistory(f: HistoryFilters): Promise<Paginated<StockHistoryRow>> {
  const { data } = await api.get<Paginated<StockHistoryRow>>(`/stock/history${qs(f)}`);
  return data;
}

export interface EntryRemovalPreview {
  name: string;
  unit: 'sheet' | 'length' | 'piece';
  quantity: number;
  returnable: number;
  used: string[];
  purchase: boolean;
}

export async function fetchEntryRemoval(id: string): Promise<EntryRemovalPreview> {
  const { data } = await api.get<EntryRemovalPreview>(`/stock/entries/${id}/removal`);
  return data;
}

export async function removeStockEntry(id: string, expected: number): Promise<{ removed: number }> {
  const { data } = await api.post<{ removed: number }>(`/stock/entries/${id}/removal`, { expected });
  return data;
}
