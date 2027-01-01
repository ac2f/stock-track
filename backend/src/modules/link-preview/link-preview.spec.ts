import { previewHtml, previewOrigin } from './link-preview.html';
import { cardQuantity, LinkPreviewService } from './link-preview.service';
import { quoteCardSvg, renderQuoteCard } from './quote-card';

const view = {
  business: { name: 'Yıldız Reklam' }, quoteNo: 'TKF-2026-41', date: '2026-12-12T09:00:00Z', revisedAt: null as string | null,
  validUntil: '2026-12-30T09:00:00Z', currency: 'TRY', total: 12500, customerName: 'Gizli Müşteri', revision: 'abcdef0123456789',
  items: [{ name: 'Pleksi', kind: 'sale', quantity: 2, measure: { unit: 'area', value: 4 }, lineTotal: 777 }],
};
const service = (v: unknown = view) =>
  new LinkPreviewService(
    { publicView: async () => v } as never,
    { summary: async () => ({ businessName: 'Yıldız', name: 'Gizli Müşteri', currentBalance: 999 }) } as never,
    { detail: async () => ({ name: 'Yıldız', slug: 'yildiz', intro: null, province: 'İzmir', district: null, hasLogo: true }) } as never,
    { getLogo: async () => null } as never,
  );

describe('bağlantı önizlemesi', () => {
  it('teklif: tarih, kalem sayısı, toplam; müşteri adı yok', async () => {
    const p = await service().page('teklif', 'tok');
    expect(p.title).toBe('Yıldız Reklam · Teklif TKF-2026-41');
    expect(p.description).toMatch(/^Tarih 12\.12\.2026 · 1 kalem · ₺12\.500,00$/);
    expect(JSON.stringify(p)).not.toContain('Gizli');
  });
  it('revize edilmişse revize tarihi yazar', async () => {
    const p = await service({ ...view, revisedAt: '2026-12-15T09:00:00Z' }).page('teklif', 'tok');
    expect(p.description).toContain('Revize 15.12.2026');
  });
  it('portalda ad ve borç yazmaz', async () => {
    const p = await service().page('portal', 'tok');
    expect(JSON.stringify(p)).not.toMatch(/Gizli|999/);
  });
  it('geçersiz bağlantı ve bilinmeyen tür bilgi vermez', async () => {
    const s = new LinkPreviewService({ publicView: async () => Promise.reject(new Error('x')) } as never, {} as never, {} as never, {} as never);
    expect((await s.page('teklif', 'x')).title).toBe('Bağlantı');
    expect((await s.page('baska', 'x')).title).toBe('Bağlantı');
  });
  it('sayfa metni kaçışlanır; adres tam ve geçerliyse resim eklenir', () => {
    const p = { title: '<b>"x"', description: 'y', private: true, image: { path: '/r.png', width: 1, height: 1, large: true } };
    const html = previewHtml(p, previewOrigin('a.com', 'https, http'), '/teklif/t');
    expect(html).not.toContain('<b>');
    expect(html).toContain('content="https://a.com/api/v1/r.png"');
    expect(previewHtml(p, previewOrigin('a.com"><x', 'https'), '/t')).not.toContain('og:image');
  });
  it('miktar: tabakada adet, ruloda metre, gizliyse boş', () => {
    expect(cardQuantity(view.items[0])).toBe('2 adet');
    expect(cardQuantity({ kind: 'sale', quantity: 1, measure: { unit: 'length', value: 8.5 } })).toBe('8,5 m');
    expect(cardQuantity({ kind: 'service', quantity: 3, measure: { unit: 'area', value: 3 } })).toBe('3 m²');
    expect(cardQuantity({ kind: 'sale', quantity: 1, measure: null })).toBe('');
  });
});

describe('teklif kartı', () => {
  const card = { businessName: 'Yıldız <Reklam>', logoPng: null, quoteNo: 'T-1', dates: 'Tarih 1', validity: '', total: '₺1' };
  const many = (k: number) => Array.from({ length: k }, (_, i) => ({ name: `Kalem ${i + 1}`, qty: '1 adet' }));
  const wide = (t: string, size: number) => t.length * size * 0.5;
  it('beş kaleme dek hepsi, fazlası sayıyla', () => {
    expect(quoteCardSvg({ ...card, items: many(5) }, wide)).toContain('Kalem 5');
    const svg = quoteCardSvg({ ...card, items: many(7) }, wide);
    expect(svg).toContain('+ 3 kalem daha');
    expect(svg).not.toContain('Kalem 5');
    expect(svg).not.toContain('<Reklam>');
  });
  it('yazı tipinde olmayan ₺ ve emoji kutu olarak çıkmaz', () => {
    const svg = quoteCardSvg({ ...card, total: '₺12.500,00', items: [{ name: 'Montaj 🚚', qty: '' }] }, wide);
    expect(svg).toContain('>12.500,00 TL<');
    expect(svg).toContain('>Montaj<');
  });
  it('uzun ad kısalır', () => {
    expect(quoteCardSvg({ ...card, items: [{ name: 'a'.repeat(300), qty: '1 adet' }] }, wide)).toContain('a…');
  });
  it('1200×630 PNG üretir', async () => {
    const png = await renderQuoteCard({ ...card, items: many(3) });
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    expect(png.length).toBeLessThan(300_000);
  });
});
