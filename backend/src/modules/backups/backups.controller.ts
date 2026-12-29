import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums/user-role.enum';
import { BackupsService } from './backups.service';
import { BackupCryptoService } from './backup-crypto.service';
import { TelegramBackupService } from './telegram-backup.service';
import { NoShop } from '../../common/shop/shop-access.decorator';

/** Arayüzden yüklenebilen en büyük yedek (nginx.conf'taki sınırla aynı); büyüğü sunucuda komutla yüklenir. */
const RESTORE_MAX_BYTES = 500 * 1024 * 1024;

/** FileInterceptor bellek-depolamalı dosya (varsayılan) — buffer'lı. */
interface UploadedBackupFile {
  buffer: Buffer;
  originalname: string;
  size: number;
}

@ApiTags('backups')
@ApiBearerAuth()
@Roles(UserRole.OWNER)
@NoShop()
@Controller({ path: 'backups', version: '1' })
export class BackupsController {
  constructor(
    private readonly backups: BackupsService,
    private readonly crypto: BackupCryptoService,
    private readonly telegramBackups: TelegramBackupService,
  ) {}

  /** Diskteki kalıcı (otomatik) yedeklerin listesi. */
  @Get()
  list() {
    return this.backups.list();
  }

  /** Yedek klasörünün disk kullanımı (bakım ekranı). */
  @Get('usage')
  usage() {
    return this.backups.usage();
  }

  /**
   * Eski yedek dosyalarını siler. `?keep=5` en yeni 5 dosyayı korur;
   * `?keep=0` klasörü tamamen boşaltır. Veritabanına dokunmaz.
   */
  @Delete()
  cleanup(@Query('keep') keep?: string) {
    // Boş ya da geçersiz sayı "hepsini sil" (0) sayılmaz.
    return this.backups.cleanup(/^\d+$/.test(keep ?? '') ? Number(keep) : 5);
  }

  /**
   * Şifreli yedeği ELLE alıp Telegram'a gönderir (aynı gün mesajını ilerletir).
   * Web arayüzündeki "Telegram'a gönder" düğmesi bunu çağırır.
   */
  @Post('telegram')
  sendToTelegram() {
    return this.telegramBackups.runAndSend('manual');
  }

  /** O güne ait Telegram yedek durumu (mesaj id, gün, yedek dökümü). */
  @Get('telegram/state')
  telegramState() {
    return this.telegramBackups.getState();
  }

  /**
   * Şifre çözme (private) anahtarı — web arayüzünde gösterilir. Bu anahtarla,
   * Telegram'a giden veya indirilen şifreli (.enc) yedekler çözülür.
   */
  @Get('decryption-key')
  async decryptionKey() {
    const [privateKeyPem, publicKeyFingerprint] = await Promise.all([
      this.crypto.getPrivateKeyPem(),
      this.crypto.getPublicKeyFingerprint(),
    ]);
    return { privateKeyPem, publicKeyFingerprint };
  }

  /** Anlık yedek üretir ve .sql dosyasını indirir. */
  @Get('download')
  async download(
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { stream, fileName, size } = await this.backups.createDownloadable();
    res.set({
      'Content-Type': 'application/sql',
      'Content-Disposition': `attachment; filename="${fileName}"`,
      'Content-Length': String(size),
    });
    return new StreamableFile(stream);
  }

  /**
   * Yüklenen yedeği geri yükler (TEHLİKELİ: mevcut veriyi üzerine yazar).
   * Düz `.sql`, sıkıştırılmış `.sql.gz` ve Telegram'dan gelen şifreli `.enc` dosyası kabul edilir.
   *
   * Şifreli dosyada anahtar sırası:
   *  1) İstekte `privateKeyPem` geldiyse onunla çözülür,
   *  2) gelmediyse ÖNCE sunucudaki geçerli şifre çözme anahtarı denenir,
   *  3) o da çözemezse `needsKey: true` ile hata döner → arayüz kullanıcıdan
   *     anahtarı ister (eski bir anahtarla şifrelenmiş yedekler için).
   *
   * Yalnızca owner; arayüzde çift onay istenir.
   */
  @Post('restore')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: RESTORE_MAX_BYTES, files: 1 } }))
  async restore(
    @UploadedFile() file?: UploadedBackupFile,
    @Body('privateKeyPem') privateKeyPem?: string,
  ): Promise<{ restored: true; decrypted: boolean; restartNeeded: boolean; missingFiles: number }> {
    if (!file?.buffer?.length) {
      throw new BadRequestException('Yedek dosyası (file) gerekli.');
    }

    let payload = file.buffer;
    const encrypted = this.crypto.isEnvelope(payload);
    if (encrypted) {
      const suppliedKey = privateKeyPem?.trim() || undefined;
      try {
        payload = await this.crypto.decryptEnvelope(payload, suppliedKey);
      } catch (err) {
        throw new BadRequestException({
          message: (err as Error).message,
          // Kullanıcı anahtarı zaten denendiyse tekrar sormanın anlamı yok;
          // yalnızca sunucunun anahtarı yetmediğinde anahtar iste.
          needsKey: !suppliedKey,
        });
      }
    }

    const { restartNeeded, missingFiles } = await this.backups.restore(payload);
    return { restored: true, decrypted: encrypted, restartNeeded, missingFiles };
  }
}
