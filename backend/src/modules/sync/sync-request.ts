import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { json, type NextFunction, type Request, type Response } from 'express';
import { ShopContext } from '../../common/shop/shop-context';
import { ShopAccessGuard } from '../shops/shop-access.guard';
import { PRIMARY_ONLY_KEY, SYNC_JOURNAL_KEY, SYNC_SKIP_KEY } from './sync.decorators';
import { isReplaySecret, REPLAY_HEADER } from './sync-replay.secret';

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Eşitleme isteklerinin gövde sınırı: yüzlerce işlemlik paket tek seferde gelebilir. */
export const SYNC_BODY_LIMIT = '25mb';

/** İç yeniden oynatma isteğinin gövdesi: işlemin asıl gövdesi ve üst bilgisi. */
export interface ReplayBody {
  meta: ReplayMeta;
  body: unknown;
}

export interface ReplayMeta {
  replicaId: string;
  actor: 'user' | 'corel';
  occurredAt?: string;
  clientIds?: { table: string; id: string }[];
  docNos?: Record<string, string>;
}

/**
 * Merkezde iç yeniden oynatma isteğini tanır (gizli başlık doğruysa) ve
 * isteğin bağlamına yazar: kimlikler, belge numaraları, asıl zaman.
 * shopContextMiddleware'den SONRA çalışır.
 */
export function syncReplayMiddleware(secret: string) {
  const parse = json({ limit: SYNC_BODY_LIMIT });
  return (req: Request, res: Response, next: NextFunction): void => {
    const header = req.headers[REPLAY_HEADER];
    const candidate = Array.isArray(header) ? header[0] : header;
    if (!candidate || !isReplaySecret(candidate, secret)) return next();
    // Gövde burada çözülür (genel çözümleyici çözülmüş gövdeyi atlar) ve asıl işlemin gövdesiyle değiştirilir.
    parse(req, res, (err?: unknown) => {
      if (err) return next(err);
      const { meta, body } = (req.body ?? {}) as Partial<ReplayBody>;
      req.body = body ?? {};
      const store = ShopContext.current();
      if (meta && store) store.sync = replayState(meta);
      next();
    });
  };
}

function replayState(meta: ReplayMeta): NonNullable<NonNullable<ReturnType<typeof ShopContext.current>>['sync']> {
  const clientIds: Record<string, string[]> = {};
  for (const { table, id } of meta.clientIds ?? []) {
    if (typeof table !== 'string' || !ShopContext.isUuid(id)) continue;
    (clientIds[table] ??= []).push(id);
  }
  const at = meta.occurredAt ? new Date(meta.occurredAt) : undefined;
  return {
    replay: {
      replicaId: String(meta.replicaId ?? ''),
      actor: meta.actor === 'corel' ? 'corel' : 'user',
      occurredAt: at && !Number.isNaN(at.getTime()) ? at : undefined,
      clientIds,
      docNos: meta.docNos && typeof meta.docNos === 'object' ? meta.docNos : {},
    },
    capture: { inserted: [], docNos: {} },
  };
}

export interface SyncRouteInfo {
  write: boolean;
  skip: boolean;
  journal: boolean;
  primaryOnly: boolean;
  /** Dükkân alanına yazan bir uç mu (giden kutusuna yazılır). */
  shopWrite: boolean;
  /** Dükkân/izin tanımı olmayan (oturum, ekip, kullanıcı, yedek ...) yazma ucu. */
  noShopWrite: boolean;
}

/** Bir rotanın eşitlemedeki yeri (yalnız-merkez mi, giden kutusuna mı). */
export function syncRouteInfo(reflector: Reflector, context: ExecutionContext, method: string): SyncRouteInfo {
  const targets = [context.getHandler(), context.getClass()];
  const write = WRITE_METHODS.has(method);
  const skip = !!reflector.getAllAndOverride<boolean>(SYNC_SKIP_KEY, targets);
  const journal = !!reflector.getAllAndOverride<boolean>(SYNC_JOURNAL_KEY, targets);
  const primaryOnly = !!reflector.getAllAndOverride<boolean>(PRIMARY_ONLY_KEY, targets);
  let required: ReturnType<typeof ShopAccessGuard.required> | undefined;
  try {
    required = ShopAccessGuard.required(reflector, context, method);
  } catch {
    required = undefined; // yetki tanımı yok → guard zaten reddeder
  }
  const shopWrite = write && !!required && (required.level === 'write' || !required.module);
  return {
    write,
    skip,
    journal,
    primaryOnly,
    shopWrite,
    noShopWrite: write && required === null,
  };
}

/** Yerel sunucuda bu istek giden kutusuna yazılır mı? */
export function shouldJournal(info: SyncRouteInfo): boolean {
  if (!info.write || info.skip || info.primaryOnly) return false;
  return info.journal || info.shopWrite;
}

/** Yerel sunucuda bu istek reddedilir mi (yalnız merkezde yapılır)? */
export function rejectOnReplica(info: SyncRouteInfo): boolean {
  if (info.primaryOnly) return true;
  if (!info.write || info.skip || info.journal) return false;
  return info.noShopWrite;
}
