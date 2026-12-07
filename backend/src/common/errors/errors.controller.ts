import { Body, Controller, Delete, Get, HttpCode, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import type { Request } from 'express';
import { RateLimit } from '../cache/rate-limit';
import { Public } from '../decorators/public.decorator';
import { Roles } from '../decorators/roles.decorator';
import { UserRole } from '../enums/user-role.enum';
import { NoShop } from '../shop/shop-access.decorator';
import { SyncSkip } from '../../modules/sync/sync.decorators';
import { errorReporter } from './error-reporter';

export class ClientErrorDto {
  @IsString() @MaxLength(500) message: string;
  @IsOptional() @IsString() @MaxLength(4000) stack?: string;
  /** Sayfa yolu (sorgu/parça sunucuda atılır). */
  @IsOptional() @IsString() @MaxLength(300) url?: string;
  @IsIn(['boundary', 'onerror', 'unhandledrejection']) kind: 'boundary' | 'onerror' | 'unhandledrejection';
  @IsOptional() @IsString() @MaxLength(40) appVersion?: string;
}

/**
 * Tarayıcı hataları (ErrorBoundary, window.onerror, unhandledrejection). Oturumsuz da çağrılır (giriş ekranı hataları);
 * bu yüzden IP başına sıkı hız sınırı + boyut sınırı. Kişisel veri alınmaz: kullanıcı/işletme kimliği ve sorgu dizesi yok.
 */
@ApiTags('client-errors')
@Controller({ path: 'client-errors', version: '1' })
export class ClientErrorsController {
  @Public()
  @NoShop()
  @SyncSkip()
  @HttpCode(204)
  @RateLimit({ name: 'client-errors', by: 'ip', limit: 30, windowSeconds: 600, message: 'Çok fazla hata bildirimi gönderildi.' })
  @Post()
  report(@Body() dto: ClientErrorDto, @Req() req: Request): void {
    errorReporter.report({
      source: 'client',
      name: `Arayüz/${dto.kind}`,
      message: dto.message,
      stack: dto.stack,
      route: dto.url,
      method: 'GET',
      requestId: (req as Request & { id?: string }).id,
    });
  }
}

/** Son hatalar (yalnız sistem sahibi). Bellekte tutulur; sunucu yeniden başlayınca sıfırlanır. */
@ApiTags('platform')
@Roles(UserRole.OWNER)
@NoShop()
@Controller({ path: 'platform/errors', version: '1' })
export class ErrorsAdminController {
  @Get()
  list() {
    return errorReporter.list();
  }

  @SyncSkip()
  @Delete()
  @HttpCode(204)
  clear(): void {
    errorReporter.clear();
  }
}
