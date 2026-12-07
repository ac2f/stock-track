import { Injectable, Logger } from '@nestjs/common';
import { createPrivateKey, createPublicKey, KeyObject } from 'crypto';
import { existsSync, readFileSync, statSync } from 'fs';

/**
 * Lisans İMZALAMA anahtarı (Ed25519 özel anahtar). Sunucuda `LICENSE_SIGNING_KEY` ile verilir: PEM metni (PKCS#8),
 * base64 (PKCS#8 DER) ya da PEM dosyasının yolu. Yoksa panel "imzalama anahtarı yapılandırılmamış" der ve lisans
 * ÜRETİLMEZ (imzasız kayıt tutulmaz).
 *
 * Gizlilik: özel anahtar yalnız bu sınıfın özel alanında KeyObject olarak durur. Hiçbir yanıta, günlüğe, denetim
 * kaydına ya da veritabanına girmez; hata iletileri anahtar içeriği taşımaz. Yalnız AÇIK anahtar dışarı verilir.
 */
@Injectable()
export class LicenseSigner {
  private readonly logger = new Logger(LicenseSigner.name);
  private key: KeyObject | null = null;
  private loadedAt = 0;
  private problem: string | null = null;

  /** Ortamdan okur (en çok dakikada bir yeniden dener: anahtar dosyası sonradan konulabilsin). */
  private load(): void {
    if (this.key || Date.now() - this.loadedAt < 60_000) return;
    this.loadedAt = Date.now();
    const raw = (process.env.LICENSE_SIGNING_KEY ?? '').trim();
    if (!raw) {
      this.problem = 'İmzalama anahtarı yapılandırılmamış (LICENSE_SIGNING_KEY).';
      return;
    }
    try {
      this.key = LicenseSigner.parse(raw);
      this.problem = this.key ? null : 'LICENSE_SIGNING_KEY geçerli bir Ed25519 özel anahtarı değil.';
    } catch {
      // Ayrıntı yazılmaz: hata iletisi anahtar parçası içerebilir.
      this.key = null;
      this.problem = 'LICENSE_SIGNING_KEY okunamadı ya da geçerli bir Ed25519 özel anahtarı değil.';
    }
    if (this.problem) this.logger.warn(this.problem);
  }

  /** PEM / base64 DER / dosya yolu → Ed25519 özel anahtar (değilse null). Test edilir. */
  static parse(raw: string): KeyObject | null {
    let text = raw.trim();
    // Kısa ve BEGIN içermeyen değer var olan bir dosyanın yolu ise içeriği okunur.
    if (!text.includes('BEGIN') && text.length < 1024 && existsSync(text) && statSync(text).isFile()) {
      text = readFileSync(text, 'utf8').trim();
    }
    // .env dosyalarında PEM tek satır (\n) yazılabilir.
    if (text.includes('BEGIN')) text = text.replace(/\\n/g, '\n');
    const key = text.includes('BEGIN')
      ? createPrivateKey(text)
      : createPrivateKey({ key: Buffer.from(text.replace(/\s+/g, ''), 'base64'), format: 'der', type: 'pkcs8' });
    return key.asymmetricKeyType === 'ed25519' ? key : null;
  }

  get configured(): boolean {
    this.load();
    return !!this.key;
  }

  /** Neden yapılandırılmadığı (yapılandırılmışsa null). */
  get reason(): string | null {
    this.load();
    return this.key ? null : this.problem;
  }

  /** Özel anahtarın AÇIK karşılığı (paylaşılabilir). */
  publicKey(): KeyObject | null {
    this.load();
    return this.key ? createPublicKey(this.key) : null;
  }

  publicKeyPem(): string | null {
    return this.publicKey()?.export({ type: 'spki', format: 'pem' }).toString() ?? null;
  }

  /** İmzalama kancası: özel anahtarı çağırana VERMEZ, işlevi onun yerine çalıştırır. */
  withKey<T>(fn: (key: KeyObject) => T): T {
    this.load();
    if (!this.key) throw new SigningNotConfiguredError(this.problem ?? 'İmzalama anahtarı yapılandırılmamış.');
    return fn(this.key);
  }

  /** Testler için: ortamı yeniden okutur. */
  reset(): void {
    this.key = null;
    this.loadedAt = 0;
  }
}

export class SigningNotConfiguredError extends Error {}
