import { Injectable, Logger, OnApplicationBootstrap, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import * as crypto from 'node:crypto';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { DataSource } from 'typeorm';
import { isReplicaRole } from '../sync/sync-role';
import { BackupConfig } from '../../config/configuration';

/**
 * Yedek şifreleme servisi (asimetrik zarf/hybrid şifreleme).
 *
 * Model (kullanıcı isteği): ŞİFRELEME anahtarı (public key) API'da bir dosyada
 * tutulur; ŞİFRE ÇÖZME anahtarı (private key) web arayüzünde gösterilir.
 *
 * Her yedek şu şekilde şifrelenir:
 *  1) rastgele 256-bit AES anahtarı üretilir, dosya AES-256-GCM ile şifrelenir,
 *  2) AES anahtarı RSA-OAEP(SHA-256) ile public key kullanılarak sarmalanır,
 *  3) sonuç, kendini tanımlayan bir JSON zarfı olarak (.enc) yazılır.
 *
 * Çözme yalnızca private key ile mümkündür (arayüzdeki "şifre çözme anahtarı").
 * Depodaki scripts/decrypt-backup.mjs bu zarfı çözer.
 *
 * Gizli anahtar iki yerde durur: yedek klasöründeki dosyada ve veritabanında (`system_settings.backup_keys`). Klasör kalıcı
 * bir birime bağlı değilse dosya güncellemede silinir; o zaman veritabanındaki kopyadan geri konur, yeni anahtar üretilmez.
 */
@Injectable()
export class BackupCryptoService implements OnApplicationBootstrap {
  private readonly logger = new Logger(BackupCryptoService.name);
  private readonly cfg: BackupConfig;
  private keysReady?: Promise<{ publicKeyPem: string; privateKeyPem: string }>;

  constructor(
    configService: ConfigService,
    @Optional() @InjectDataSource() private readonly ds?: DataSource,
  ) {
    this.cfg = configService.get<BackupConfig>('backup')!;
  }

  /** Anahtar ilk yedeği beklemeden hazırlanır ve kopyası alınır: güncelleme araya girerse kaybolmasın. */
  async onApplicationBootstrap(): Promise<void> {
    if (isReplicaRole()) return;
    await this.copyToDatabase().catch((err: Error) => this.logger.error(`Yedek anahtarı hazırlanamadı: ${err.message}`));
  }

  /** Veritabanındaki anahtarlar (eskiden yeniye). Eski sürümün şemasında sütun yoksa boş. */
  private async storedKeys(): Promise<string[]> {
    if (!this.ds) return [];
    const rows: { k: string }[] = await this.ds
      .query(`SELECT backup_keys AS k FROM system_settings WHERE deleted_at IS NULL ORDER BY created_at ASC LIMIT 1`)
      .catch((err: { code?: string }) => {
        if (err.code === '42703' || err.code === '42P01') return [];
        throw err; // okunamıyorken "anahtar yok" sayılıp yenisi üretilmesin
      });
    return rows[0]?.k?.match(/-----BEGIN PRIVATE KEY-----[\s\S]+?-----END PRIVATE KEY-----\n?/g) ?? [];
  }

  /** Geçerli anahtarı veritabanına da yazar (varsa dokunmaz; eskiler kalır). Kopya duruyorsa true. */
  async copyToDatabase(): Promise<boolean> {
    const { privateKeyPem } = await this.ensureKeys();
    if (!this.ds) return false;
    const key = `${privateKeyPem.trim()}\n`;
    await this.ds.query(
      `UPDATE system_settings SET backup_keys = backup_keys || $1
        WHERE id = (SELECT id FROM system_settings WHERE deleted_at IS NULL ORDER BY created_at ASC LIMIT 1) AND position($1 in backup_keys) = 0`,
      [key],
    );
    return (await this.storedKeys()).some((k) => k.trim() === key.trim());
  }

  private abs(p: string): string {
    return path.isAbsolute(p) ? p : path.join(process.cwd(), p);
  }

  /**
   * Anahtar çiftini hazırlar: gizli anahtar dosyası varsa okur, yoksa RSA-2048 üretip yazar.
   * public → publicKeyFile, private → privateKeyFile (0600). Bir kez çalışır.
   */
  private ensureKeys(): Promise<{ publicKeyPem: string; privateKeyPem: string }> {
    if (!this.keysReady) {
      this.keysReady = this.loadOrCreateKeys().catch((err) => {
        // Başarısızlıkta bir sonraki denemede tekrar üretmeyi mümkün kıl.
        this.keysReady = undefined;
        throw err;
      });
    }
    return this.keysReady;
  }

  private async loadOrCreateKeys(): Promise<{
    publicKeyPem: string;
    privateKeyPem: string;
  }> {
    const pubPath = this.abs(this.cfg.publicKeyFile);
    const privPath = this.abs(this.cfg.privateKeyFile);

    const existing = await fs.readFile(privPath, 'utf8').catch((err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') return null;
      throw err; // okunamayan anahtarın üzerine yazılmaz
    });
    if (existing != null) {
      // Şifreleme anahtarı gizli anahtardan türetilir: dosyası kaybolmuş ya da başka bir çifte ait
      // olsa da yedekler arayüzde gösterilen anahtarla açılır, eski yedeklerin anahtarı da korunur.
      let publicKeyPem: string;
      try {
        if (!existing.includes('PRIVATE KEY')) throw new Error('gizli anahtar değil');
        publicKeyPem = crypto.createPublicKey(existing).export({ type: 'spki', format: 'pem' }).toString();
      } catch {
        throw new Error(
          `Yedek anahtarı okunamıyor: ${privPath}. Eski yedekler bu anahtarla açıldığı için üzerine yazılmadı; dosyayı yedeğinden geri koyun ya da başka yere taşıyın.`,
        );
      }
      const onDisk = await fs.readFile(pubPath, 'utf8').catch(() => '');
      if (onDisk.trim() !== publicKeyPem.trim()) {
        await fs.writeFile(pubPath, publicKeyPem, { mode: 0o600 }).catch(() => undefined);
      }
      return { publicKeyPem, privateKeyPem: existing };
    }

    const kept = (await this.storedKeys()).pop();
    if (kept) {
      const publicKeyPem = crypto.createPublicKey(kept).export({ type: 'spki', format: 'pem' }).toString();
      await this.writeKeys(pubPath, publicKeyPem, privPath, kept);
      this.logger.warn('Yedek anahtarının dosyası yoktu; veritabanındaki kopyadan geri kondu. Yedek klasörünün kalıcı bir birime bağlı olduğunu denetleyin.');
      return { publicKeyPem, privateKeyPem: kept };
    }

    this.logger.log('Yedek anahtar çifti bulunamadı, yeni RSA-2048 çifti üretiliyor…');
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    await this.writeKeys(pubPath, publicKey, privPath, privateKey);
    this.logger.log(
      `Yedek anahtarları yazıldı: public=${pubPath}, private=${privPath}`,
    );
    return { publicKeyPem: publicKey, privateKeyPem: privateKey };
  }

  private async writeKeys(pubPath: string, publicKey: string, privPath: string, privateKey: string): Promise<void> {
    await fs.mkdir(path.dirname(pubPath), { recursive: true });
    await fs.mkdir(path.dirname(privPath), { recursive: true });
    await fs.writeFile(pubPath, publicKey, { mode: 0o600 });
    // Yarım yazılmış anahtar kalmasın: önce başka adla.
    await fs.writeFile(`${privPath}.partial`, privateKey, { mode: 0o600 });
    await fs.rename(`${privPath}.partial`, privPath);
  }

  /**
   * Bir dosyayı hibrit (RSA-OAEP + AES-256-GCM) şifreler; .enc zarf içeriğini
   * (Buffer) döner. Zarf JSON: { v, alg, key, iv, tag, data } (hepsi base64).
   */
  async encryptFile(inputPath: string): Promise<Buffer> {
    const { publicKeyPem } = await this.ensureKeys();
    const plaintext = await fs.readFile(inputPath);

    const aesKey = crypto.randomBytes(32);
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', aesKey, iv);
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const authTag = cipher.getAuthTag();

    const wrappedKey = crypto.publicEncrypt(
      {
        key: publicKeyPem,
        padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: 'sha256',
      },
      aesKey,
    );

    const envelope = {
      v: 1,
      alg: 'RSA-OAEP-256+AES-256-GCM',
      key: wrappedKey.toString('base64'),
      iv: iv.toString('base64'),
      tag: authTag.toString('base64'),
      data: ciphertext.toString('base64'),
    };
    return Buffer.from(JSON.stringify(envelope), 'utf8');
  }

  /**
   * Bir veri yığınının .enc zarfı olup olmadığını ucuzca anlar (JSON metni).
   * Düz .sql yedeklerinde dosyanın tamamını metne çevirmeden hızlıca eler.
   */
  isEnvelope(buffer: Buffer): boolean {
    const head = buffer.subarray(0, 64).toString('utf8').trimStart();
    if (!head.startsWith('{')) return false;
    return head.includes('"v"') || head.includes('"alg"');
  }

  /**
   * .enc zarfını çözer. `privateKeyPem` verilmezse sunucunun kendi şifre çözme
   * anahtarı kullanılır (arayüzdeki akış önce bunu dener, olmazsa kullanıcıdan
   * anahtarı ister). Yanlış/başka bir anahtarla çözüm denenirse anlaşılır bir
   * hata fırlatır.
   */
  async decryptEnvelope(
    buffer: Buffer,
    privateKeyPem?: string,
  ): Promise<Buffer> {
    let envelope: {
      v?: number;
      alg?: string;
      key?: string;
      iv?: string;
      tag?: string;
      data?: string;
    };
    try {
      envelope = JSON.parse(buffer.toString('utf8'));
    } catch {
      throw new Error('Şifreli yedek dosyası okunamadı (bozuk .enc zarfı).');
    }
    if (!envelope?.key || !envelope.iv || !envelope.tag || !envelope.data) {
      throw new Error('Şifreli yedek zarfı eksik alanlar içeriyor.');
    }

    // Anahtar verilmediyse geçerli olan, sonra veritabanında duran eskiler denenir (başka sunucudan gelen yedek gibi).
    const supplied = privateKeyPem?.trim();
    const keys = supplied
      ? [supplied]
      : [(await this.ensureKeys()).privateKeyPem, ...(await this.storedKeys().catch(() => [])).reverse()];
    if (!keys[0].includes('PRIVATE KEY')) {
      throw new Error(
        'Geçersiz şifre çözme anahtarı — "BEGIN PRIVATE KEY" ile başlayan PEM metnini yapıştırın.',
      );
    }

    let aesKey: Buffer | null = null;
    for (const key of keys) {
      try {
        aesKey = crypto.privateDecrypt(
          { key, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
          Buffer.from(envelope.key, 'base64'),
        );
        break;
      } catch {
        // Bu anahtar değil; sıradaki.
      }
    }
    if (!aesKey) {
      throw new Error(
        'Bu anahtar yedeği çözemedi (yedek başka bir anahtarla şifrelenmiş).',
      );
    }

    try {
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        aesKey,
        Buffer.from(envelope.iv, 'base64'),
      );
      decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
      return Buffer.concat([
        decipher.update(Buffer.from(envelope.data, 'base64')),
        decipher.final(),
      ]);
    } catch {
      throw new Error(
        'Yedek çözülemedi (dosya bozulmuş veya eksik indirilmiş olabilir).',
      );
    }
  }

  /** Web arayüzünde gösterilecek şifre çözme (private) anahtarı — PEM. */
  async getPrivateKeyPem(): Promise<string> {
    const { privateKeyPem } = await this.ensureKeys();
    return privateKeyPem;
  }

  /** Public (şifreleme) anahtarının parmak izi — arayüzde doğrulama için. */
  async getPublicKeyFingerprint(): Promise<string> {
    const { publicKeyPem } = await this.ensureKeys();
    const der = crypto.createPublicKey(publicKeyPem).export({
      type: 'spki',
      format: 'der',
    });
    const hash = crypto.createHash('sha256').update(der).digest('hex');
    // xx:xx:… biçiminde okunur parmak izi.
    return hash.match(/.{2}/g)!.join(':');
  }
}
