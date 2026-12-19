import { Logger } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { ShopContext } from '../../common/shop/shop-context';
import { MaterialPlate } from './entities/material-plate.entity';
import { MaterialTemplate } from './entities/material-template.entity';
import { derivePlateName, deriveTemplateName, UsedSize } from './plate-name.util';

const logger = new Logger('UsedSizeNames');

export interface UsedSizeNamesResult {
  /** Adı artık ürün türünden üretilen stoksuz teklif kalemi. */
  autoNamed: number;
  /** Malzeme adı kullanılan ebatla yeniden yazılan cari hareketi. */
  ledger: number;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const plainDim = (v: unknown) => String(Math.round(Number(v) * 100) / 100).replace('.', ',');

/**
 * Açıklamadaki stoktaki adı (adaylardan ilk bulunanı) kullanılan ebatlı adla (`next`) değiştirir. Ad hemen
 * ardından "x", rakam, nokta ya da ")" gelmeyen yerde eşleşir: ebatsız eski ad ("… 3.00") yeni adın öneki
 * olduğundan ikinci çalışmada yeniden eşleşmez; işleme başlığındaki "İşleme (Pleksi):" atlanır. Bulunamazsa
 * açıklama olduğu gibi kalır.
 */
export function replaceName(description: string, olds: string[], next: string): string {
  for (const old of olds) {
    if (!old || old === next) continue;
    const re = new RegExp(`${escapeRe(old)}(?![x0-9.)])`);
    if (re.test(description)) return description.replace(re, () => next);
  }
  return description;
}

/** Stoksuz kalemde eski (saklı) ad türün otomatik adı mıydı? Elle değiştirilmiş ad serbest kalır. */
export function isAutoTemplateName(itemName: string, t: MaterialTemplate, w?: unknown, h?: unknown): boolean {
  const n = itemName.trim().replace(/\s+/g, ' ');
  const names = new Set([t.name, deriveTemplateName(t)].filter(Boolean).map((x) => x.trim()));
  if (names.has(n)) return true;
  if (w != null && h != null) {
    for (const base of names) {
      for (const dims of [`${w}×${h}`, `${Number(w)}×${Number(h)}`, `${plainDim(w)}×${plainDim(h)}`]) {
        if (n === `${base} (${dims} mm)`) return true;
      }
    }
  }
  return false;
}

/**
 * Bir kez çalışan geçiş (işaret: `stocktrack_once`), eski verileri yeni ad kurallarına taşır; hiçbir bilgi
 * silinmez:
 *  1. Ürün türü seçilmiş stoksuz teklif kalemlerinde ad türün otomatik adıysa `name_auto` işaretlenir: ad
 *     bundan sonra türden üretilir; saklı ad yalnız yedektir. Elle değiştirilmiş adlara dokunulmaz.
 *  2. Satış ve işleme cari hareketlerinde malzeme adı, stoktaki tabakanın ebadı yerine KULLANILAN ebatla
 *     yazılır. İlk açıklama `original_description` sütununda saklanır. Ad bulunamazsa açıklama değişmez.
 */
export async function migrateUsedSizeNames(dataSource: DataSource): Promise<UsedSizeNamesResult | null> {
  await dataSource.query(
    `CREATE TABLE IF NOT EXISTS stocktrack_once (key varchar(80) PRIMARY KEY, done_at timestamptz NOT NULL DEFAULT now())`,
  );
  const KEY = 'used-size-names-v1';
  const done = await dataSource.query(`SELECT 1 FROM stocktrack_once WHERE key = $1`, [KEY]);
  if (done.length) return null;
  const res = await ShopContext.unscoped(() =>
    dataSource.transaction(async (m) => {
      await m.query(`SELECT set_config('stocktrack.sync_origin', 'upstream', true)`);
      const autoNamed = await markAutoNamed(m);
      const ledger = (await rewriteLedger(m, 'sale')) + (await rewriteLedger(m, 'processing'));
      await m.query(`INSERT INTO stocktrack_once (key) VALUES ($1) ON CONFLICT DO NOTHING`, [KEY]);
      return { autoNamed, ledger };
    }),
  );
  if (res.autoNamed || res.ledger) {
    logger.log(`Ad geçişi: ${res.autoNamed} stoksuz kalem türden adlandı, ${res.ledger} cari hareketinde ebat düzeltildi.`);
  }
  return res;
}

async function markAutoNamed(m: EntityManager): Promise<number> {
  const rows: { id: string; item_name: string | null; template_id: string; width_mm: string | null; height_mm: string | null }[] =
    await m.query(
      `SELECT id, item_name, template_id, width_mm, height_mm FROM quote_items
        WHERE template_id IS NOT NULL AND plate_id IS NULL AND new_material IS NULL
          AND line_kind <> 'service' AND name_auto = false`,
    );
  if (!rows.length) return 0;
  const templates = await m.find(MaterialTemplate, { where: { id: In([...new Set(rows.map((r) => r.template_id))]) }, withDeleted: true });
  const byId = new Map(templates.map((t) => [t.id, t]));
  const ids: string[] = [];
  for (const r of rows) {
    const t = byId.get(r.template_id);
    if (!t) continue;
    if (!r.item_name?.trim() || isAutoTemplateName(r.item_name, t, r.width_mm, r.height_mm)) ids.push(r.id);
  }
  if (ids.length) await m.query(`UPDATE quote_items SET name_auto = true WHERE id = ANY($1)`, [ids]);
  return ids.length;
}

interface SizedLine {
  plateId?: string | null;
  widthMm?: unknown;
  heightMm?: unknown;
  billingUnit?: string | null;
}

async function rewriteLedger(m: EntityManager, source: 'sale' | 'processing'): Promise<number> {
  const entries: { id: string; shop_id: string; source_id: string; description: string | null }[] = await m.query(
    `SELECT id, shop_id, source_id, description FROM customer_ledger_entries
      WHERE source_type = $1 AND source_id IS NOT NULL AND description IS NOT NULL AND original_description IS NULL`,
    [source],
  );
  if (!entries.length) return 0;
  const sourceIds = [...new Set(entries.map((e) => e.source_id))];
  const lines = new Map<string, SizedLine[]>();
  if (source === 'sale') {
    const rows: (SizedLine & { sale_id: string })[] = await m.query(
      `SELECT sale_id, plate_id AS "plateId", width_mm AS "widthMm", height_mm AS "heightMm", billing_unit AS "billingUnit"
         FROM sale_items WHERE sale_id::text = ANY($1) AND plate_id IS NOT NULL ORDER BY created_at`,
      [sourceIds],
    );
    for (const r of rows) lines.set(r.sale_id, [...(lines.get(r.sale_id) ?? []), r]);
  } else {
    const rows: (SizedLine & { id: string })[] = await m.query(
      `SELECT id, plate_id AS "plateId", width_mm AS "widthMm", height_mm AS "heightMm", billing_unit AS "billingUnit"
         FROM processing_jobs WHERE id::text = ANY($1) AND plate_id IS NOT NULL`,
      [sourceIds],
    );
    for (const r of rows) lines.set(r.id, [r]);
  }
  const plateIds = [...new Set([...lines.values()].flat().map((l) => l.plateId!))];
  if (!plateIds.length) return 0;
  const plates = await m.find(MaterialPlate, { where: { id: In(plateIds) }, withDeleted: true });
  const plateById = new Map(plates.map((p) => [p.id, p]));
  let changed = 0;
  for (const e of entries) {
    let desc = e.description!;
    for (const l of lines.get(e.source_id) ?? []) {
      const plate = plateById.get(l.plateId!);
      if (!plate) continue;
      // Ölçü yoksa (tabakanın tamamı) stoktaki ebat kullanılmıştır.
      const used: UsedSize = {
        widthMm: (l.widthMm as number | null) ?? plate.widthMm,
        heightMm: (l.heightMm as number | null) ?? plate.heightMm,
        unit: l.billingUnit,
      };
      // Satış anındaki ad bilinmez (tabaka sonradan kesilip küçülmüş olabilir): bugünkü ad, türün
      // varsayılan ebatlı ve ebatsız biçimleri sırayla aranır.
      const [olds, next] = ShopContext.forShop(e.shop_id, () => {
        const dflt = plate.template?.defaultSize;
        const simpleName = !!plate.template?.category?.name && plate.name === plate.template.category.name.trim();
        const candidates = simpleName
          ? [plate.name]
          : [
              plate.name,
              dflt ? derivePlateName(plate, dflt) : '',
              derivePlateName({
                ...plate,
                sizeId: plate.sizeId ?? 'x',
                template: plate.template ? { ...plate.template, defaultSizeId: null, defaultSize: null } : null,
              }),
            ];
        return [candidates, plate.usedName(used)] as [string[], string];
      });
      desc = replaceName(desc, [...new Set(olds)], next);
    }
    if (desc !== e.description) {
      await m.query(
        `UPDATE customer_ledger_entries SET original_description = description, description = $2 WHERE id = $1`,
        [e.id, desc],
      );
      changed++;
    }
  }
  return changed;
}
