import { ShopContext } from '../shop/shop-context';
import { hasTiedLines, sortLines, stampLines } from './line-order';

describe('kalem sırası', () => {
  it('damgalanan kalemler karışık gelse de girildikleri sırada dizilir', () => {
    const lines = stampLines(['A', 'B', 'C', 'D'].map((name) => ({ name })));
    expect(hasTiedLines(lines)).toBe(false);
    const read = [lines[3], lines[1], lines[0], lines[2]];
    sortLines(read);
    expect(read.map((l) => l.name).join('')).toBe('ABCD');
  });

  it('eski kayıtlarda (aynı an) ve zamanı seçilmemiş kalemlerde gelen sıra korunur', () => {
    const at = new Date();
    const old = ['C', 'A', 'B'].map((name) => ({ name, createdAt: at }));
    expect(hasTiedLines(old)).toBe(true);
    sortLines(old);
    expect(old.map((l) => l.name).join('')).toBe('CAB');
    const partial: { name: string; createdAt?: Date }[] = [{ name: 'B' }, { name: 'A' }];
    sortLines(partial);
    expect(partial.map((l) => l.name).join('')).toBe('BA');
    expect(() => sortLines(undefined)).not.toThrow();
  });

  it('yerel sunucudaki işlem sırası merkeze taşınır: aynı satırlar aynı sırayla işlenir', () => {
    const rows = (s: string) => [...s].map((id) => ({ id }));
    const capture = { inserted: [], docNos: {} as Record<string, string> };
    ShopContext.run({ sync: { capture } }, () => {
      expect(ShopContext.keepOrder('teklif', rows('CAB')).map((r) => r.id).join('')).toBe('CAB');
    });
    ShopContext.run(
      { sync: { replay: { replicaId: 'r', actor: 'user', clientIds: {}, docNos: capture.docNos }, capture: { inserted: [], docNos: {} } } },
      () => {
        // Merkez aynı kalemleri başka sırayla okudu, araya da yerelde olmayan bir kalem girdi.
        expect(ShopContext.keepOrder('teklif', rows('ABXC')).map((r) => r.id).join('')).toBe('CABX');
      },
    );
    expect(ShopContext.keepOrder('teklif', rows('BA')).map((r) => r.id).join('')).toBe('BA');
  });
});
