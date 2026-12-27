import type { EntityManager } from 'typeorm';

/**
 * Toplu içe aktarmada kullanım limiti denetimi için TEK arayüz noktası.
 *
 * Stok/cari/bekleyen teklif limitleri ayrı bir pakette ekleniyor (LimitsService). O paket birleşince
 * `LimitsService.assertCanAdd(shopId, kind, count)` bu belirteçle sağlanır:
 *
 *   { provide: IMPORT_LIMIT_HOOK, useExisting: LimitsService }   // StockModule.providers
 *
 * Bağlanana kadar kanca yoktur ve denetim atlanır. `count` içe aktarmanın EKLEYECEĞİ yeni kayıt sayısıdır
 * (güncellenen/atlanan satırlar sayılmaz); limit aşılacaksa kanca HTTP hatası fırlatır ve hiçbir şey yazılmaz.
 */
export const IMPORT_LIMIT_HOOK = Symbol('IMPORT_LIMIT_HOOK');

export type ImportLimitKind = 'plates' | 'customers' | 'suppliers';

export interface ImportLimitHook {
  /** `manager` (yazma işleminin yöneticisi) verilirse işletme kilitlenir: aynı anda iki aktarım sınırı aşamaz. */
  assertCanAdd(shopId: string, kind: ImportLimitKind, count: number, manager?: EntityManager): Promise<void>;
}
