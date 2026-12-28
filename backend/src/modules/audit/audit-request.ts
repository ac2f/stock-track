import { AsyncLocalStorage } from 'async_hooks';
import type { NextFunction, Request, Response } from 'express';

/**
 * Denetim kaydının "nereden/kim" bilgisi için isteği bağlam olarak taşır.
 * Servisler isteğe sahip değildir; IP, tarayıcı ve (guard'ın yazdığı) kullanıcı
 * buradan okunur. `explicit`: servis bu istekte kendi ayrıntılı kaydını yazdı →
 * genel (rotadan çıkarılan) kayıt tekrarlanmaz.
 */
export interface AuditRequestStore {
  req: Request;
  explicit: boolean;
  /** Genel kaydın açıklaması (ör. çıkarılan çalışanın adı; yalnız kimlik kimin olduğunu söylemez). */
  summary?: string;
}

const storage = new AsyncLocalStorage<AuditRequestStore>();

export function auditRequestMiddleware(req: Request, _res: Response, next: NextFunction): void {
  storage.run({ req, explicit: false }, () => next());
}

export const AuditRequest = {
  current(): AuditRequestStore | undefined {
    return storage.getStore();
  },
  /** Bu isteğin genel kaydına açıklama ekler. */
  describe(summary: string | null | undefined): void {
    const store = storage.getStore();
    if (store && summary) store.summary = summary;
  },
  /** İstek dışında (zamanlanmış görev, test) çalıştırır. */
  run<T>(store: AuditRequestStore, fn: () => T): T {
    return storage.run(store, fn);
  },
};

/** İstemci adresi (vekil güveni main.ts'teki `trust proxy` ayarıyla belirlenir). */
export function clientIp(): string | null {
  const ip = storage.getStore()?.req?.ip;
  return ip ? ip.slice(0, 64) : null;
}
