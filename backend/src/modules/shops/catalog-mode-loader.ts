import { DataSource } from 'typeorm';
import { rememberCatalogMode } from '../../common/shop/catalog-mode';

/** Açılışta bütün işletmelerin katalog kipini belleğe alır (bkz. common/shop/catalog-mode.ts). */
export async function loadCatalogModes(dataSource: DataSource): Promise<number> {
  const rows: { id: string; catalog_mode: string | null }[] = await dataSource.query(
    `SELECT id, catalog_mode FROM shops`,
  );
  for (const r of rows) rememberCatalogMode(r.id, r.catalog_mode);
  return rows.length;
}
