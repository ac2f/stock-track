import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { AuditRequest } from './audit-request';
import { auditFromRoute, memberRouteShopId } from './audit-route';
import { AuditService } from './audit.service';

const WRITE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Gürültü: kayıt tutulmayan yazma uçları (eşitleme, önbellek, oturum yenileme). */
const SKIP_ENTITY = /^(sync|cache|health|audit-logs)/;
/** Yalnız hesap yapan uçlar (strateji denemesi, teklif kaleminin fiyatı): hiçbir şey değişmez, geçmişi doldurmasın. */
const isStrategyCalc = (r: { entity: string; action: string }) =>
  r.entity === 'price-strategies/shared/preview' || (r.entity === 'price-strategies' && (r.action === 'test' || r.action === 'calculate'));
const SKIP_AUTH_ACTIONS = new Set(['refresh', 'logout']);

/**
 * Başarılı her yazma isteği için, servis kendi ayrıntılı kaydını yazmadıysa
 * rotadan çıkarılan genel bir kayıt yazar (kim, ne, hangi gövdeyle). Böylece
 * ayrıca eklenmemiş uçlar da (ayar, fiyat, izin, satış/tahsilat/gider silme ...)
 * iz bırakır. Başarısız istek kaydolmaz; oturumsuz (herkese açık) uçlar da değil.
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly audit: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const http = context.switchToHttp();
    const req = http.getRequest<Request & { user?: { id: string } }>();
    if (!WRITE.has(req.method)) return next.handle();

    return next.handle().pipe(
      tap((body) => {
        const store = AuditRequest.current();
        if (store?.explicit || !req.user) return;
        const routePath: string = (req.route as { path?: string } | undefined)?.path ?? req.path;
        const r = auditFromRoute(req.method, routePath, req.params as Record<string, string>);
        if (isStrategyCalc(r)) return;
        if (SKIP_ENTITY.test(r.entity) || (r.entity === 'auth' && SKIP_AUTH_ACTIONS.has(r.action))) return;
        const status = http.getResponse<Response>().statusCode;
        void this.audit.record({
          action: r.action,
          entity: r.entity,
          // Oluşturma isteğinde kimlik rotada yoktur; yanıttaki yeni kaydın kimliği kullanılır.
          entityId: r.entityId ?? createdId(body),
          changes: r.parent ? { parent: r.parent, body: req.body as unknown } : (req.body as unknown),
          shopId: memberRouteShopId(r),
          summary: store?.summary,
          http: { method: req.method, path: req.originalUrl.split('?')[0], status },
          explicit: false,
        });
      }),
    );
  }
}

function createdId(body: unknown): string | null {
  // Yanıt zarfı (TransformInterceptor) dışarıda olabilir: { data: { id } } ya da doğrudan { id }.
  const b = body as { id?: unknown; data?: { id?: unknown } } | null | undefined;
  const id = b?.id ?? b?.data?.id;
  return typeof id === 'string' && id.length <= 64 ? id : null;
}
