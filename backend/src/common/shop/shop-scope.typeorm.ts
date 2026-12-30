import { ForbiddenException } from '@nestjs/common';
import {
  DataSource,
  EntityManager,
  EntityMetadata,
  EntitySubscriberInterface,
  InsertEvent,
  ObjectLiteral,
  QueryBuilder,
  UpdateEvent,
} from 'typeorm';
import { ColumnMetadata } from 'typeorm/metadata/ColumnMetadata';
import { MissingShopContextError, ShopContext } from './shop-context';
import { ShopScopedEntity } from './shop-scoped.entity';

/**
 * Dükkân süzgeci: dükkâna bağlı (`shopId` sütunu olan) her tablonun okuma,
 * güncelleme ve silme sorgusuna `shop_id = <bağlamdaki dükkân>` koşulunu
 * TypeORM'un kendisi ekler — `find`, `count`, sorgu kurucu, `increment`,
 * `softDelete` ... hepsi aynı noktadan (`createWhereExpression`) geçer.
 *
 * Böylece servislerin tek tek `where: { shopId }` yazması gerekmez; biri
 * unutulsa bile başka dükkânın verisi okunamaz. Bağlam yoksa sorgu hata
 * verir. TypeORM'un soft-delete için `deleted_at IS NULL` eklediği yerle
 * aynı yerdir.
 *
 * Kapsam: ana tablo. Birleştirilen (join) ilişkiler aynı dükkândan geldiği
 * için ayrıca süzülmez; yazarken başka dükkânın kaydına bağlanmayı
 * ShopScopeSubscriber engeller. Ham SQL (`query()`) süzülmez — oralarda
 * koşul elle yazılır.
 */

const SCOPED_QUERY_TYPES = new Set([
  'select',
  'update',
  'delete',
  'soft-delete',
  'restore',
]);

const PATCHED = Symbol.for('stocktrack.shopScopePatched');

const scopedCache = new WeakMap<EntityMetadata, ColumnMetadata | null>();

/**
 * Dükkâna bağlı tablonun `shop_id` sütunu; tablo dükkâna bağlı değilse null.
 * Ölçüt sütun adı değil, varlığın ShopScopedEntity'den türemesidir (ör.
 * dükkân üyeliği tablosunda da `shopId` vardır ama o süzülmez).
 */
function shopColumn(metadata: EntityMetadata): ColumnMetadata | null {
  let column = scopedCache.get(metadata);
  if (column === undefined) {
    const target = metadata.target;
    const scoped =
      typeof target === 'function' && target.prototype instanceof ShopScopedEntity;
    column = scoped ? metadata.findColumnWithPropertyName('shopId') ?? null : null;
    scopedCache.set(metadata, column);
  }
  return column;
}

/** Bu sorgu kurucunun ana tablosu için eklenecek koşul (yoksa null). */
function shopCondition(qb: QueryBuilder<ObjectLiteral>): string | null {
  const map = qb.expressionMap;
  const alias = map.mainAlias;
  if (!alias?.hasMetadata) return null;
  if (!SCOPED_QUERY_TYPES.has(map.queryType)) return null;
  const column = shopColumn(alias.metadata);
  if (!column) return null;

  const store = ShopContext.current();
  if (store?.unscoped) return null;
  const shopId = store?.shopId;
  if (!shopId) {
    throw new MissingShopContextError(`"${alias.metadata.tableName}" sorgusu`);
  }
  // Değer sorguya doğrudan yazılır: biçimi denetlenmiş bir UUID'dir.
  if (!ShopContext.isUuid(shopId)) {
    throw new MissingShopContextError(`geçersiz dükkân kimliği`);
  }
  const ref = map.aliasNamePrefixingEnabled
    ? `${qb.escape(alias.name)}.${qb.escape(column.databaseName)}`
    : qb.escape(column.databaseName);
  return `${ref} = '${shopId}'`;
}

/** TypeORM'a süzgeci takar. Birden çok çağrı zararsızdır. */
export function installShopQueryFilter(): void {
  const proto = QueryBuilder.prototype as unknown as Record<string | symbol, unknown>;
  if (proto[PATCHED]) return;
  const original = proto.createWhereExpression as (this: QueryBuilder<ObjectLiteral>) => string;
  if (typeof original !== 'function') {
    throw new Error('TypeORM QueryBuilder.createWhereExpression bulunamadı; dükkân süzgeci kurulamadı.');
  }
  proto.createWhereExpression = function patched(this: QueryBuilder<ObjectLiteral>): string {
    const sql = original.call(this);
    const condition = shopCondition(this);
    if (!condition) return sql;
    const trimmed = sql.trim();
    if (!trimmed) return ` WHERE ${condition}`;
    // Özgün ifade " WHERE <koşullar>" biçimindedir; olduğu gibi paranteze
    // alınır ki içindeki OR'lar yeni koşulu delmesin.
    const at = sql.indexOf(' WHERE ');
    if (at < 0) return `${sql} WHERE ${condition}`;
    const head = sql.slice(0, at);
    const body = sql.slice(at + ' WHERE '.length);
    return `${head} WHERE (${body}) AND ${condition}`;
  };
  proto[PATCHED] = true;
}

/**
 * Kayıt eklenirken dükkânı bağlamdan yazar; başka dükkâna yazmayı ve başka
 * dükkânın kaydına bağlanmayı (ör. X dükkânının teklifine Y dükkânının
 * müşterisi) reddeder.
 */
export class ShopScopeSubscriber implements EntitySubscriberInterface {
  async beforeInsert(event: InsertEvent<ObjectLiteral>): Promise<void> {
    const entity = event.entity;
    if (!entity || !shopColumn(event.metadata)) return;
    const store = ShopContext.current();
    const contextShop = store?.shopId;
    if (!entity.shopId) {
      if (!contextShop) {
        throw new MissingShopContextError(`"${event.metadata.tableName}" kaydı eklenirken`);
      }
      entity.shopId = contextShop;
    } else if (contextShop && entity.shopId !== contextShop) {
      throw new ForbiddenException('Başka bir dükkâna kayıt yazılamaz.');
    }
    await assertSameShopReferences(event.manager, event.metadata, entity, entity.shopId);
  }

  async beforeUpdate(event: UpdateEvent<ObjectLiteral>): Promise<void> {
    const entity = event.entity;
    if (!entity || !shopColumn(event.metadata)) return;
    const contextShop = ShopContext.current()?.shopId;
    const shopId = (entity.shopId as string | undefined) ?? contextShop;
    if (contextShop && entity.shopId && entity.shopId !== contextShop) {
      throw new ForbiddenException('Kayıt başka bir dükkâna taşınamaz.');
    }
    if (shopId) {
      await assertSameShopReferences(event.manager, event.metadata, entity, shopId);
    }
  }
}

/**
 * İlişkisi (``@ManyToOne``) tanımlanmamış, yalnız kimlik tutan sütunlar: tablo → sütun → gösterdiği dükkân tablosu.
 * Bunlar ilişki üst verisinde görünmediği için ayrıca sayılır; aksi halde (ör.) B dükkânının markası A dükkânının
 * malzeme türüne, B'nin teklif kalemi A'nın müşterisine bağlanabiliyordu.
 */
export const PLAIN_REFERENCES: Record<string, Record<string, string>> = {
  material_brands: { category_id: 'material_categories' },
  material_colors: { category_id: 'material_categories', brand_id: 'material_brands' },
  material_sizes: { category_id: 'material_categories' },
  material_thicknesses: { category_id: 'material_categories' },
  material_plates: {
    brand_id: 'material_brands',
    color_id: 'material_colors',
    size_id: 'material_sizes',
    thickness_id: 'material_thicknesses',
  },
  stock_levels: { owner_customer_id: 'customers' },
  stock_movements: { owner_customer_id: 'customers', warehouse_id: 'warehouses' },
  stock_counts: { warehouse_id: 'warehouses', category_id: 'material_categories' },
  stock_count_lines: { warehouse_id: 'warehouses' },
  quotes: { replaces_id: 'quotes', replaced_by_id: 'quotes', warehouse_id: 'warehouses', converted_sale_id: 'sales', discount_bundle_id: 'service_bundles', machine_id: 'machines' },
  quote_items: {
    material_owner_id: 'customers',
    template_id: 'material_templates',
    service_type_id: 'service_types',
    service_tier_id: 'service_tiers',
    machine_id: 'machines',
  },
  sale_items: { machine_id: 'machines' },
  processing_jobs: { quote_id: 'quotes', service_type_id: 'service_types', stage_id: 'job_stages' },
  recurring_jobs: { service_type_id: 'service_types' },
  // Saha ve üretim (modules/field): teklife/işe/aşamaya düz başvurular
  field_attachments: { quote_id: 'quotes', job_id: 'processing_jobs' },
  field_proofs: { quote_id: 'quotes', job_id: 'processing_jobs' },
  field_appointments: { quote_id: 'quotes', job_id: 'processing_jobs' },
  job_stage_history: { job_id: 'processing_jobs', to_stage_id: 'job_stages' },
  corel_cut_reports: { quote_id: 'quotes' },
  price_rules: { reference_entry_id: 'price_rule_entries' },
  quote_requests: { customer_id: 'customers', quote_id: 'quotes' },
  installment_plans: { sale_id: 'sales' },
  installments: { payment_id: 'payments' },
  installment_payments: { payment_id: 'payments' },
  cheques: { bank_account_id: 'bank_accounts' },
  customer_notice_log: { customer_id: 'customers' },
};

/** Kayıttaki dış anahtarlar (müşteri, plaka, depo ...) aynı dükkândan mı? */
async function assertSameShopReferences(
  manager: EntityManager,
  metadata: EntityMetadata,
  entity: ObjectLiteral,
  shopId: string,
): Promise<void> {
  // (tablo, kimlik) çiftleri: ilişkinin nesnesi de, aynı sütunun düz alanı da (biri değişip öbürü eski kalabilir:
  // yüklenmiş ilişki dururken `xId` değiştirilirse kaydedilen sütundur)
  const refs: [string, unknown][] = [];
  const relations = [
    ...metadata.manyToOneRelations,
    ...metadata.oneToOneRelations.filter((r) => r.isOwning),
  ];
  for (const relation of relations) {
    const target = relation.inverseEntityMetadata;
    if (!shopColumn(target) || relation.joinColumns.length !== 1) continue;
    const joinColumn = relation.joinColumns[0];
    let value: unknown = joinColumn.getEntityValue(entity);
    if (value && typeof value === 'object') {
      value = (value as ObjectLiteral).id;
    }
    refs.push([target.tableName, value]);
    // (sütunun düz alanı doğrudan okunur: getEntityValue ilişki nesnesi varken onu döndürür)
    const plain = joinColumn.propertyName !== relation.propertyName ? entity[joinColumn.propertyName] : undefined;
    if (plain !== undefined) refs.push([target.tableName, plain]);
  }
  for (const [dbName, table] of Object.entries(PLAIN_REFERENCES[metadata.tableName] ?? {})) {
    const column = metadata.findColumnWithDatabaseName(dbName);
    if (column) refs.push([table, column.getEntityValue(entity)]);
  }

  const seen = new Set<string>();
  for (const [table, value] of refs) {
    if (!ShopContext.isUuid(value)) continue;
    const key = `${table}:${value}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const rows: { shop_id: string | null }[] = await manager.query(
      `SELECT "shop_id" FROM ${manager.connection.driver.escape(table)} WHERE "id" = $1`,
      [value],
    );
    // Bulunamadıysa veritabanının kendi dış anahtar kısıtı karar verir
    // (aynı kayıtta birlikte eklenen ilişkiler henüz yazılmamış olabilir).
    const refShop = rows[0]?.shop_id;
    if (refShop && refShop !== shopId) {
      throw new ForbiddenException(`Başka bir dükkânın kaydına bağlanılamaz (${table}).`);
    }
  }
}

const SUBSCRIBED = new WeakSet<DataSource>();

/** Süzgeci ve aboneyi verilen veri kaynağına kurar (uygulama + tohum CLI). */
export function installShopScope(dataSource: DataSource): void {
  installShopQueryFilter();
  if (SUBSCRIBED.has(dataSource)) return;
  dataSource.subscribers.push(new ShopScopeSubscriber());
  SUBSCRIBED.add(dataSource);
}
