import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { QueryFailedError } from 'typeorm';
import { errorReporter } from '../errors/error-reporter';
import { ShopContext } from '../shop/shop-context';

/**
 * Veritabanı kısıt ihlalleri istemcinin düzeltebileceği hatalardır (ör. aynı
 * kodla ikinci depo); 500 değil 409 döner. Çevrimdışı kuyruk 5xx'i "sunucu
 * sorunu, sonra yeniden dene" sayar — kısıt ihlali sonsuza dek denenmesin.
 */
const CONSTRAINT_MESSAGES: Record<string, string> = {
  '23505': 'Bu kayıt zaten var (aynı ad/kod kullanılıyor).',
  '23503': 'Kayıt, bağlı olduğu ya da ona bağlı başka bir kayıt yüzünden işlenemedi.',
};

/**
 * Veritabanının yazamadığı değer: istemcinin düzeltebileceği girdi, 400. 500 dönseydi çevrimdışı kuyruk kaydı
 * sonsuza dek yeniden denerdi ve kullanıcı neyi düzelteceğini bilemezdi.
 */
const BAD_TEXT = 'Girilen metin kaydedilemiyor (geçersiz karakter ya da biçim).';
const BAD_VALUE_MESSAGES: Record<string, string> = {
  '22P05': BAD_TEXT,
  '22021': BAD_TEXT,
  '22P02': BAD_TEXT,
  '22001': 'Girilen metin çok uzun; kısaltıp yeniden deneyin.',
  '22003': 'Girilen sayı çok büyük. Tutarı ve miktarı kontrol edin.',
  '22007': 'Girilen tarih geçersiz.',
  '22008': 'Girilen tarih geçersiz.',
};

/**
 * Veritabanına ulaşılamıyor (kapalı, yeniden başlıyor, bağlantı koptu). 503
 * döner: arayüz bunu "sunucu geçici olarak yok" sayar ve işlemleri cihazda
 * biriktirir; sağlık ucu tekrar 200 olunca eşzamanlar.
 */
const DB_DOWN_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'ENOTFOUND',
  '57P01',
  '57P02',
  '57P03',
  '08000',
  '08001',
  '08003',
  '08004',
  '08006',
]);

export function isDatabaseDown(exception: unknown): boolean {
  const err = exception as { code?: string; driverError?: { code?: string }; message?: string };
  const code = err?.driverError?.code ?? err?.code;
  if (code && DB_DOWN_CODES.has(code)) return true;
  return /Connection terminated|connection timeout|Client has encountered a connection error/i.test(
    err?.message ?? '',
  );
}

/** Gövde sınırını aşan istek (gövde çözümleyicinin hatası): sunucu sorunu değil, gönderilen veri büyük. */
function isTooLarge(exception: unknown): boolean {
  return (exception as { type?: string } | null)?.type === 'entity.too.large';
}

function queryMessage(exception: unknown, messages: Record<string, string>): string | null {
  if (!(exception instanceof QueryFailedError)) return null;
  const code = (exception as QueryFailedError & { driverError?: { code?: string } }).driverError?.code;
  return code ? messages[code] ?? null : null;
}

/**
 * Tüm hataları tek ve tutarlı bir gövdeye dönüştüren global filtre.
 * İstemci her zaman aynı yapıyı alır; iç ayrıntılar sızdırılmaz.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const constraint = queryMessage(exception, CONSTRAINT_MESSAGES);
    const badValue = queryMessage(exception, BAD_VALUE_MESSAGES);
    const dbDown = !(exception instanceof HttpException) && isDatabaseDown(exception);
    const tooLarge = isTooLarge(exception);
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : constraint
          ? HttpStatus.CONFLICT
          : badValue
            ? HttpStatus.BAD_REQUEST
          : tooLarge
            ? HttpStatus.PAYLOAD_TOO_LARGE
          : dbDown
            ? HttpStatus.SERVICE_UNAVAILABLE
            : HttpStatus.INTERNAL_SERVER_ERROR;

    let message: string | string[] =
      constraint ??
      badValue ??
      (tooLarge
          ? 'Gönderilen veri çok büyük. Dosyayı ya da listeyi bölüp yeniden deneyin.'
        : dbDown
          ? 'Veritabanına şu an ulaşılamıyor.'
          : 'Beklenmeyen bir hata oluştu.');
    // Makinelerin okuduğu kısa hata kodu (ör. eşitlemede RESNAPSHOT).
    let code: string | undefined;
    // Makinenin/arayüzün okuduğu ek ayrıntı (ör. cihaz limitinde kapatılabilecek oturumlar).
    let details: unknown;
    if (exception instanceof HttpException) {
      const res = exception.getResponse();
      message =
        typeof res === 'string'
          ? res
          : ((res as Record<string, unknown>).message as string) ??
            exception.message;
      const c = typeof res === 'object' ? (res as Record<string, unknown>).code : undefined;
      if (typeof c === 'string' && /^[A-Z_]{2,40}$/.test(c)) code = c;
      const d = typeof res === 'object' ? (res as Record<string, unknown>).details : undefined;
      if (code && d && typeof d === 'object') details = d;
    }

    const requestId = (request as Request & { id?: string }).id;
    if (status >= HttpStatus.INTERNAL_SERVER_ERROR && !dbDown) {
      // Yapılandırılmış günlük + son hatalar + webhook (gövde/başlık/jeton yok; rota şablonu kimliksiz).
      const store = ShopContext.current();
      const err = exception as Error;
      errorReporter.report({
        source: 'server',
        name: err?.name,
        message: err?.message,
        stack: err?.stack,
        method: request.method,
        route: (request.route as { path?: string } | undefined)?.path
          ? `${request.baseUrl ?? ''}${(request.route as { path: string }).path}`
          : request.originalUrl ?? request.url,
        status,
        requestId,
        userId: store?.userId ?? (request as Request & { user?: { id?: string } }).user?.id,
        shopId: store?.shopId,
      });
    }

    response.status(status).json({
      success: false,
      statusCode: status,
      ...(code ? { code } : {}),
      ...(details ? { details } : {}),
      message,
      ...(requestId && status >= HttpStatus.INTERNAL_SERVER_ERROR ? { requestId } : {}),
      path: request.url,
      timestamp: new Date().toISOString(),
    });
  }
}
