import { describe, expect, it } from 'vitest';
import type { ShopFeatureKey } from '../types';
import { NAV_ITEMS, visibleNav } from './nav';

const all = () => true;

describe('menü', () => {
  const items = (hasFeature: (f: ShopFeatureKey) => boolean, isOwner = false) =>
    visibleNav(all, false, 1, isOwner, hasFeature).flatMap((g) => g.items.map((i) => i.to));

  it('ilk grup telefonun alt çubuğuyla başlar; simge ve adres yinelenmez', () => {
    expect(visibleNav(all, true)[0].items.map((i) => i.to)).toEqual(['/plates', '/quotes', '/queue', '/payments', '/customers']);
    expect(new Set(NAV_ITEMS.map((i) => i.icon)).size).toBe(NAV_ITEMS.length);
    expect(new Set(NAV_ITEMS.map((i) => i.to)).size).toBe(NAV_ITEMS.length);
  });

  it('rehber özelliği kapalıysa Rehber menüde yok', () => {
    expect(items((f) => f !== 'directory')).not.toContain('/directory');
    expect(items(() => true)).toContain('/directory');
  });

  it('Çek/Senet yalnız gelişmiş mali özellikler açıksa görünür (varsayılan kapalı)', () => {
    expect(items((f) => f !== 'advancedFinance')).not.toContain('/cheques');
    expect(items(() => true)).toContain('/cheques');
    // Kapalıysa sistem sahibi de menüde görmez (özellik işletmedeki gerçek değere bağlı).
    expect(items((f) => f !== 'advancedFinance', true)).not.toContain('/cheques');
  });

  it('Vitrin bağlantısı her işletme kullanıcısında görünür (izin ya da özellik istemez)', () => {
    const none = visibleNav(() => false, false, 1, false, () => false).flatMap((g) => g.items.map((i) => i.to));
    expect(none).toContain('/vitrin');
  });

  it('işletmeler arası satış yalnız ticaret özelliği açıksa; tek dükkânlı işletmede de görünür', () => {
    expect(items((f) => f !== 'trade')).not.toContain('/shop-transfers');
    expect(items(() => true)).toContain('/shop-transfers');
  });

  it('işletmeler arası satış satış/satın alma/stok/ayar alanlarından birini görene açık', () => {
    const only = (m: string) =>
      visibleNav((x) => x === m, false, 1, false, () => true).flatMap((g) => g.items.map((i) => i.to));
    for (const m of ['sales', 'purchases', 'stock', 'settings']) expect(only(m)).toContain('/shop-transfers');
    expect(only('quotes')).not.toContain('/shop-transfers');
  });

  it('ürün türleri ve malzeme türleri tek "Katalog" öğesinde; katalog izni gerekir', () => {
    const all = items(() => true);
    expect(all).toContain('/catalog');
    expect(all).not.toContain('/material-templates');
    expect(all).not.toContain('/material-categories');
    const noCatalog = visibleNav((m) => m !== 'catalog', false, 1, false, () => true).flatMap((g) => g.items.map((i) => i.to));
    expect(noCatalog).not.toContain('/catalog');
  });

  it('Ayarlar menüsünün arama sözcüklerinde Corel geçmez', () => {
    const settings = visibleNav(all, false, 1, false, () => false)
      .flatMap((g) => g.items)
      .find((i) => i.to === '/settings')!;
    expect(`${settings.label} ${settings.title} ${settings.keywords ?? ''}`.toLowerCase()).not.toContain('corel');
  });

  it('Platform yalnız sistem sahibine', () => {
    expect(items(() => true, false)).not.toContain('/platform');
    expect(items(() => true, true)).toContain('/platform');
  });

  it('Vitrin, Yardım ve Veri ve gizlilik hiçbir izni olmayana da görünür', () => {
    const none = visibleNav(() => false, false, 1, false, () => false).flatMap((g) => g.items.map((i) => i.to));
    expect(none).toEqual(['/vitrin', '/privacy', '/help']);
  });
});

describe('gelen talepler menüsü', () => {
  it('özellik kapalıysa ya da teklif/müşteri alanı görülmüyorsa menüde yoktur', () => {
    const has = (groups: ReturnType<typeof visibleNav>) => groups.flatMap((g) => g.items).some((i) => i.to === '/customer-requests');
    expect(has(visibleNav((m) => m === 'quotes', false))).toBe(true);
    expect(has(visibleNav((m) => m === 'customers', false))).toBe(true);
    expect(has(visibleNav((m) => m === 'stock', false))).toBe(false);
    expect(has(visibleNav(() => true, true, 1, false, (f) => f !== 'customerRequests'))).toBe(false);
  });
});
