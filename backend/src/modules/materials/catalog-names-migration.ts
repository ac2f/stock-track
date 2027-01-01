import { Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ShopContext } from '../../common/shop/shop-context';
import { normalizeName } from './catalog-key.util';
import { MaterialTemplate } from './entities/material-template.entity';
import { deriveTemplateName } from './plate-name.util';

const logger = new Logger('CatalogNames');

/** "Folyo 641" → "641" (tür adı öneki atılır); ad tür adının aynısıysa boş. */
export function nameWithoutCategory(name: string, category: string): string {
  const n = name.trim().replace(/\s+/g, ' ');
  const c = category.trim().replace(/\s+/g, ' ');
  const nn = normalizeName(n);
  const cn = normalizeName(c);
  if (nn === cn) return '';
  return cn && nn.startsWith(`${cn} `) ? n.slice(c.length + 1).trim() : n;
}

export interface CatalogNamesResult {
  /** Adı silinen stok kalemi (artık türetilir). */
  plates: number;
  /** Adı alt türe taşınan özelliksiz ürün türü. */
  variants: number;
  /** Adı yeniden üretilen ürün türü. */
  templates: number;
}

/**
 * Katalogda adlar elle yazılmaz; HER ZAMAN özelliklerden üretilir. Bu geçiş eski adları kaldırır:
 *
 * 1. Stok kalemlerinin elle yazılmış adı silinir (ad kalemin alanlarından türetilir).
 * 2. Hiçbir özelliği (marka, renk, ebat, kalınlık, alt tür) olmayan ürün türlerinde ayırt edici tek
 *    bilgi addı ("Folyo 641" / "Folyo 651"): adın tür öneki dışındaki kısmı ALT TÜRE taşınır ("641").
 *    Böylece türler birbirine karışmaz, kopya sayılmaz; görünen ad da aynı kalır ("Folyo 641").
 * 3. Bütün ürün türlerinin adı özelliklerinden yeniden üretilir.
 *
 * Her açılışta, her iki rolde (merkez ve yerel sunucu) çalışır; tekrar çalışması zararsızdır (silinecek ad,
 * taşınacak ad kalmaz; yalnız adı eskimiş türler yazılır). Değişiklik günlüğüne yazılmaz
 * (`sync_origin = upstream`): her sunucu aynı sonucu kendi veritabanında üretir, trafik doğmaz.
 */
export async function normalizeCatalogNames(dataSource: DataSource): Promise<CatalogNamesResult> {
  return ShopContext.unscoped(() =>
    dataSource.transaction(async (m) => {
      await m.query(`SELECT set_config('stocktrack.sync_origin', 'upstream', true)`);
      const res: [unknown[], number] = await m.query(`UPDATE material_plates SET name = NULL WHERE name IS NOT NULL`);
      const plates = Array.isArray(res) ? (res[1] ?? 0) : 0;

      // Stoğa girmemiş teklif kalemindeki elle yazılmış stok kodu: kodu stoğa girerken sistem verir.
      await m.query(`UPDATE quote_items SET new_material = new_material - 'sku' WHERE new_material ? 'sku'`);

      const bare: { id: string; name: string; category: string }[] = await m.query(
        `SELECT t.id, t.name, c.name AS category
           FROM material_templates t
           JOIN material_categories c ON c.id = t.category_id
          WHERE t.default_brand_id IS NULL AND t.default_color_id IS NULL
            AND t.default_size_id IS NULL AND t.default_thickness_id IS NULL
            AND coalesce(btrim(t.default_variant), '') = ''`,
      );
      let variants = 0;
      for (const t of bare) {
        const rest = nameWithoutCategory(t.name ?? '', t.category ?? '');
        if (!rest) continue;
        await m.query(`UPDATE material_templates SET default_variant = $2 WHERE id = $1`, [t.id, rest]);
        variants++;
      }

      let templates = 0;
      for (const t of await m.find(MaterialTemplate, { withDeleted: true })) {
        const name = deriveTemplateName(t);
        if (t.name === name) continue;
        await m.query(`UPDATE material_templates SET name = $2 WHERE id = $1`, [t.id, name]);
        templates++;
      }
      if (plates || variants || templates) {
        logger.log(
          `Katalog adları özelliklerden üretildi: ${plates} kalemin elle yazılmış adı silindi, ` +
            `${variants} türün adı alt türe taşındı, ${templates} türün adı yenilendi.`,
        );
      }
      return { plates, variants, templates };
    }),
  );
}
