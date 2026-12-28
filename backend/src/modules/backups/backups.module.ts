import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { SettingsModule } from '../settings/settings.module';
import { BackupsController } from './backups.controller';
import { BackupsService } from './backups.service';
import { FileKeeperService } from './file-keeper.service';
import { BackupScheduler } from './backup.scheduler';
import { BackupCryptoService } from './backup-crypto.service';
import { TelegramBackupService } from './telegram-backup.service';
import { TelegramBackupScheduler } from './telegram-backup.scheduler';

/**
 * Veritabanı yedekleme/geri yükleme. Elle indirme/geri yükleme uçları (owner) +
 * zamanlı otomatik disk yedeği + saatlik şifreli yedeğin Telegram'a gönderimi
 * (aynı gün tek mesaj, sabitlenir) + sahibe bildirim (bildirim geçmişinde görünür).
 */
@Module({
  // SettingsModule: Telegram jetonu/sohbeti gönderim anında ayarlardan okunur.
  imports: [NotificationsModule, SettingsModule],
  controllers: [BackupsController],
  providers: [
    FileKeeperService,
    BackupsService,
    BackupScheduler,
    BackupCryptoService,
    TelegramBackupService,
    TelegramBackupScheduler,
  ],
  // Telegram arayüzü "yedeği gönder" düğmesi için kullanır.
  exports: [BackupsService, TelegramBackupService],
})
export class BackupsModule {}
