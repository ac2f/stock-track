import { api } from './client';
import type { MeasurementType, StrategyUsedInput } from '../types';

/** Fiyat stratejileri: işletmenin kendi fiyat hesaplama algoritmaları. Hesap sunucudadır (strategy-definition.ts). */

export type ManualInputType = 'number' | 'select' | 'bool';

export interface StrategyDefinition {
  days: number;
  constants: { name: string; value: number | null; unit?: string | null; note?: string | null }[];
  inputs: { name: string; type: ManualInputType; unit?: string | null; options?: string[]; default?: number | string | boolean | null; required: boolean }[];
  steps: { name: string; formula: string }[];
}

export interface PriceStrategy {
  id: string;
  code: string;
  name: string;
  description: string | null;
  definition: StrategyDefinition;
  revision: number;
  shared: boolean;
  copiedFromCode: string | null;
  updatedAt: string;
}

/** Sorulan girdi: strateji sahibinin tanımladığı ya da sistemde değeri bulunamayan. */
export interface AskedInput {
  key: string;
  name: string;
  label: string;
  unit: string | null;
  type: ManualInputType | 'text';
  options?: string[];
  default?: number | string | boolean | null;
  required: boolean;
  system: boolean;
}

export interface StrategyProblem {
  where: 'definition' | 'constant' | 'input' | 'step';
  index: number | null;
  message: string;
}

export type StrategyOutcome =
  | { ok: true; inputs: StrategyUsedInput[]; steps: { name: string; value: number }[]; price: number }
  | { ok: false; missing: AskedInput[]; message: string; inputs: StrategyUsedInput[]; steps: { name: string; value: number }[]; failedStep: number | null };

export type StrategyTest = { valid: false; problems: StrategyProblem[] } | { valid: true; asks: AskedInput[]; outcome: StrategyOutcome };

export interface UsableStrategy {
  id: string;
  code: string;
  name: string;
  description: string | null;
  days: number;
  inputs: AskedInput[];
}

export interface SharedStrategyPreview {
  code: string;
  name: string;
  description: string | null;
  constants: number;
  inputs: string[];
  steps: string[];
  own: boolean;
}

export type StrategyValues = Record<string, string | number | boolean | null>;

export interface StrategyLine {
  billingUnit?: MeasurementType;
  quantity?: number;
  widthMm?: number;
  heightMm?: number;
  lengthMeters?: number;
  durationMinutes?: number;
  plateId?: string;
  templateId?: string;
}

export interface StrategyInputBody {
  name: string;
  description: string | null;
  definition: StrategyDefinition;
}

const BASE = '/price-strategies';

export async function fetchPriceStrategies(): Promise<{ items: PriceStrategy[]; slots: { limit: number | null; used: number } }> {
  return (await api.get(BASE)).data;
}
export async function fetchUsableStrategies(): Promise<UsableStrategy[]> {
  return (await api.get(`${BASE}/usable`)).data;
}
export async function fetchStrategyVocabulary(): Promise<{ system: { key: string; name: string; label: string; unit: string | null; type: string }[]; materials: string[] }> {
  return (await api.get(`${BASE}/vocabulary`)).data;
}
export async function savePriceStrategy(body: StrategyInputBody, existing?: { id: string; revision: number }): Promise<PriceStrategy> {
  return existing ? (await api.patch(`${BASE}/${existing.id}`, { ...body, revision: existing.revision })).data : (await api.post(BASE, body)).data;
}
export async function deletePriceStrategy(id: string): Promise<void> {
  await api.delete(`${BASE}/${id}`);
}
export async function testPriceStrategy(definition: StrategyDefinition, values: StrategyValues): Promise<StrategyTest> {
  return (await api.post(`${BASE}/test`, { definition, values })).data;
}
export async function setStrategyShared(id: string, on: boolean): Promise<PriceStrategy> {
  return on ? (await api.post(`${BASE}/${id}/share`)).data : (await api.delete(`${BASE}/${id}/share`)).data;
}
export async function previewSharedStrategy(code: string): Promise<SharedStrategyPreview> {
  return (await api.post(`${BASE}/shared/preview`, { code })).data;
}
export async function copySharedStrategy(code: string): Promise<PriceStrategy> {
  return (await api.post(`${BASE}/shared/copy`, { code })).data;
}
export async function calculateStrategy(id: string, body: { customerId: string; line: StrategyLine; values: StrategyValues; currency?: string }): Promise<StrategyOutcome & { code: string; name: string }> {
  return (await api.post(`${BASE}/${id}/calculate`, body)).data;
}
