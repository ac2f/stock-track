import { ValidationPipe, VersioningType } from '@nestjs/common';
import { StripNulPipe } from './common/pipes/strip-nul.pipe';
import { InputFormatPipe } from './common/pipes/input-format.pipe';
import { InputGuardPipe } from './common/pipes/input-guard.pipe';
import { PlausibleYearPipe } from './common/pipes/plausible-year.pipe';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { json } from 'express';
import { NestFactory, Reflector } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { runSeed } from './database/seed';
import { AppConfig, JwtConfig, SyncConfig } from './config/configuration';
import { requestIdMiddleware } from './common/errors/error-reporter';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { IdempotencyInterceptor } from './common/idempotency/idempotency.interceptor';
import { HttpCacheInterceptor } from './common/cache/http-cache.interceptor';
import { RateLimitGuard } from './common/cache/rate-limit';
import { trustProxy } from './common/http/trust-proxy';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { LicenseGuard } from './modules/licensing/license.guard';
import { AccountKindGuard } from './common/guards/account-kind.guard';
import { shopContextMiddleware } from './common/shop/shop-context.middleware';
import { installShopScope } from './common/shop/shop-scope.typeorm';
import { ShopAccessGuard } from './modules/shops/shop-access.guard';
import { ShopAccessService } from './modules/shops/shop-access.service';
import { migrateToShops } from './modules/shops/shop-migration';
import { splitAreaLots } from './modules/materials/area-lots-migration';
import { backfillStockOpening } from './modules/stock/stock-opening-migration';
import { normalizeCatalogNames } from './modules/materials/catalog-names-migration';
import { migrateUsedSizeNames } from './modules/materials/used-size-names-migration';
import { loadCatalogModes } from './modules/shops/catalog-mode-loader';
import { backfillCustomerPhones } from './modules/customers/customer-phone-backfill';
import { backfillFormats } from './modules/reports/format-backfill';
import { backfillShopProfiles } from './modules/shops/shop-profile-backfill';
import { backfillShopFeatures } from './modules/shops/shop-feature-backfill';
import { preUpgradeBackup } from './database/pre-upgrade-backup';
import { installSyncCapture } from './modules/sync/sync-capture';
import { SyncCaptureSubscriber } from './modules/sync/sync-capture.subscriber';
import { SyncInterceptor } from './modules/sync/sync.interceptor';
import { SYNC_BODY_LIMIT, syncReplayMiddleware } from './modules/sync/sync-request';
import { replaySecret } from './modules/sync/sync-replay.secret';
import { PrimaryOnlyGuard } from './modules/sync/primary-only.guard';

// Beklenmeyen hatalar sürecin sessizce ölmesine ya da sessizce yutulmasına yol açmasın.
// Reddedilmiş söz: kaydedilir, süreç yaşar (tek bir arka plan işi API'yi düşürmesin).
// Yakalanmamış istisna: durum bozuk olabilir → kaydedilir ve süreç kapanır; Docker/PM2 yeniden başlatır.
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason instanceof Error ? (reason.stack ?? reason.message) : reason);
});
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err.stack ?? err.message);
  setTimeout(() => process.exit(1), 100).unref();
});

async function bootstrap(): Promise<void> {
  // Şema, NestFactory.create sırasında eşitlenir (yeni tablo/sütun eklenir). Veri olan bir
  // veritabanı ilk kez yükseltiliyorsa ÖNCE tam yedek alınır (veri kaybına karşı emniyet).
  const upgrade = await preUpgradeBackup();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: false,
    // Üretimde ayrıntılı (debug/verbose) günlük yok: hem gürültü hem maliyet.
    logger: process.env.NODE_ENV === 'production' ? ['log', 'warn', 'error'] : undefined,
  });
  // SIGTERM/SIGINT'te (docker stop, deploy): yeni bağlantı kabul edilmez, süren istekler biter,
  // veritabanı/Redis bağlantıları kapatılır. Aksi hâlde yarım kalan işlem ve açık bağlantı kalırdı.
  app.enableShutdownHooks();
  const configService = app.get(ConfigService);
  const appConfig = configService.get<AppConfig>('app')!;

  // Dükkân ayrımı: her sorgu o anki dükkâna süzülür. Şema hazırdır; eski
  // (dükkânsız) kayıtlar herhangi bir istekten önce ilk dükkâna atanır.
  // Başarısız olursa uygulama BAŞLAMAZ — yarım geçişle çalışmaktansa.
  const dataSource = app.get(DataSource);
  installShopScope(dataSource);
  dataSource.subscribers.push(new SyncCaptureSubscriber());

  // Merkez/yerel sunucu (docs/SYNC.md). Yerel sunucu (replika) verisini
  // merkezden alır: dükkân göçü ve tohumlama ÇALIŞMAZ (merkezdekiyle çakışan
  // kayıtlar açılırdı); veritabanı ilk yüklemeye kadar boş kalır.
  const sync = configService.get<SyncConfig>('sync')!;
  if (sync.role !== 'replica') {
    await migrateToShops(dataSource);
    // Telefonu olan eski müşteriler işletmeler arası eşleşme için hazırlanır.
    await backfillCustomerPhones(dataSource).catch((err) =>
      console.error('Müşteri telefonları işlenemedi:', (err as Error).message),
    );
    // Corel'i zaten kullanan işletmeler yükseltmeden sonra da kullanabilsin (özellik yetkisi).
    await backfillShopFeatures(dataSource).catch((err) =>
      console.error('İşletme özellikleri işlenemedi:', (err as Error).message),
    );
    // Yükseltilen kurulumda işletme profili eski "işletme bilgileri"nden doldurulur.
    if (upgrade.pending) {
      await backfillShopProfiles(dataSource).catch((err) =>
        console.error('İşletme profili doldurulamadı:', (err as Error).message),
      );
    }
    // Tabaka partilerini ayrı kayıtlara bölme: başarısız olursa uygulama yine
    // açılır (bir sonraki açılışta yeniden denenir).
    await splitAreaLots(dataSource).catch((err) =>
      console.error('Tabaka partileri bölünemedi:', (err as Error).message),
    );
    // Stok hareket defteri: defter öncesi stoklar için açılış devri (bakiye = hareket toplamı).
    await backfillStockOpening(dataSource).catch((err) =>
      console.error('Stok açılış devri yazılamadı:', (err as Error).message),
    );
  }
  // Eski telefon, e-posta, IBAN, vergi no, plaka ve adlar girişteki biçime çevrilir (önceki değer saklanır).
  await backfillFormats(dataSource).catch((err) =>
    console.error('Eski kayıtlar biçimlenemedi:', (err as Error).message),
  );
  // Katalog adları elle yazılmaz: eski adlar kaldırılır, ürün türü adları özelliklerden üretilir
  // (her iki rolde, günlüğe yazmaz; başarısızsa bir sonraki açılışta yeniden denenir).
  await normalizeCatalogNames(dataSource).catch((err) =>
    console.error('Katalog adları üretilemedi:', (err as Error).message),
  );
  // İşletmelerin katalog kipi (basit/ayrıntılı) belleğe alınır: ad üreten kod veritabanına gidemez.
  await loadCatalogModes(dataSource).catch((err) =>
    console.error('Katalog kipleri yüklenemedi:', (err as Error).message),
  );
  // Eski kayıtlar: stoksuz kalem adları türden, cari açıklamalarında kullanılan ebat (bir kez; kayıpsız).
  await migrateUsedSizeNames(dataSource).catch((err) =>
    console.error('Ebatlı ad geçişi yapılamadı:', (err as Error).message),
  );
  // Değişiklik günlüğü tetikleyicileri (her iki rolde).
  await installSyncCapture(dataSource, (m) => console.log(m));
  if (sync.role === 'replica') {
    // Önceki çalışmada yarıda kalan yerel işlem: tamamlanıp tamamlanmadığı
    // bilinmiyor → kişi karar verir (merkeze kendiliğinden gönderilmez).
    await dataSource.query(
      `UPDATE replica_outbox SET state = 'uncertain', updated_at = now(),
              error = 'Yerel sunucu işlem sırasında kapandı; işlemin yapılıp yapılmadığını kontrol edin.'
        WHERE state = 'executing'`,
    );
    console.log('Yerel sunucu (replika) kipi: yazma işlemleri giden kutusuna yazılır.');
  }

  // Her istek kendi dükkân bağlamında çalışır (guard dükkânı yazar).
  app.use(requestIdMiddleware);
  app.use(shopContextMiddleware);
  // Merkezde, replikadan gelen işlemin iç yeniden oynatması (gizli başlıkla).
  app.use(syncReplayMiddleware(replaySecret(configService.get<JwtConfig>('jwt')!.accessSecret)));

  // Önündeki ters vekiller (HAProxy, nginx ...): gerçek istemci IP'si (hız sınırı, kayıtlar). X-Forwarded-For
  // yalnız vekil adreslerinden (TRUST_PROXY_FROM) gelirse geçer: 3000 portuna doğrudan bağlanan biri başlığa
  // istediği adresi yazıp her istekte yeni bir hız sınırı sayacı alamaz.
  (app.getHttpAdapter().getInstance() as { set(key: string, value: unknown): void }).set(
    'trust proxy',
    trustProxy(appConfig.trustProxyHops, appConfig.trustProxyFrom),
  );

  // Güvenlik & CORS (mobil + masaüstü istemciler için açık)
  app.use(helmet());
  app.enableCors({ origin: appConfig.corsOrigin, credentials: true });

  // İstek gövdesi sınırı. Çatının öntanımlısı 100 KB'tır: birkaç yüz satırlık banka ekstresi ve birkaç günlük çevrimdışı
  // işin eşitleme paketi buna sığmaz, istek "beklenmeyen hata" ile düşerdi.
  app.use(`/${appConfig.globalPrefix.replace(/^\/+|\/+$/g, '')}/v1/sync`, json({ limit: SYNC_BODY_LIMIT }));
  app.useBodyParser('json', { limit: '5mb' });

  app.setGlobalPrefix(appConfig.globalPrefix);
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });

  // Gelen tüm payload'ları DTO'lara göre doğrula & dönüştür.
  app.useGlobalPipes(
    // (NUL karakteri doğrulamadan önce atılır: PostgreSQL metne yazmaz, istek 500 ile düşüyordu)
    new StripNulPipe(),
    new PlausibleYearPipe(),
    new InputFormatPipe(),
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
    new InputGuardPipe(),
  );

  // Çapraz kesen davranışlar tek yerden.
  app.useGlobalFilters(new AllExceptionsFilter());
  // Tekrar koruması en dışta: saklanan yanıt zarflı gövdenin kendisidir.
  // Eşitleme (giden kutusu / yeniden oynatma yanıtı) tekrar korumasının içinde.
  app.useGlobalInterceptors(
    app.get(IdempotencyInterceptor),
    app.get(SyncInterceptor),
    new TransformInterceptor(),
    // Zarfın İÇİNDE: önbelleğe zarfsız veri girer, zarf her yanıtta taze zaman damgasıyla sarılır.
    app.get(HttpCacheInterceptor),
  );

  // Global koruma: önce kimlik (JWT), sonra rol (RBAC), sonra dükkân ve
  // alan izni (okuma/yazma).
  const reflector = app.get(Reflector);
  app.useGlobalGuards(
    new JwtAuthGuard(reflector),
    // İstek sınırı: giriş/kayıt gibi herkese açık uçlar da dahil (JWT'den sonra, çünkü
    // kullanıcıya göre sınırlanan uçlar oturumu bilmek ister).
    app.get(RateLimitGuard),
    // Müşteri hesabı (sektör dışı) yalnız müşteri paneli uçlarına girer; işletme uçlarının hepsi ona kapalıdır.
    new AccountKindGuard(reflector),
    new RolesGuard(reflector),
    new ShopAccessGuard(reflector, app.get(ShopAccessService)),
    // Lisans süresi dolmuş / zorunlu lisans yok: yazma istekleri reddedilir (salt okunur).
    app.get(LicenseGuard),
    // Yerel sunucuda yalnız merkezde yapılabilen işlemler 409 döner.
    new PrimaryOnlyGuard(reflector, sync.role),
  );

  // API dokümantasyonu (Swagger). Üretimde KAPALI: oturumsuz herkese bütün uç noktaların
  // listesini ve şemalarını açar. Gerekirse SWAGGER_ENABLED=true ile açılır.
  if (appConfig.env !== 'production' || process.env.SWAGGER_ENABLED === 'true') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('StockTrack ERP API')
      .setDescription('Stok, Tedarik ve Müşteri Cari Takip Sistemi')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup(`${appConfig.globalPrefix}/docs`, app, document);
  }

  // Açılışta otomatik (idempotent) tohumlama: OWNER + varsayılanlar. Şema bu
  // noktada (TypeORM synchronize) hazırdır. Böylece üretimde ayrı bir seed
  // komutu çalıştırmaya gerek kalmadan ilk girişin yapılabileceği hesap oluşur.
  // SEED_ON_BOOT=false ile kapatılabilir.
  if (process.env.SEED_ON_BOOT !== 'false' && sync.role !== 'replica') {
    try {
      await runSeed(dataSource);
    } catch (err) {
      console.error('Açılış tohumlaması başarısız (uygulama yine de başlıyor):', err);
    }
  }

  // Tüm ağ arayüzlerinden (0.0.0.0) dinle → yerel ağdaki diğer cihazlar
  // (telefon/tablet/başka bilgisayar) http://<sunucu-ip>:<port> ile bağlanabilir.
  const server = await app.listen(appConfig.port, '0.0.0.0');
  // Ters vekilin (nginx) bağlantıyı kapatmasıyla yarışmasın diye keep-alive onun zaman aşımından uzun olsun
  // (aksi hâlde arada "502 / ECONNRESET" görülür); başlık süresi de bunun üstünde.
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
}

// Açılış başarısız olursa (veritabanı yok, geçersiz yapılandırma, şema hatası ...) süreç KAPANMALI: sessizce
// bekleyen, hiçbir porta bağlanmamış bir süreç yerine Docker/PM2 yeniden başlatsın ve hata görünsün.
bootstrap().catch((err: unknown) => {
  console.error('[açılış başarısız]', err instanceof Error ? (err.stack ?? err.message) : err);
  process.exit(1);
});
