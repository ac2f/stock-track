import { MaterialPlate } from './entities/material-plate.entity';
import { MaterialTemplate } from './entities/material-template.entity';
import { derivePlateName, deriveTemplateName, plateKindName } from './plate-name.util';
import { nameWithoutCategory } from './catalog-names-migration';
import { ShopContext } from '../../common/shop/shop-context';
import { clearCatalogModes, rememberCatalogMode } from '../../common/shop/catalog-mode';

const tpl = {
  defaultSizeId: 'size-1',
  defaultSize: { widthMm: '1220.00', heightMm: '2440.00' },
  category: { name: 'Pleksi' },
};

describe('plaka adı (türetilir, saklanmaz)', () => {
  it('ön yüzdeki eski önerinin AYNISI: tür + marka[renk kod] + kalınlık x ebat', () => {
    expect(
      derivePlateName({ brand: 'Akpolimer', color: 'Kırmızı', colorCode: 'K-1', thicknessMm: '3.00', sizeId: 'size-1', template: tpl }),
    ).toBe('Pleksi Akpolimer[Kırmızı K-1] 3.00x1220.00x2440.00');
  });

  it('eksik alanlar "—" olur; kalemin hiç ebadı yoksa "x—x—"', () => {
    expect(derivePlateName({ sizeId: null, template: { category: { name: 'MDF' } } })).toBe('MDF —[—] —x—x—');
    expect(derivePlateName({ brand: 'X', color: 'Beyaz', thicknessMm: '2.00', sizeId: null })).toBe('X[Beyaz] 2.00x—x—');
  });

  it('düz sayı iki ondalığa tamamlanır (veritabanı biçimiyle aynı)', () => {
    expect(derivePlateName({ brand: 'A', thicknessMm: 3, sizeId: null })).toBe('A[—] 3.00x—x—');
  });

  it('ebat şablonunkinden farklıysa ya da şablon yüklü değilse YANLIŞ değer yazılmaz (ebat atlanır)', () => {
    expect(derivePlateName({ brand: 'A', thicknessMm: '3.00', sizeId: 'baska', template: tpl })).toBe('Pleksi A[—] 3.00');
    expect(derivePlateName({ brand: 'A', thicknessMm: '3.00', sizeId: 'size-1' })).toBe('A[—] 3.00');
  });

  it('açık ebat verilirse (oluştururken katalogdan) o kullanılır', () => {
    expect(
      derivePlateName({ brand: 'A', thicknessMm: '3.00', sizeId: 'z' }, { widthMm: '1000.00', heightMm: '500.00' }),
    ).toBe('A[—] 3.00x1000.00x500.00');
  });

});

describe('MaterialPlate.name (getter + toJSON)', () => {
  const make = (over: Partial<MaterialPlate>) =>
    Object.assign(new MaterialPlate(), { brand: 'Akpolimer', color: 'Şeffaf', thicknessMm: '3.00', sizeId: 'size-1', template: tpl }, over);

  it('ad HER ZAMAN türetilir: eski elle yazılmış ad (sütunda kalmış olsa da) görünmez', () => {
    expect(make({ customName: null }).name).toBe('Pleksi Akpolimer[Şeffaf] 3.00x1220.00x2440.00');
    expect(make({ customName: 'Özel ad' }).name).toBe('Pleksi Akpolimer[Şeffaf] 3.00x1220.00x2440.00');
  });

  it('marka değişince ad kendiliğinden güncel kalır (saklı kopya eskimez)', () => {
    const p = make({ customName: null });
    p.brand = 'Yeni Marka';
    expect(p.name).toContain('Yeni Marka[');
  });

  it('API çıktısı: name var, ham sütun (customName) yok', () => {
    const json = JSON.parse(JSON.stringify(make({ customName: null })));
    expect(json.name).toBe('Pleksi Akpolimer[Şeffaf] 3.00x1220.00x2440.00');
    expect('customName' in json).toBe(false);
  });
});

describe('ürün türü adı (özelliklerden üretilir)', () => {
  it('tür + marka + renk kodu + kalınlık + ebat + alt tür; olmayan atlanır', () => {
    expect(
      deriveTemplateName({
        category: { name: 'Pleksi' },
        defaultBrand: { name: 'Akpolimer' },
        defaultColor: { name: 'Beyaz', code: 'K-1' },
        defaultThickness: { valueMm: '2.80' },
        defaultSize: { widthMm: '1220.00', heightMm: '2440.00' },
        defaultVariant: ' Dökme ',
      }),
    ).toBe('Pleksi Akpolimer Beyaz K-1 2,8 mm 1220×2440 Dökme');
    expect(deriveTemplateName({ category: { name: 'Alüminyum Kompozit' } })).toBe('Alüminyum Kompozit');
    expect(deriveTemplateName({ category: { name: 'Folyo' }, defaultVariant: '641' })).toBe('Folyo 641');
  });

  it('tür adıyla aynı marka bir kez yazılır; hiç bilgi yoksa boş kalmaz', () => {
    expect(deriveTemplateName({ category: { name: 'Dekota' }, defaultBrand: { name: 'DEKOTA' }, defaultThickness: { valueMm: 3 } })).toBe(
      'Dekota 3 mm',
    );
    expect(deriveTemplateName({})).toBe('Ürün türü');
  });

  it('eski ad → alt tür: tür öneki atılır, adın aynısı ise boş', () => {
    expect(nameWithoutCategory('Folyo 641', 'Folyo')).toBe('641');
    expect(nameWithoutCategory('folyo  641', 'Folyo')).toBe('641');
    expect(nameWithoutCategory(' Folyo ', 'Folyo')).toBe('');
    expect(nameWithoutCategory('Beyaz Folyo', 'Folyo')).toBe('Beyaz Folyo');
    expect(nameWithoutCategory('Folyolu', 'Folyo')).toBe('Folyolu');
  });
});

describe('basit katalog kipi: yalnız tür adı görünür', () => {
  const SHOP = '00000000-0000-4000-8000-000000000001';
  afterEach(() => clearCatalogModes());
  const plate = () =>
    Object.assign(new MaterialPlate(), { brand: 'Alucobond', color: 'Antrasit', thicknessMm: '4.00', sizeId: null, template: { category: { name: 'Alüminyum Kompozit' } } });
  const template = () =>
    Object.assign(new MaterialTemplate(), { name: 'Alüminyum Kompozit Alucobond 4 mm', category: { name: 'Alüminyum Kompozit' } });

  it('basit kipte kalem ve tür adı = tür; ayrıntılı kipte ayrıntılı ad; veri değişmez', () => {
    rememberCatalogMode(SHOP, 'simple');
    ShopContext.forShop(SHOP, () => {
      expect(plate().name).toBe('Alüminyum Kompozit');
      expect(JSON.parse(JSON.stringify(plate())).name).toBe('Alüminyum Kompozit');
      expect(JSON.parse(JSON.stringify(template())).name).toBe('Alüminyum Kompozit');
      expect(plate().brand).toBe('Alucobond');
    });
    rememberCatalogMode(SHOP, 'detailed');
    ShopContext.forShop(SHOP, () => {
      expect(plate().name).toBe('Alüminyum Kompozit Alucobond[Antrasit] 4.00x—x—');
      expect(JSON.parse(JSON.stringify(template())).name).toBe('Alüminyum Kompozit Alucobond 4 mm');
    });
  });

  it('kipi bilinmeyen işletme ve dükkân bağlamı yoksa ayrıntılı ad (bilgi gizlenmez)', () => {
    expect(plate().name).toContain('Alucobond');
    ShopContext.forShop(SHOP, () => expect(plate().name).toContain('Alucobond'));
  });
});

describe('plateKindName: ebatsız ad', () => {
  const pleksi = (sizeId: string | null) => ({
    brand: 'Akpolimer', color: 'Şeffaf', colorCode: 'K-1', thicknessMm: '3.00', sizeId,
    template: { defaultSizeId: 's1', defaultSize: { widthMm: '1220.00', heightMm: '2440.00' }, category: { name: 'Pleksi' } },
  });
  it('varsayılan, başka ya da boş ebatlı tabakalar aynı adı alır', () => {
    for (const size of ['s1', 's2', null]) expect(plateKindName(pleksi(size))).toBe('Pleksi Akpolimer[Şeffaf K-1] 3.00');
  });
  it('basit katalogda yalnız tür', () => {
    expect(plateKindName(pleksi('s1'), true)).toBe('Pleksi');
  });
});
