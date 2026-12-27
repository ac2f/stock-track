import type { DeepPartial, FindOptionsWhere, Repository } from 'typeorm';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';
import type { BaseEntity } from '../entities/base.entity';
import { definedFields } from './defined-fields.util';

/**
 * Yeni kayıt; aynı anahtarla (ad, kod, plaka, IBAN …) SİLİNMİŞ bir kayıt varsa o geri açılır.
 *
 * Tekil dizinler silinenleri de kapsar: silinen "Kira" türü ya da araç aynı adla bir daha eklenemiyor, kullanıcı
 * listede göremediği bir kayıt için "zaten var" hatası alıyordu. Geri açılan kayıt yeni bilgilerle yazılır; verilmeyen
 * alanlar eski kayıttan kalmaz. Duran bir kayıtla çakışma eskisi gibi 409'dur.
 */
export async function createOrRevive<T extends BaseEntity>(repo: Repository<T>, data: object, keys: (keyof T & string)[]): Promise<T> {
  const given = data as Partial<T>;
  const where = Object.fromEntries(keys.map((k) => [k, given[k]])) as FindOptionsWhere<T>;
  const old = keys.every((k) => given[k] != null) ? await repo.findOne({ where, withDeleted: true, loadEagerRelations: false }) : null;
  if (!old?.deletedAt) return repo.save(repo.create(data as DeepPartial<T>));

  const blank: Record<string, unknown> = {};
  for (const c of repo.metadata.columns) {
    if (c.isPrimary || c.isCreateDate || c.isUpdateDate || c.isDeleteDate || c.propertyName === 'shopId') continue;
    if (c.isNullable) blank[c.propertyName] = null;
    else if (c.default !== undefined && typeof c.default !== 'function') blank[c.propertyName] = c.default;
  }
  await repo.update(old.id, { ...blank, ...definedFields(given), deletedAt: null } as unknown as QueryDeepPartialEntity<T>);
  return repo.findOneOrFail({ where: { id: old.id } as FindOptionsWhere<T> });
}

/**
 * Düzenlemede yeni anahtar (ad, kod, IBAN …) SİLİNMİŞ bir kayıtta duruyorsa onu serbest bırakır: silinen kaydın
 * anahtarına "(silinmiş …)" eklenir. Yoksa kullanıcı, listede göremediği kayıt için "zaten var" hatası alıyordu.
 * Duran bir kayıtla çakışma eskisi gibi 409'dur.
 */
export async function releaseDeletedKey<T extends BaseEntity>(repo: Repository<T>, id: string, next: object, key: keyof T & string): Promise<void> {
  const value = (next as Partial<T>)[key];
  if (value == null) return;
  const where = { [key]: value } as FindOptionsWhere<T>;
  const old = await repo.findOne({ where, withDeleted: true, loadEagerRelations: false });
  if (!old?.deletedAt || old.id === id) return;
  await repo.update(old.id, { [key]: `${String(value)} (silinmiş ${old.id.slice(0, 8)})` } as unknown as QueryDeepPartialEntity<T>);
}
