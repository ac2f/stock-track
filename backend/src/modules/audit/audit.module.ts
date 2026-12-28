import { Global, Logger, MiddlewareConsumer, Module, NestModule, OnModuleInit } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { Cron } from '@nestjs/schedule';
import { InjectDataSource, TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { auditRequestMiddleware } from './audit-request';
import { AuditController } from './audit.controller';
import { AuditInterceptor } from './audit.interceptor';
import { AuditQueryService } from './audit-query.service';
import { archiveAuditLogs, purgeAuditArchives } from './audit-archive';
import { AuditArchive } from './audit-archive.entity';
import { AuditLog } from './audit-log.entity';
import { AuditService } from './audit.service';
import { installArchiveImmutability, installAuditImmutability, purgeAuditLogs } from './audit-immutability';

/** Denetim kayıtları iki yıl saklanır; ikinci yılı sıkıştırılmış arşivdedir (docs/UYUM.md). */
export const AUDIT_RETENTION_DAYS = 730;

/**
 * Denetim kaydı (docs/UYUM.md). Global: her modül `AuditService.record()` çağırabilir.
 * İstek bağlamı (IP, tarayıcı, kullanıcı) kendi ara katmanıyla taşınır; genel yazma
 * kaydı global bir interceptor'la tutulur, böylece main.ts'e dokunmak gerekmez.
 */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([AuditLog, AuditArchive])],
  controllers: [AuditController],
  providers: [AuditService, AuditQueryService, { provide: APP_INTERCEPTOR, useClass: AuditInterceptor }],
  exports: [AuditService],
})
export class AuditModule implements NestModule, OnModuleInit {
  private readonly logger = new Logger(AuditModule.name);

  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(auditRequestMiddleware).forRoutes('*');
  }

  async onModuleInit(): Promise<void> {
    try {
      await installAuditImmutability(this.ds);
      await installArchiveImmutability(this.ds);
    } catch (err) {
      this.logger.error(`audit_logs değiştirilemezlik tetikleyicisi kurulamadı: ${(err as Error).message}`);
    }
  }

  @Cron('30 3 * * *')
  async purge(): Promise<void> {
    try {
      const n = (await purgeAuditLogs(this.ds, AUDIT_RETENTION_DAYS)) + (await purgeAuditArchives(this.ds, AUDIT_RETENTION_DAYS));
      if (n) this.logger.log(`${n} eski denetim kaydı saklama süresi dolduğu için silindi.`);
    } catch (err) {
      this.logger.error(`Denetim kaydı temizliği başarısız: ${(err as Error).message}`);
    }
    try {
      const n = await archiveAuditLogs(this.ds);
      if (n) this.logger.log(`Bir yıldan eski ${n} denetim kaydı arşive taşındı.`);
    } catch (err) {
      this.logger.error(`Denetim kaydı arşivlenemedi: ${(err as Error).message}`);
    }
  }
}
