import type { AppointmentStatus } from './entities/field-appointment.entity';

/** İşletme aşama tanımlamamışsa ilk okumada yazılan varsayılan sıra. */
export const DEFAULT_STAGES = ['Tasarım', 'Onay', 'Üretim', 'Montaj', 'Teslim'] as const;

export const MIN_STAGES = 2;
export const MAX_STAGES = 12;

/** Ek ve prova sınırları (iş/teklif başına). */
export const MAX_ATTACHMENTS_PER_PARENT = 20;
export const MAX_PROOFS_PER_PARENT = 30;

export interface StageInput {
  id?: string;
  name: string;
}

/** Aşama listesini temizler: kırpılmış, boşsuz, büyük/küçük harf duyarsız tekil adlar; sınırlar. */
export function normalizeStages(items: StageInput[]): { ok: true; items: StageInput[] } | { ok: false; reason: string } {
  const out: StageInput[] = [];
  const seen = new Set<string>();
  for (const it of items) {
    const name = String(it.name ?? '').replace(/\s+/g, ' ').trim();
    if (!name) return { ok: false, reason: 'Aşama adı boş olamaz.' };
    if (name.length > 40) return { ok: false, reason: 'Aşama adı en çok 40 karakter olabilir.' };
    const key = name.toLocaleLowerCase('tr');
    if (seen.has(key)) return { ok: false, reason: `"${name}" aşaması birden çok kez yazılmış.` };
    seen.add(key);
    out.push({ id: it.id, name });
  }
  if (out.length < MIN_STAGES) return { ok: false, reason: `En az ${MIN_STAGES} aşama gerekir.` };
  if (out.length > MAX_STAGES) return { ok: false, reason: `En çok ${MAX_STAGES} aşama tanımlanabilir.` };
  return { ok: true, items: out };
}

/** Sıradaki aşama: şu an hiçbiri yoksa ilki; sonda ise null. `ordered` konuma göre sıralı kimlikler. */
export function nextStageId(ordered: string[], currentId: string | null | undefined): string | null {
  if (!ordered.length) return null;
  if (!currentId) return ordered[0];
  const i = ordered.indexOf(currentId);
  if (i < 0) return ordered[0];
  return i + 1 < ordered.length ? ordered[i + 1] : null;
}

export interface Slot {
  id?: string;
  startsAt: Date;
  durationMinutes: number;
  assigneeIds: string[];
  status: AppointmentStatus;
}

const endOf = (s: { startsAt: Date; durationMinutes: number }) => s.startsAt.getTime() + s.durationMinutes * 60_000;

/**
 * Çakışma: aynı çalışan, zaman aralıkları kesişen iki iptal edilmemiş randevu. Bitiş ile başlangıcın
 * aynı dakika olması çakışma sayılmaz. Dönen: çakışan diğer randevu kimlikleri ve ortak çalışanlar.
 */
export function findConflicts(candidate: Slot, others: Slot[]): { id: string; userIds: string[] }[] {
  if (candidate.status === 'cancelled' || !candidate.assigneeIds.length) return [];
  const cs = candidate.startsAt.getTime();
  const ce = endOf(candidate);
  const out: { id: string; userIds: string[] }[] = [];
  for (const o of others) {
    if (!o.id || o.id === candidate.id || o.status === 'cancelled') continue;
    if (!(cs < endOf(o) && o.startsAt.getTime() < ce)) continue;
    const shared = o.assigneeIds.filter((u) => candidate.assigneeIds.includes(u));
    if (shared.length) out.push({ id: o.id, userIds: shared });
  }
  return out;
}

/** Bugünün sınırları ([başlangıç, bitiş)) verilen saat dilimi kayması (dakika) için; yerel gün hesabı. */
export function dayBounds(now: Date, tzOffsetMinutes: number): { from: Date; to: Date } {
  const local = new Date(now.getTime() + tzOffsetMinutes * 60_000);
  const startLocal = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const from = new Date(startLocal - tzOffsetMinutes * 60_000);
  return { from, to: new Date(from.getTime() + 24 * 3600_000) };
}
