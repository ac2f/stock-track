import { ATTACHMENT_MAX_BYTES, checkAttachment, contentDisposition, downloadHeaders, safeFileName, sniffAttachment, utf8Name } from './upload-check.util';

const png = () => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
const pdf = () => Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(32)]);

describe('talep eki doğrulaması', () => {
  it('PNG, JPEG, WebP ve PDF imza baytlarından tanınır', () => {
    expect(sniffAttachment(png())).toBe('image/png');
    expect(sniffAttachment(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)]))).toBe('image/jpeg');
    expect(sniffAttachment(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(8)]))).toBe('image/webp');
    expect(sniffAttachment(pdf())).toBe('application/pdf');
  });

  it('SVG, HTML ve betik içeriği reddedilir (dosya adı .png olsa bile)', () => {
    for (const body of ['<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>', '<!doctype html><script>alert(1)</script>', '<?xml version="1.0"?><svg/>']) {
      const r = checkAttachment({ buffer: Buffer.from(body.padEnd(40, ' ')), originalname: 'resim.png' });
      expect(r.ok).toBe(false);
    }
  });

  it('boş dosya ve boyut sınırı', () => {
    expect(checkAttachment(undefined).ok).toBe(false);
    expect(checkAttachment({ buffer: Buffer.alloc(0) }).ok).toBe(false);
    const big = Buffer.concat([png(), Buffer.alloc(ATTACHMENT_MAX_BYTES)]);
    const r = checkAttachment({ buffer: big, originalname: 'a.png' });
    expect(r.ok).toBe(false);
  });

  it('dosya adı temizlenir; uzantı içerikten gelen türe göre yazılır', () => {
    const r = checkAttachment({ buffer: png(), originalname: '../../etc/pa"ss;wd<script>.html' });
    expect(r).toMatchObject({ ok: true, mime: 'image/png' });
    if (r.ok) expect(r.fileName).toBe('passwdscript.png');
    expect(safeFileName('', 'application/pdf')).toBe('ek.pdf');
  });

  it('Content-Disposition her zaman attachment', () => {
    expect(contentDisposition('çizim.png')).toMatch(/^attachment; filename="_+izim\.png"; filename\*=UTF-8''/);
  });
});

describe('indirme başlıkları', () => {
  it('her zaman attachment, nosniff ve sandbox CSP içerir', () => {
    const h = downloadHeaders('image/png', 'tasarım.png');
    expect(h['Content-Type']).toBe('image/png');
    expect(h['Content-Disposition']).toMatch(/^attachment;/);
    expect(h['X-Content-Type-Options']).toBe('nosniff');
    expect(h['Content-Security-Policy']).toContain('sandbox');
  });
});

/** "çizim.pdf" müşteride ve işletmede "Ã§izim.pdf" görünüyordu. */
describe('Türkçe dosya adı', () => {
  const asMulter = (s: string) => Buffer.from(s, 'utf8').toString('latin1');
  it('yükleme kitaplığının bozduğu ad geri çevrilir', () => {
    expect(safeFileName(asMulter('çizim ŞIĞ 😀.pdf'), 'application/pdf')).toBe('çizim ŞIĞ 😀.pdf');
    expect(utf8Name(asMulter('İş föyü.png'))).toBe('İş föyü.png');
  });
  it('doğru gelen ada dokunulmaz', () => {
    for (const n of ['plan.pdf', 'çizim.pdf', 'şema.png', 'é.png', '']) expect(utf8Name(n)).toBe(n);
  });
});
