import { api } from './client';
import type { CustomerAging, DashboardSummary } from '../types';

export interface DashboardFilters {
  from?: string; // YYYY-MM-DD
  to?: string;
  currency?: string;
}

export async function fetchDashboard(
  filters: DashboardFilters = {},
): Promise<DashboardSummary> {
  const { data } = await api.get<DashboardSummary>('/reports/dashboard', {
    params: filters,
  });
  return data;
}

export async function fetchAging(currency?: string): Promise<CustomerAging[]> {
  const { data } = await api.get<CustomerAging[]>('/reports/aging', { params: { currency } });
  return data;
}

/** Dönüşen satış ve işlerin toplamı teklif tutarını aşan teklif. */
export interface OverBilledQuote {
  quoteId: string;
  quoteNo: string;
  customerId: string | null;
  customerName: string;
  day: string;
  currency: string;
  quoteTotal: number;
  billedTotal: number;
  difference: number;
  openJobs: number;
}

export async function fetchOverBilledQuotes(): Promise<OverBilledQuote[]> {
  const { data } = await api.get<OverBilledQuote[]>('/reports/over-billed-quotes');
  return data;
}

// ── Kâr analizi ──
export interface ProfitRow {
  key: string;
  name: string;
  revenue: number;
  cost: number;
  profit: number;
  unknownCostRevenue: number;
  /** Cariye yapılan indirim (yalnız müşteri dökümünde). */
  discount?: number;
}

export interface ProfitAnalysis {
  from: string;
  to: string;
  totals: {
    salesRevenue: number;
    processingRevenue: number;
    revenue: number;
    materialCost: number;
    grossProfit: number;
    grossMarginPct: number | null;
    expenses: number;
    /** Cariye yapılan indirimler; net kârdan düşülür. */
    discounts: number;
    netProfit: number;
    unknownCostRevenue: number;
  };
  byCustomer: ProfitRow[];
  byCategory: ProfitRow[];
}

export interface MachineEarningRow {
  /** null → makineye bağlanmamış kayıtlar. */
  machineId: string | null;
  name: string;
  quotes: number;
  processing: number;
  sales: number;
  materialCost: number;
  /** Alış maliyeti bilinmeyen satış; kazanca sayılmaz. */
  unknownCostRevenue: number;
  earning: number;
}

export interface MachineEarnings {
  from: string;
  to: string;
  machines: MachineEarningRow[];
  unassigned: MachineEarningRow | null;
  totals: Omit<MachineEarningRow, 'machineId' | 'name'>;
}

/** Makine kazancı: dönemde cariye yansıyan iş ve satışlar, bağlı oldukları makineye göre. */
export async function fetchMachineEarnings(range: { from?: string; to?: string; currency?: string }): Promise<MachineEarnings> {
  const { data } = await api.get<MachineEarnings>('/reports/machine-earnings', { params: range });
  return data;
}

export interface WasteTotals {
  removedM2: number;
  usedM2: number;
  offcutM2: number;
  wasteM2: number;
  wastePct: number | null;
  wasteCost: number;
  unknownCostM2: number;
  cuts: number;
}

export interface WasteRanking<T> {
  rows: T[];
  moreCount: number;
  moreM2: number;
}

export interface WasteReport {
  from: string;
  to: string;
  totals: WasteTotals;
  materials: WasteRanking<WasteTotals & { name: string }>;
  jobs: WasteRanking<WasteTotals & { kind: 'sale' | 'job'; refId: string; name: string; customerName: string | null; day: string }>;
}

/** Fire: dönemde kendi tabakalarınızdan düşen, kullanılan ve boşa giden m². Kâr hesabına karışmaz. */
export async function fetchWaste(range: { from?: string; to?: string }): Promise<WasteReport> {
  const { data } = await api.get<WasteReport>('/reports/waste', { params: range });
  return data;
}

/** Malzeme maliyeti düşülmüş kâr; müşteriye ve ürün türüne göre (`from`/`to` YYYY-MM-DD). */
export async function fetchProfitAnalysis(range: { from?: string; to?: string; currency?: string }): Promise<ProfitAnalysis> {
  const { data } = await api.get<ProfitAnalysis>('/reports/profit-analysis', { params: range });
  return data;
}

// ── Karşılaştırmalı rapor ──
export type ComparisonPeriod = 'week' | 'month' | 'year' | 'custom';

export interface ComparisonQuery {
  period: ComparisonPeriod;
  /** Gösterilecek hafta/ay/yılın bir günü; verilmezse bugün. */
  date?: string;
  from?: string;
  to?: string;
  currency?: string;
}

export interface PeriodFigures {
  revenue: number;
  salesRevenue: number;
  processingRevenue: number;
  materialCost: number;
  unknownCostRevenue: number;
  grossProfit: number;
  expenses: number;
  discounts: number;
  netProfit: number;
  payments: number;
  jobs: number;
  averageJob: number;
}

export interface ComparisonMetric {
  key: keyof PeriodFigures;
  label: string;
  kind: 'money' | 'count';
  lowerIsBetter: boolean;
  current: number;
  previous: number;
  diff: number;
  pct: number | null;
}

export interface MoverRow {
  key: string;
  name: string;
  current: number;
  previous: number;
  diff: number;
}

export interface TrendPoint extends PeriodFigures {
  from: string;
  to: string;
  /** Kısa ad (eksen): "Kas 26". */
  label: string;
  /** Uzun ad: "Kasım 2026". */
  title: string;
}

export interface ComparisonReport {
  /** Bütün tutarların birimi. */
  currency?: string;
  period: ComparisonPeriod;
  current: { from: string; to: string; label: string };
  previous: { from: string; to: string; label: string };
  partial: boolean;
  prevDate: string | null;
  nextDate: string | null;
  metrics: ComparisonMetric[];
  /** Alış maliyeti bilinmeyen satış: ciroda var, kârda yok. */
  unknownCost: { current: number; previous: number };
  trend: { unit: 'week' | 'month'; points: TrendPoint[]; total: PeriodFigures };
  movers: { customers: MoverRow[]; materials: MoverRow[]; processes: MoverRow[] };
}

export async function fetchComparison(query: ComparisonQuery): Promise<ComparisonReport> {
  const { data } = await api.get<ComparisonReport>('/reports/comparison', { params: query });
  return data;
}
