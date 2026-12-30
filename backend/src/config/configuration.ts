import { DEFAULT_TRUST_PROXY_FROM } from '../common/http/trust-proxy';
/**
 * Tipli (typed) uygulama konfigürasyonu.
 * .env'den okunan tüm değerler tek bir yerden, tip güvenli biçimde sağlanır.
 * Hiçbir modül process.env'e doğrudan erişmez → DI ile ConfigService kullanır.
 */
/**
 * Tarayıcıdan başka kaynaktan erişim. Üretimde adres yazılmamışsa (boş ya da *) kapalıdır: arayüz API ile aynı adresten
 * sunulur (nginx /api), izne gerek yoktur. Arayüz başka adresteyse virgülle yazılır: https://panel.example.com
 */
export function corsOrigin(env: Record<string, string | undefined>): string | string[] | false {
  const list = (env.APP_CORS_ORIGIN ?? '').split(',').map((x) => x.trim().replace(/\/+$/, '')).filter(Boolean);
  if (!list.length || list.includes('*')) return env.NODE_ENV === 'production' ? false : '*';
  return list.length === 1 ? list[0] : list;
}

export interface AppConfig {
  env: string;
  port: number;
  globalPrefix: string;
  corsOrigin: string | string[] | false;
  /** Önündeki güvenilir ters vekil sayısı (HAProxy, nginx ...): gerçek istemci IP'si için. */
  trustProxyHops: number;
  /** Vekillerin adresleri (adres / alt ağ, `loopback`): yalnız onlardan gelen X-Forwarded-For'a inanılır. */
  trustProxyFrom: string;
}

export interface DatabaseConfig {
  host: string;
  port: number;
  username: string;
  password: string;
  database: string;
  synchronize: boolean;
  logging: boolean;
  /** Bağlantı havuzu üst sınırı (varsayılan 20; pg'nin 10'u yoğun saatte sıra bekletir). */
  poolMax: number;
  /** Havuzdan bağlantı alma zaman aşımı (ms). pg'de varsayılan SINIRSIZ bekleme; takılan istek asılı kalmasın. */
  connectTimeoutMs: number;
  /** Tek sorgunun üst süresi (ms; 0 = kapalı). Kaçak bir sorgu havuzu tüketmesin. */
  statementTimeoutMs: number;
  /** İşlem açık kalıp boşta beklerse (ms; 0 = kapalı) oturum sonlandırılır; kilitler serbest kalır. */
  idleInTransactionTimeoutMs: number;
}

export interface JwtConfig {
  accessSecret: string;
  accessExpiresIn: string;
  refreshSecret: string;
  refreshExpiresIn: string;
}

export interface BusinessConfig {
  defaultCurrency: string;
  defaultRatePerM2: number;
  defaultWarehouseCode: string;
  // Belge (PDF fatura/irsaliye/teklif) kimliği.
  name: string;
  address: string;
  phone: string;
  taxNo: string;
  logoPath: string;
  // Müşteri portalı linklerinin temel adresi (token sonuna eklenir).
  portalBaseUrl: string;
}

export interface CurrencyConfig {
  base: string;
  apiUrl: string;
  syncCron: string;
}

export interface SchedulerConfig {
  enabled: boolean;
}

export interface BackupConfig {
  // Yedeklerin yazılacağı dizin (sunucu diski).
  dir: string;
  // Otomatik yedek zamanlaması (cron). Varsayılan: her gün 03:00.
  cron: string;
  // pg_dump/psql ikililerinin bulunduğu dizin (boşsa PATH'ten).
  binDir: string;
  // Diskte tutulacak azami yedek sayısı (eskiler silinir; 0 = sınırsız).
  keep: number;
  // Şifreli yedeğin Telegram'a otomatik gönderim zamanlaması (cron). Varsayılan: saatlik.
  telegramCron: string;
  // Şifreli yedeğin gönderileceği Telegram sohbet kimliği (boşsa owner chat'i).
  telegramChatId: string;
  // Yedek şifreleme (public) anahtarının dosya yolu — API'da tutulur.
  publicKeyFile: string;
  // Yedek şifre çözme (private) anahtarının dosya yolu — web arayüzünde gösterilir.
  privateKeyFile: string;
  // Günlük Telegram yedek mesajının kalıcı durum dosyası (mesaj id, gün, kayıtlar).
  stateFile: string;
}

export interface NotificationsConfig {
  telegramBotToken: string;
  telegramOwnerChatId: string;
  debtReminderCron: string;
  debtReminderThreshold: number;
  // WhatsApp (Meta Cloud API) — boşsa kanal pasif.
  whatsappToken: string;
  whatsappPhoneNumberId: string;
  whatsappApiVersion: string;
}

/**
 * Merkez/yerel sunucu eşitlemesi (bkz. docs/SYNC.md).
 *  - primary: merkez sunucu. Değişiklik günlüğü tutar, replikalara /sync uçlarından veri verir.
 *  - replica: dükkândaki yerel sunucu. Yazma isteklerini giden kutusuna yazar; eşitleme
 *    ajanı bağlantı gelince merkeze gönderir. Tohumlama ve zamanlanmış görevler çalışmaz.
 */
export interface SyncConfig {
  role: 'primary' | 'replica';
  /** Değişiklik günlüğü kaç gün tutulur (merkez). Daha geride kalan replika baştan eşitlenir. */
  retentionDays: number;
  /** Günlükteki boşluk (açık transaction) en çok kaç sn beklenir; sonra geri alınmış sayılır. */
  gapWaitSeconds: number;
}

/**
 * Redis (önbellek, hız sınırı). `url` boşsa süreç içi bellek yedeği kullanılır:
 * uygulama Redis'siz de çalışır (geliştirme/tek makine), yalnız önbellek
 * süreçler arasında paylaşılmaz.
 */
export interface RedisConfig {
  url: string;
  /** Tüm anahtarların ön eki (aynı Redis'i paylaşan kurulumları ayırır). */
  prefix: string;
  /** false → önbellek tamamen kapalı (her okuma veritabanına gider). */
  cacheEnabled: boolean;
  /** Bağlantı kurma zaman aşımı (ms). */
  connectTimeoutMs: number;
}

/**
 * Kurulum lisansı (docs/LISANSLAMA.md). Öntanımlı LICENSE_REQUIRED=false: lisanssız kurulum eskisi gibi
 * sınırsız çalışır; geçerli bir lisans girilirse onun sınırları uygulanır.
 */
export interface LicenseConfig {
  /** true → geçerli lisans yoksa tek işletme kipi. */
  required: boolean;
  /** Lisans anahtarı (Platform ekranından girilen anahtar önceliklidir). */
  key: string;
  /** Doğrulama açık anahtarı (PEM ya da base64 SPKI); üretimde gömülü anahtar varsa yok sayılır. */
  publicKey: string;
  production: boolean;
}

export interface RootConfig {
  app: AppConfig;
  redis: RedisConfig;
  database: DatabaseConfig;
  jwt: JwtConfig;
  business: BusinessConfig;
  currency: CurrencyConfig;
  scheduler: SchedulerConfig;
  files: { dir: string };
  backup: BackupConfig;
  notifications: NotificationsConfig;
  sync: SyncConfig;
  license: LicenseConfig;
}

export default (): RootConfig => ({
  app: {
    env: process.env.NODE_ENV ?? 'development',
    port: parseInt(process.env.APP_PORT ?? '3000', 10),
    globalPrefix: process.env.APP_GLOBAL_PREFIX ?? 'api',
    corsOrigin: corsOrigin(process.env),
    trustProxyHops: Math.max(0, parseInt(process.env.TRUST_PROXY_HOPS ?? '1', 10) || 0),
    trustProxyFrom: process.env.TRUST_PROXY_FROM?.trim() || DEFAULT_TRUST_PROXY_FROM,
  },
  redis: {
    url: process.env.REDIS_URL ?? '',
    prefix: process.env.REDIS_PREFIX ?? 'st',
    cacheEnabled: (process.env.CACHE_ENABLED ?? 'true') !== 'false',
    connectTimeoutMs: Math.max(200, parseInt(process.env.REDIS_CONNECT_TIMEOUT_MS ?? '2000', 10) || 2000),
  },
  database: {
    host: process.env.DB_HOST ?? 'localhost',
    port: parseInt(process.env.DB_PORT ?? '5432', 10),
    username: process.env.DB_USERNAME ?? 'stocktrack',
    password: process.env.DB_PASSWORD ?? 'stocktrack',
    database: process.env.DB_NAME ?? 'stocktrack',
    synchronize: process.env.DB_SYNCHRONIZE === 'true',
    logging: process.env.DB_LOGGING === 'true',
    poolMax: Math.max(2, parseInt(process.env.DB_POOL_MAX ?? '20', 10) || 20),
    connectTimeoutMs: Math.max(1000, parseInt(process.env.DB_CONNECT_TIMEOUT_MS ?? '10000', 10) || 10000),
    statementTimeoutMs: Math.max(0, parseInt(process.env.DB_STATEMENT_TIMEOUT_MS ?? '120000', 10) || 0),
    idleInTransactionTimeoutMs: Math.max(0, parseInt(process.env.DB_IDLE_TX_TIMEOUT_MS ?? '120000', 10) || 0),
  },
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET ?? 'access-secret',
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? '15m',
    refreshSecret: process.env.JWT_REFRESH_SECRET ?? 'refresh-secret',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? '30d',
  },
  business: {
    defaultCurrency: process.env.DEFAULT_CURRENCY ?? 'TRY',
    defaultRatePerM2: parseFloat(process.env.DEFAULT_RATE_PER_M2 ?? '75'),
    defaultWarehouseCode: process.env.DEFAULT_WAREHOUSE_CODE ?? 'MERKEZ',
    name: process.env.BUSINESS_NAME ?? 'StockTrack',
    address: process.env.BUSINESS_ADDRESS ?? '',
    phone: process.env.BUSINESS_PHONE ?? '',
    taxNo: process.env.BUSINESS_TAX_NO ?? '',
    logoPath: process.env.BUSINESS_LOGO_PATH ?? '',
    portalBaseUrl:
      process.env.PORTAL_BASE_URL ?? 'http://localhost:5173/portal',
  },
  currency: {
    base: process.env.EXCHANGE_RATE_BASE ?? process.env.DEFAULT_CURRENCY ?? 'TRY',
    apiUrl: process.env.EXCHANGE_RATE_API_URL ?? '',
    syncCron: process.env.EXCHANGE_RATE_SYNC_CRON ?? '0 6 * * *',
  },
  scheduler: {
    // Yerel sunucuda (replika) zamanlanmış görevler çalışmaz: Telegram botu,
    // hatırlatma, yedek ve kur çekimi merkezde bir kez çalışmalı.
    // PM2 cluster'da süreçlerin hepsi aynı kodu çalıştırır: zamanlanmış görevler (yedek, Telegram, hatırlatma)
    // yalnız 0 numaralı süreçte çalışır (PM2 NODE_APP_INSTANCE verir; Docker'da değişken yoktur → açık).
    enabled:
      process.env.SYNC_ROLE !== 'replica' &&
      (process.env.SCHEDULER_ENABLED ?? 'true') === 'true' &&
      (process.env.NODE_APP_INSTANCE ?? '0') === '0',
  },
  // Görsel ve eklerin klasörü; boş verilirse veritabanında tutulur (docs/DEPLOYMENT.md).
  files: { dir: process.env.FILES_DIR ?? 'files' },
  backup: {
    dir: process.env.BACKUP_DIR ?? 'backups',
    cron: process.env.BACKUP_CRON ?? '0 3 * * *',
    binDir: process.env.BACKUP_PG_BIN_DIR ?? '',
    keep: parseInt(process.env.BACKUP_KEEP ?? '14', 10),
    telegramCron: process.env.BACKUP_TELEGRAM_CRON ?? '0 * * * *',
    telegramChatId:
      process.env.BACKUP_TELEGRAM_CHAT_ID ??
      process.env.TELEGRAM_OWNER_CHAT_ID ??
      '',
    publicKeyFile:
      process.env.BACKUP_PUBLIC_KEY_FILE ?? 'backups/backup-key.pub.pem',
    privateKeyFile:
      process.env.BACKUP_PRIVATE_KEY_FILE ?? 'backups/backup-key.priv.pem',
    stateFile:
      process.env.BACKUP_TELEGRAM_STATE_FILE ??
      'backups/telegram-backup-state.json',
  },
  notifications: {
    telegramBotToken: process.env.TELEGRAM_BOT_TOKEN ?? '',
    telegramOwnerChatId: process.env.TELEGRAM_OWNER_CHAT_ID ?? '',
    debtReminderCron: process.env.DEBT_REMINDER_CRON ?? '0 9 * * *',
    debtReminderThreshold: parseFloat(process.env.DEBT_REMINDER_THRESHOLD ?? '0'),
    whatsappToken: process.env.WHATSAPP_TOKEN ?? '',
    whatsappPhoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID ?? '',
    whatsappApiVersion: process.env.WHATSAPP_API_VERSION ?? 'v21.0',
  },
  sync: {
    role: process.env.SYNC_ROLE === 'replica' ? 'replica' : 'primary',
    retentionDays: Math.max(1, parseInt(process.env.SYNC_RETENTION_DAYS ?? '30', 10) || 30),
    gapWaitSeconds: Math.max(5, parseInt(process.env.SYNC_GAP_WAIT_SECONDS ?? '60', 10) || 60),
  },
  license: {
    required: process.env.LICENSE_REQUIRED === 'true',
    key: process.env.LICENSE_KEY ?? '',
    // .env'de tek satır: PEM satır sonları "\n" olarak yazılabilir.
    publicKey: (process.env.LICENSE_PUBLIC_KEY ?? '').replace(/\\n/g, '\n'),
    production: process.env.NODE_ENV === 'production',
  },
});
