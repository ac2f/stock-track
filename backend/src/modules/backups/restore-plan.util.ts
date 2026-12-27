/** Tam yedek sayılması için yapısı ve verisi dosyada bulunması gereken tablolar. */
const CORE_TABLES = ['users', 'customers', 'material_plates'];

export interface DumpInfo {
  /** pg_dump çıktısı ama son satırı yok: indirme ya da yazma yarıda kesilmiş. */
  truncated: boolean;
  /** Bütün veritabanının (yapı + veri) dökümü; tek tablonun ya da elle yazılmış SQL'in değil. */
  full: boolean;
}

/**
 * Yüklenen yedeği uygulamadan önce tanır. Kesik dosya önemlidir: psql, satır sonunda biten yarım
 * COPY'yi hatasız sayar; tablolar silinip bir kısmı doldurulur ve sonuç "başarılı" görünürdü.
 */
export function inspectDump(sql: Buffer): DumpInfo {
  const isDump = sql.subarray(0, 4096).includes('PostgreSQL database dump');
  const truncated = isDump && !sql.subarray(-4096).includes('PostgreSQL database dump complete');
  const full =
    isDump &&
    CORE_TABLES.every(
      (t) =>
        sql.includes(`CREATE TABLE public.${t} (`) &&
        (sql.includes(`\nCOPY public.${t} (`) || sql.includes(`\nINSERT INTO public.${t} `)),
    );
  return { truncated, full };
}

/**
 * Tam yedekten önce, aynı işlem içinde: şemadaki tablo, görünüm, sıra ve enum'ları kaldırır.
 * Yedeğin kendi DROP satırları yalnız kendi tablolarını bilir; yedekten sonra eklenmiş bir tablo
 * bunlara bağlıysa eski sürümün yedeği hiç yüklenemezdi. Uzantıların nesnelerine dokunmaz.
 */
export const CLEAR_SCHEMA_SQL = `SET lock_timeout = '30s';
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.relname, CASE c.relkind WHEN 'v' THEN 'VIEW' WHEN 'm' THEN 'MATERIALIZED VIEW' WHEN 'S' THEN 'SEQUENCE' ELSE 'TABLE' END AS kind
      FROM pg_class c
     WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm', 'S')
       AND pg_get_userbyid(c.relowner) = current_user
       AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = c.oid AND d.deptype = 'e')
     ORDER BY CASE c.relkind WHEN 'v' THEN 0 WHEN 'm' THEN 0 WHEN 'S' THEN 2 ELSE 1 END
  LOOP
    EXECUTE format('DROP %s IF EXISTS public.%I CASCADE', r.kind, r.relname);
  END LOOP;
  FOR r IN
    SELECT t.typname FROM pg_type t
     WHERE t.typnamespace = 'public'::regnamespace AND t.typtype = 'e'
       AND pg_get_userbyid(t.typowner) = current_user
       AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = t.oid AND d.deptype = 'e')
  LOOP
    EXECUTE format('DROP TYPE IF EXISTS public.%I CASCADE', r.typname);
  END LOOP;
END $$;
`;
