import { EntityManager, FindOptionsWhere } from 'typeorm';
import { MaterialTemplate } from './entities/material-template.entity';
import { deriveTemplateName } from './plate-name.util';

/**
 * Ürün türlerinin saklı adını özelliklerinden yeniden üretir (arama ve sıralama saklı adla yapılır).
 * Tür açılınca/değişince ve adı ada giren katalog kaydı (tür, marka, renk, ebat, kalınlık) değişince
 * çağrılır. Yalnız adı değişenler yazılır. Dönen: adı değişen tür sayısı.
 */
export async function refreshTemplateNames(
  manager: EntityManager,
  where: FindOptionsWhere<MaterialTemplate> | FindOptionsWhere<MaterialTemplate>[],
): Promise<number> {
  const rows = await manager.find(MaterialTemplate, { where, withDeleted: true });
  let changed = 0;
  for (const t of rows) {
    const name = deriveTemplateName(t);
    if (t.name === name) continue;
    await manager.update(MaterialTemplate, { id: t.id }, { name });
    t.name = name;
    changed++;
  }
  return changed;
}
