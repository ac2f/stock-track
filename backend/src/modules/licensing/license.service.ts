import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { KeyObject } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import { SHOP_FEATURES, ShopFeatures } from '../../common/shop/shop-features';
import type { LicenseConfig, SyncConfig } from '../../config/configuration';
import { SystemSetting } from '../settings/entities/system-setting.entity';
import { decodeLicense, LicensePayload, licenseExpired, parsePublicKey } from './license-codec';
import { EMBEDDED_LICENSE_PUBLIC_KEYS } from './license-public-key';

/**
 * Kurulumun lisans kipi:
 *  - unlicensed : lisans yok (ya da geçersiz) ve zorunlu değil → sınırsız geliştirme/eski kurulum kipi (öntanımlı;
 *                 var olan kurulumlar hiçbir şey yapmadan aynen çalışır)
 *  - licensed   : geçerli lisans → işletme sayısı ve özellikler lisansla sınırlı
 *  - expired    : lisans süresi doldu → SALT OKUNUR (veriler görülür, yazılamaz; yeni lisans girilebilir)
 *  - restricted : LICENSE_REQUIRED=true ama lisans yok/geçersiz → tek işletme kipi
 */
export type LicenseMode = 'unlicensed' | 'licensed' | 'expired' | 'restricted';

export interface LicenseStatus {
  mode: LicenseMode;
  required: boolean;
  /** Lisans anahtarı nereden geldi. */
  source: 'settings' | 'env' | null;
  valid: boolean;
  error: string | null;
  licensee: string | null;
  licenseId: string | null;
  maxBusinesses: number | null;
  expiresAt: string | null;
  issuedAt: string | null;
  /** İzinli özellikler; null = hepsi. */
  features: string[] | null;
  /** Bitişe kalan gün (negatif: geçmiş). */
  daysLeft: number | null;
  readOnly: boolean;
  /** Doğrulama için açık anahtar tanımlı mı? */
  publicKeyConfigured: boolean;
  /** Ana işletme sayısı (şubeler hariç). */
  businessCount: number;
  /** Yerel sunucuda lisans denetlenmez (merkezde yapılır). */
  replica: boolean;
}

interface State {
  mode: LicenseMode;
  source: 'settings' | 'env' | null;
  payload: LicensePayload | null;
  error: string | null;
}

const RELOAD_MS = 5 * 60_000;
const DAY = 86_400_000;

/** Lisans kipinin pure hesabı (test edilir). */
export function licenseMode(opts: {
  required: boolean;
  payload: LicensePayload | null;
  now?: Date;
}): LicenseMode {
  if (!opts.payload) return opts.required ? 'restricted' : 'unlicensed';
  return licenseExpired(opts.payload, opts.now) ? 'expired' : 'licensed';
}

/** Kipe göre en çok işletme sayısı (null = sınırsız). */
export function maxBusinessesFor(mode: LicenseMode, payload: LicensePayload | null): number | null {
  if (mode === 'restricted') return 1;
  if (mode === 'unlicensed') return null;
  return payload?.maxBusinesses ?? null;
}

/** Lisansın izin vermediği özellikleri kapatır (lisanssız / tek işletme kipinde dokunulmaz). */
export function maskFeatures<T extends ShopFeatures>(features: T, mode: LicenseMode, payload: LicensePayload | null): T {
  if ((mode !== 'licensed' && mode !== 'expired') || !payload?.features) return features;
  const allowed = new Set(payload.features);
  const out = { ...features };
  for (const f of SHOP_FEATURES) if (!allowed.has(f)) out[f] = false;
  return out;
}

/**
 * Kurulum lisansı: açılışta ve 5 dakikada bir (ya da Platform ekranından anahtar değişince) yeniden doğrulanır.
 * Sürekli istek yolunda veritabanına gidilmez: kip bellekte tutulur.
 */
@Injectable()
export class LicenseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LicenseService.name);
  private readonly cfg: LicenseConfig;
  private readonly replica: boolean;
  private readonly keys: KeyObject[];
  private state: State = { mode: 'unlicensed', source: null, payload: null, error: null };
  private timer: NodeJS.Timeout | null = null;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    config: ConfigService,
  ) {
    this.cfg = config.get<LicenseConfig>('license') ?? { required: false, key: '', publicKey: '', production: false };
    this.replica = config.get<SyncConfig>('sync')?.role === 'replica';
    this.keys = LicenseService.publicKeys(this.cfg);
    if (this.cfg.required) this.state = { mode: 'restricted', source: null, payload: null, error: null };
  }

  /** Gömülü açık anahtarlar; üretimde gömülü anahtar varsa ortam değişkeni yok sayılır. */
  static publicKeys(cfg: Pick<LicenseConfig, 'publicKey' | 'production'>, embedded = EMBEDDED_LICENSE_PUBLIC_KEYS): KeyObject[] {
    const list = embedded.map((k) => parsePublicKey(k)).filter((k): k is KeyObject => !!k);
    if (!(cfg.production && list.length)) {
      const env = parsePublicKey(cfg.publicKey);
      if (env) list.push(env);
    }
    return list;
  }

  /** Bu sunucunun doğrulama anahtarları arasında verilen açık anahtar var mı? (panelden üretilen kurulum lisansı geçer mi) */
  trustsPublicKey(pub: KeyObject | null): boolean {
    if (!pub) return false;
    const der = pub.export({ type: 'spki', format: 'der' });
    return this.keys.some((k) => Buffer.compare(k.export({ type: 'spki', format: 'der' }), der) === 0);
  }

  async onModuleInit(): Promise<void> {
    await this.reload().catch((err) => this.logger.warn(`Lisans okunamadı: ${(err as Error).message}`));
    const s = this.state;
    if (s.mode === 'licensed') {
      this.logger.log(`Lisans geçerli: ${s.payload!.licensee} · en çok ${s.payload!.maxBusinesses ?? '∞'} işletme · bitiş ${s.payload!.expiresAt ?? 'süresiz'}`);
    } else if (s.mode === 'expired') {
      this.logger.warn(`Lisans süresi doldu (${s.payload!.expiresAt}): sistem SALT OKUNUR. Yeni lisans girin.`);
    } else if (s.mode === 'restricted') {
      this.logger.warn(`Lisans zorunlu ama geçerli lisans yok (${s.error ?? 'girilmemiş'}): sistem SALT OKUNUR. Lisans girin.`);
    } else if (s.error) {
      this.logger.warn(`Lisans geçersiz, yok sayıldı (lisanssız kip): ${s.error}`);
    }
    this.timer = setInterval(() => void this.reload().catch(() => undefined), RELOAD_MS);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Anahtarı (Platform ayarı, yoksa LICENSE_KEY) okuyup doğrular. */
  async reload(): Promise<void> {
    if (this.replica) {
      this.state = { mode: 'unlicensed', source: null, payload: null, error: null };
      return;
    }
    const rows: { license_key: string }[] = await this.dataSource
      .query(`SELECT license_key FROM system_settings ORDER BY created_at ASC LIMIT 1`)
      .catch(() => []);
    const stored = (rows[0]?.license_key ?? '').trim();
    const source: State['source'] = stored ? 'settings' : this.cfg.key.trim() ? 'env' : null;
    const key = stored || this.cfg.key.trim();
    if (!key) {
      this.state = { mode: licenseMode({ required: this.cfg.required, payload: null }), source: null, payload: null, error: null };
      return;
    }
    const res = decodeLicense(key, this.keys);
    const payload = res.ok ? res.payload : null;
    this.state = {
      mode: licenseMode({ required: this.cfg.required, payload }),
      source,
      payload,
      error: res.ok ? null : res.error,
    };
  }

  get mode(): LicenseMode {
    // Süre gün değişiminde dolabilir: kip her okumada tazelenir.
    if (this.state.payload) return licenseMode({ required: this.cfg.required, payload: this.state.payload });
    return this.state.mode;
  }

  /**
   * Süresi dolmuş ya da (LICENSE_REQUIRED iken) hiç olmayan lisans: yazma istekleri reddedilir (bkz.
   * LicenseGuard). Veri silinmez; yeni lisans girilince sistem yeniden yazılabilir olur.
   */
  get readOnly(): boolean {
    const m = this.mode;
    return m === 'expired' || m === 'restricted';
  }

  maskFeatures<T extends ShopFeatures>(features: T): T {
    return maskFeatures(features, this.mode, this.state.payload);
  }

  maxBusinesses(): number | null {
    return maxBusinessesFor(this.mode, this.state.payload);
  }

  /** Ana işletme (şube olmayan dükkân) sayısı. */
  async businessCount(q: Pick<DataSource | EntityManager, 'query'> = this.dataSource): Promise<number> {
    const [{ n }]: { n: string }[] = await q.query(
      `SELECT COUNT(*) AS n FROM shops WHERE parent_shop_id IS NULL AND deleted_at IS NULL`,
    );
    return Number(n);
  }

  /**
   * Yeni ana işletme (kayıt / sistem sahibinin açtığı dükkân) açılabilir mi? İşlem içinde çağrılır; aynı anda
   * iki kayıt sınırı aşmasın diye kurulum çapında danışma kilidi alınır.
   */
  async assertCanAddBusiness(m: EntityManager): Promise<void> {
    const max = this.maxBusinesses();
    if (max === null) return;
    await m.query(`SELECT pg_advisory_xact_lock(hashtext('stocktrack.license.businesses'))`);
    const count = await this.businessCount(m);
    if (count + 1 > max) {
      throw new ForbiddenException({
        message:
          this.mode === 'restricted'
            ? 'Bu kurulumda geçerli lisans yok: yalnız tek işletme kullanılabilir. Lisans için sistem yöneticisiyle iletişime geçin.'
            : `Lisansınız en çok ${max} işletmeye izin veriyor (şu an ${count}). Yeni işletme için lisansınızı yükseltin.`,
        code: 'LICENSE_LIMIT',
      });
    }
  }

  async status(): Promise<LicenseStatus> {
    const s = this.state;
    const p = s.payload;
    const mode = this.mode;
    const today = Date.parse(new Date().toISOString().slice(0, 10));
    return {
      mode,
      required: this.cfg.required,
      source: s.source,
      valid: !!p,
      error: s.error,
      licensee: p?.licensee ?? null,
      licenseId: p?.id ?? null,
      maxBusinesses: this.maxBusinesses(),
      expiresAt: p?.expiresAt ?? null,
      issuedAt: p?.issuedAt ?? null,
      features: p?.features ?? null,
      daysLeft: p?.expiresAt ? Math.round((Date.parse(p.expiresAt) - today) / DAY) : null,
      readOnly: this.readOnly,
      publicKeyConfigured: this.keys.length > 0,
      businessCount: await this.businessCount(),
      replica: this.replica,
    };
  }

  /** Platform ekranından anahtar girer (boş: kaldırır, LICENSE_KEY'e düşer). Geçersiz anahtar kaydedilmez. */
  async setKey(raw: string): Promise<LicenseStatus> {
    const key = (raw ?? '').replace(/\s+/g, '');
    if (key) {
      const res = decodeLicense(key, this.keys);
      if (!res.ok) throw new BadRequestException(res.error);
    }
    const repo = this.dataSource.getRepository(SystemSetting);
    const [row] = await repo.find({ order: { createdAt: 'ASC' }, take: 1 });
    if (row) await repo.update(row.id, { licenseKey: key });
    else await repo.save(repo.create({ licenseKey: key }));
    await this.reload();
    return this.status();
  }
}
