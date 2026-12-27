import { EntityManager, In } from 'typeorm';
import { ShopContext } from '../../common/shop/shop-context';
import { MaterialPlate } from './entities/material-plate.entity';
import { MaterialTemplate } from './entities/material-template.entity';
import { lineMaterialName } from './line-name';

type Row = Record<string, unknown>;

/** Ham SQL satırında adı üretmek için okunacak sütunlar (alias'lı seçilir). */
export interface LineNameRow {
  shopId: string;
  plateId?: string | null;
  templateId?: string | null;
  nameAuto?: boolean | null;
  itemName?: string | null;
  widthMm?: number | string | null;
  heightMm?: number | string | null;
  billingUnit?: string | null;
}

/**
 * Ham SQL ile okunan kalemlerin adları. Malzemenin adı veritabanında DURMAZ (material_plates.name eski,
 * boş bir sütundur); her zaman alanlarından üretilir. Bu yüzden SQL'de `mp.name` okunmaz, adlar buradan
 * alınır: ekranlardaki, belgelerdeki adla aynıdır (kullanılan ebat ve işletmenin katalog kipi dahil).
 * Silinmiş malzemenin adı da görünür. Satırlar farklı işletmelerden olabilir (müşteri paneli).
 */
export async function loadLineNames(em: EntityManager, lines: LineNameRow[], fallback: string): Promise<string[]> {
  const ids = (pick: (l: LineNameRow) => string | null | undefined) => [...new Set(lines.map(pick).filter((v): v is string => !!v))];
  const plateIds = ids((l) => l.plateId);
  const templateIds = ids((l) => (l.nameAuto && !l.plateId ? l.templateId : null));
  const [plates, templates] = await ShopContext.unscoped(async () => [
    plateIds.length ? await em.find(MaterialPlate, { where: { id: In(plateIds) }, withDeleted: true }) : [],
    templateIds.length ? await em.find(MaterialTemplate, { where: { id: In(templateIds) }, withDeleted: true }) : [],
  ]);
  const plateOf = new Map(plates.map((p) => [p.id, p]));
  const templateOf = new Map(templates.map((t) => [t.id, t]));
  return lines.map((l) => {
    // Kimlik başka işletmenin kaydına işaret ediyorsa adı kullanılmaz.
    const plate = l.plateId ? plateOf.get(l.plateId) : undefined;
    const template = l.templateId ? templateOf.get(l.templateId) : undefined;
    return ShopContext.forShop(l.shopId, () =>
      lineMaterialName(
        {
          ...l,
          plate: plate?.shopId === l.shopId ? plate : null,
          template: template?.shopId === l.shopId ? template : null,
        },
        fallback,
      ),
    );
  });
}

/** İşin adını üretmek için `processing_jobs j` satırından okunacak sütunlar (bkz. withJobNames). */
export const JOB_NAME_COLS = `j.title AS job_title, j.plate_id AS job_plate_id, j.width_mm AS job_width_mm,
  j.height_mm AS job_height_mm, j.billing_unit AS job_billing_unit, j.shop_id AS job_shop_id`;

/** JOB_NAME_COLS ile okunan satırlara `job_name` ekler; işe bağlı olmayan satırda null kalır. */
export async function withJobNames<T extends Row>(em: EntityManager, rows: T[], fallback = 'İş'): Promise<(T & { job_name: string | null })[]> {
  const jobs = rows.filter((r) => r.job_shop_id);
  const names = await loadLineNames(
    em,
    jobs.map((r) => ({
      shopId: String(r.job_shop_id),
      plateId: r.job_title ? null : (r.job_plate_id as string | null),
      itemName: r.job_title as string | null,
      widthMm: r.job_width_mm as string | null,
      heightMm: r.job_height_mm as string | null,
      billingUnit: r.job_billing_unit as string | null,
    })),
    fallback,
  );
  const nameOf = new Map<T, string>(jobs.map((r, i) => [r, names[i]]));
  return rows.map((r) => ({ ...r, job_name: nameOf.get(r) ?? null }));
}
