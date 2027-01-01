import { DataSource, EntityMetadata } from 'typeorm';
import { ShopScopedEntity } from '../../common/shop/shop-scoped.entity';

/**
 * Hangi tablolar eşitlenir, kapsamları ve sıraları (docs/SYNC.md § Tablolar).
 *
 * Günlüğe hiç girmeyenler: eşitlemenin kendi tabloları ve tekrar koruması
 * kayıtları. Replikaya gönderilmeyenler ayrıca: sisteme ait gizli ayarlar
 * (Telegram bot anahtarı vb.; replika bot çalıştırmaz).
 */
export const NO_CAPTURE_TABLES = new Set([
  'sync_changes',
  'sync_replicas',
  'replica_outbox',
  'replica_state',
  'idempotency_keys',
  // İşletme sayaçları (stok kodu sırası): her sunucu kendi sırasını tutar, günlüğe yazılmaz.
  'shop_counters',
  // Biçimlenen alanların önceki değerleri: her sunucu kendi geçişini yapar.
  'format_changes',
  // Oturum (cihaz) kayıtları: her sunucu kendi oturumlarını tutar; cihaz limiti yalnız merkezde sayılır.
  'user_sessions',
  // Telefon bildirimi abonelikleri ve 🔔 okundu bilgisi: yalnız merkezde.
  'push_subscriptions',
  // İşletme sahipleri (kişisel iletişim bilgisi): yalnız merkezde.
  'business_owners',
  'notification_reads',
  // Müşteri talebi ekleri (dosya içeriği): merkezde kalır; günlüğe yazılmaz (tetikleyici dosyayı JSON'a çevirmesin).
  'quote_request_attachments',
  // Teklif/iş ekleri ve provalar (dosya içeriği): merkezde kalır, yerel sunucuya gitmez (uçlar yalnız merkezde).
  'field_attachments',
  'field_proofs',
  // Denetim kaydı yalnız eklenir (güncellemeyi veritabanı reddeder), kayıt yazıldığı sunucuda kalır; rıza kayıtları kişisel
  // veridir, başka işletmelerin yerel sunucularına dağıtılmaz.
  'audit_logs',
  'audit_archives',
  'legal_acceptances',
  // Kimlik güvenliği: sıfırlama/doğrulama belirteçleri (özet) ve 2FA gizli anahtarları merkezde kalır (docs/GUVENLIK.md).
  'auth_tokens',
  'user_security',
  // Panelden üretilen lisans kayıtları (imzalı anahtarlar): yalnız merkezde, sistem sahibi yönetir.
  'issued_licenses',
  'subscription_reminders',
  // Vitrin (herkese açık profil, fotoğraf, yorum, şikâyet, öne çıkarma): yalnız merkezde yaşar; yerel sunucuda vitrin
  // uçları yoktur. Fotoğraf/görsel bytea olduğundan günlüğe de yazılmaz (tetikleyici JSON'a çevirmesin).
  'shop_profiles',
  'shop_profile_photos',
  'shop_reviews',
  'shop_review_reports',
  'shop_showcase_items',
  // Müşteri bildirimleri (e-posta/WhatsApp): ayar matrisi, gönderim günlüğü ve işletmenin WhatsApp kimliği (şifreli jeton)
  // YALNIZ merkezde tutulur ve gönderilir; yerel sunucu göndermez, gizli jeton yerel sunucuya da gitmez.
  'customer_notice_settings',
  'customer_notice_log',
  'shop_whatsapp_configs',
]);

// İşletmeler arası yetkiler iki işletmeye birden aittir ve yerel sunucuya gerekmez (ticaret merkezde yapılır).
// Değişiklik talepleri (sistem sahibi onayı) yalnız merkezde açılır ve karara bağlanır.
// Müşteri hesapları ve onların talep/bağ kayıtları merkezde kalır (kişisel veri; müşteri paneli yalnız merkezde).
export const NOT_REPLICATED_TABLES = new Set([
  ...NO_CAPTURE_TABLES,
  'system_settings',
  'shop_partner_grants',
  'change_requests',
  'customer_accounts',
  'customer_account_links',
  'quote_requests',
  'customer_quote_actions',
]);

/** Bir tablonun replikaya hangi satırlarının gittiği. */
export type TableScope =
  | 'shop' // shop_id replikanın dükkânlarından biri
  | 'global' // bütün satırlar (dükkânlar, kullanıcılar, döviz kurları)
  | 'transfer' // dükkânlar arası belge: satan ya da alan dükkân replikanınki
  | 'transfer_item'; // belgesi replikanınki

export interface SyncColumn {
  name: string;
  type: string;
  nullable: boolean;
  array: boolean;
}

export interface SyncTable {
  name: string;
  scope: TableScope;
  /** Dükkâna bağlı varlık mı (uygulama sorguları dükkâna süzülür). */
  shopScoped: boolean;
  /** Dış anahtarla bağlı olduğu tablolar (eşitlenenler arasından). */
  dependsOn: string[];
  /** Bağımlılık sırası: önce düşük sayılar yazılır. */
  order: number;
  columns: SyncColumn[];
}

const SPECIAL_SCOPES: Record<string, TableScope> = {
  shop_transfers: 'transfer',
  shop_transfer_items: 'transfer_item',
};

function scopeOf(meta: EntityMetadata): TableScope {
  if (SPECIAL_SCOPES[meta.tableName]) return SPECIAL_SCOPES[meta.tableName];
  if (meta.columns.some((c) => c.databaseName === 'shop_id')) return 'shop';
  return 'global';
}

function isShopScoped(meta: EntityMetadata): boolean {
  const t = meta.target;
  return typeof t === 'function' && t.prototype instanceof ShopScopedEntity;
}

function columnType(c: EntityMetadata['columns'][number]): string {
  const t = c.type;
  if (typeof t === 'string') return t;
  if (typeof t === 'function') return (t as { name?: string }).name?.toLowerCase() ?? 'unknown';
  return 'unknown';
}

/**
 * Eşitlenen tabloların listesi, dış anahtar sırasına göre (önce bağımsızlar).
 * Döngü varsa (birbirine bağlı iki tablo) kalanlar ada göre sona eklenir;
 * ajan bu yüzden yazarken dış anahtar denetimini erteler (docs/SYNC.md).
 */
export function replicatedTables(dataSource: DataSource): SyncTable[] {
  const metas = dataSource.entityMetadatas.filter(
    (m) => m.tableType === 'regular' && !NOT_REPLICATED_TABLES.has(m.tableName),
  );
  const names = new Set(metas.map((m) => m.tableName));
  const deps = new Map<string, Set<string>>();
  for (const m of metas) {
    const set = new Set<string>();
    for (const fk of m.foreignKeys) {
      const ref = fk.referencedEntityMetadata.tableName;
      if (ref !== m.tableName && names.has(ref)) set.add(ref);
    }
    deps.set(m.tableName, set);
  }

  const order = new Map<string, number>();
  const pending = new Set(names);
  let level = 0;
  while (pending.size) {
    const ready = [...pending]
      .filter((n) => [...deps.get(n)!].every((d) => order.has(d)))
      .sort();
    const batch = ready.length ? ready : [...pending].sort();
    for (const n of batch) {
      order.set(n, level++);
      pending.delete(n);
    }
  }

  return metas
    .map((m) => ({
      name: m.tableName,
      scope: scopeOf(m),
      shopScoped: isShopScoped(m),
      dependsOn: [...deps.get(m.tableName)!].sort(),
      order: order.get(m.tableName)!,
      columns: m.columns
        .map((c) => ({
          name: c.databaseName,
          type: columnType(c),
          nullable: c.isNullable,
          array: !!c.isArray,
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => a.order - b.order);
}

/** Değişiklik günlüğü tutulacak tablolar (replikaya gitmeyenler dahil). */
export function capturedTables(dataSource: DataSource): string[] {
  return dataSource.entityMetadatas
    .filter(
      (m) =>
        m.tableType === 'regular' &&
        !NO_CAPTURE_TABLES.has(m.tableName) &&
        m.primaryColumns.length === 1 &&
        m.primaryColumns[0].databaseName === 'id',
    )
    .map((m) => m.tableName)
    .sort();
}

/**
 * Şema özeti: tablo + sütun ad/tipleri. Merkez ve replika aynı sürümdeyse
 * aynıdır; farklıysa ajan eşitlemeyi durdurur (önce güncelleme).
 */
export function schemaHash(tables: SyncTable[], digest: (s: string) => string): string {
  const text = tables
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((t) => `${t.name}(${t.columns.map((c) => `${c.name}:${c.type}${c.array ? '[]' : ''}`).join(',')})`)
    .join(';');
  return digest(text);
}
