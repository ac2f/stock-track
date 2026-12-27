import 'reflect-metadata';
import { execSync } from 'child_process';
import { readFileSync } from 'fs';
import { join } from 'path';
import { clearCatalogModes, rememberCatalogMode } from '../../common/shop/catalog-mode';
import { MaterialPlate } from './entities/material-plate.entity';
import { MaterialTemplate } from './entities/material-template.entity';
import { loadLineNames, withJobNames } from './line-name.loader';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const template = { id: 't', shopId: A, category: { name: 'Pleksi' }, defaultThickness: { valueMm: 3 } };
const plate = Object.assign(new MaterialPlate(), {
  id: 'p', shopId: A, brand: 'Akpolimer', color: 'Şeffaf', thicknessMm: '3.00', measurementType: 'area', template,
});
const em = {
  find: async (e: unknown) => (e === MaterialPlate ? [plate] : e === MaterialTemplate ? [template] : []),
} as never;

describe('ham SQL satırlarında malzeme adı', () => {
  afterEach(() => clearCatalogModes());

  it('stoklu kalemin adı kullanılan ebatla üretilir', async () => {
    const [n] = await loadLineNames(em, [{ shopId: A, plateId: 'p', widthMm: '500.00', heightMm: '400.00', billingUnit: 'area' }], 'Kalem');
    expect(n).toBe('Pleksi Akpolimer[Şeffaf] 3.00x500.00x400.00');
  });

  it('işletmenin basit katalog kipine uyar', async () => {
    rememberCatalogMode(A, 'simple');
    const [n] = await loadLineNames(em, [{ shopId: A, plateId: 'p', widthMm: 500, heightMm: 400, billingUnit: 'area' }], 'Kalem');
    expect(n).toBe('Pleksi 500×400 mm');
  });

  it('stoksuz kalem türden ad alır; serbest ad yazıldığı gibi kalır; hiçbiri yoksa yedek', async () => {
    const names = await loadLineNames(
      em,
      [
        { shopId: A, templateId: 't', nameAuto: true, itemName: 'eski', widthMm: 500, heightMm: 400, billingUnit: 'area' },
        { shopId: A, itemName: 'Montaj' },
        { shopId: A },
      ],
      'Kalem',
    );
    expect(names).toEqual(['Pleksi 3 mm 500×400', 'Montaj', 'Kalem']);
  });

  it('başka işletmenin malzemesinin adı gösterilmez', async () => {
    expect(await loadLineNames(em, [{ shopId: B, plateId: 'p' }], 'Kalem')).toEqual(['Kalem']);
  });

  it('iş adı: başlık varsa başlık, yoksa malzeme; işe bağlı olmayan satır null', async () => {
    const rows = await withJobNames(em, [
      { job_shop_id: A, job_plate_id: 'p', job_title: 'Tabela yüzü' },
      { job_shop_id: null },
      { job_shop_id: A, job_plate_id: 'p', job_title: null, job_billing_unit: 'piece' },
    ]);
    expect(rows.map((r) => r.job_name)).toEqual(['Tabela yüzü', null, expect.stringContaining('Pleksi Akpolimer[Şeffaf]')]);
  });

  /** Sütun boştur (catalog-names-migration.ts): SQL'de okuyan ekran müşteriye "İş" / "Kalem" yazıyordu. */
  it('hiçbir sorgu material_plates.name sütununu görünen ad olarak okumaz', () => {
    const src = join(__dirname, '../..');
    const files = execSync(`grep -rl "material_plates mp" --include=*.ts ${src}`).toString().trim().split('\n');
    const bad = files.filter((f) => !f.endsWith('.spec.ts') && /\bmp\.name\b/.test(readFileSync(f, 'utf8')));
    expect(bad).toEqual([]);
  });
});
