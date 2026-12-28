import type { ObjectLiteral, Repository } from 'typeorm';

/**
 * Okunan satırı düzenler, yalnız DEĞİŞEN sütunları yazar. Birçok bölümün paylaştığı tek satırlık ayar kayıtlarında
 * `save(satır)` kullanılmaz: `save` satırı yeniden okuyup elindekiyle karşılaştırır, arada başka bölümün yazdığı
 * değeri "değişmiş" sanıp eskisine çevirirdi (iki bölüm aynı anda kaydedilince biri kayboluyordu).
 */
export async function updateColumns<T extends ObjectLiteral & { id: string }>(
  repo: Pick<Repository<T>, 'update'>,
  row: T,
  edit: (row: T) => void,
): Promise<void> {
  const before = { ...row };
  edit(row);
  await writeChanged(repo, before, row);
}

/** `updateColumns` gibi; düzenleme uzun sürüp başka işlerle iç içeyse satırın okunduğu andaki kopyası (`before`) verilir. */
export async function writeChanged<T extends ObjectLiteral & { id: string }>(
  repo: Pick<Repository<T>, 'update'>,
  before: Partial<T>,
  row: T,
): Promise<void> {
  const patch = Object.fromEntries(Object.entries(row).filter(([k, v]) => v !== undefined && v !== before[k]));
  if (Object.keys(patch).length) await repo.update(row.id, patch as never);
}
