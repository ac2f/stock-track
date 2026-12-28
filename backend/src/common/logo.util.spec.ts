import { deflateSync } from 'zlib';
import { assertValidLogoPng, isReadablePng, LOGO_MAX_BYTES } from './logo.util';

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
/** Geçerli yapıda PNG (boş şeffaf görüntü). */
function png(w = 512, h = 512, colorType = 6, data?: Buffer, interlace = 0): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  ihdr[12] = interlace;
  const raw = Buffer.alloc((w * ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType] ?? 4) + 1) * h);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    ...(colorType === 3 ? [chunk('PLTE', Buffer.alloc(3))] : []),
    chunk('IDAT', data ?? deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

describe('assertValidLogoPng', () => {
  it('512×512 PNG kabul edilir', () => {
    const b = png();
    expect(assertValidLogoPng(b)).toBe(b);
  });
  it('boş dosya reddedilir', () => {
    expect(() => assertValidLogoPng(Buffer.alloc(0))).toThrow(/gerekli/);
    expect(() => assertValidLogoPng(undefined)).toThrow(/gerekli/);
  });
  it('SVG reddedilir', () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><script>alert(1)</script></svg>'.padEnd(80, ' '));
    expect(() => assertValidLogoPng(svg)).toThrow(/PNG/);
  });
  it('uzantısı PNG olup içeriği sahte olan dosya reddedilir', () => {
    expect(() => assertValidLogoPng(Buffer.from('GIF89a'.padEnd(100, 'x')))).toThrow(/PNG/);
    // İmza doğru ama gövde çöp.
    const fake = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(80, 7)]);
    expect(() => assertValidLogoPng(fake)).toThrow(/Bozuk PNG/);
  });
  it('yanlış boyut reddedilir', () => {
    expect(() => assertValidLogoPng(png(256, 256))).toThrow(/512×512/);
    expect(() => assertValidLogoPng(png(512, 511))).toThrow(/512×512/);
    expect(() => assertValidLogoPng(png(1024, 1024))).toThrow(/512×512/);
  });
  it('2 MB üstü reddedilir', () => {
    const big = Buffer.concat([png(), Buffer.alloc(LOGO_MAX_BYTES)]);
    expect(() => assertValidLogoPng(big)).toThrow(/2 MB/);
  });
  it('başlık sağlaması bozuksa reddedilir', () => {
    const b = png();
    b[29] ^= 0xff;
    expect(() => assertValidLogoPng(b)).toThrow(/sağlaması/);
  });
  it('IEND sonrası fazladan veri (gömülü yük) reddedilir', () => {
    expect(() => assertValidLogoPng(Buffer.concat([png(), Buffer.from('<script>')]))).toThrow(/fazladan/);
  });
  it('IEND eksikse reddedilir', () => {
    const b = png();
    expect(() => assertValidLogoPng(b.subarray(0, b.length - 12))).toThrow(/eksik/);
  });
  it('geçersiz renk türü reddedilir', () => {
    expect(() => assertValidLogoPng(png(512, 512, 5))).toThrow(/renk türü/);
  });
});

/** Bozuk görüntü verisi PDF üretirken yakalanamayan hata verip sunucuyu kapatıyordu. */
describe('logonun görüntü verisi', () => {
  const full = Buffer.alloc((512 * 4 + 1) * 512);
  const bad: [string, Buffer][] = [
    ['sıkıştırılmış olmayan', Buffer.from('bu sıkıştırılmış veri değil')],
    ['yarım', deflateSync(full).subarray(0, 200)],
    ['eksik satırlı', deflateSync(full.subarray(0, 5000))],
    ['beklenenden büyük', deflateSync(Buffer.alloc(50_000_000))],
    ['geçersiz süzgeçli', deflateSync(Buffer.alloc(full.length, 9))],
  ];
  it.each(bad)('%s veri reddedilir', (_ad, data) => {
    expect(() => assertValidLogoPng(png(512, 512, 6, data))).toThrow('görüntü verisi okunamıyor');
  });
  it('her renk türü ve geçişli tarama okunur', () => {
    for (const t of [0, 2, 3, 4, 6]) expect(isReadablePng(png(512, 512, t))).toBe(true);
    expect(isReadablePng(png(1, 1))).toBe(true);
    // 8×8 geçişli RGBA: geçişlerin satırları 1×1, 1×1, 2×1, 2×2, 4×2, 4×4, 8×4 piksel.
    const adam7 = [[1, 1], [1, 1], [2, 1], [2, 2], [4, 2], [4, 4], [8, 4]].reduce((n, [w, h]) => n + (1 + w * 4) * h, 0);
    expect(isReadablePng(png(8, 8, 6, deflateSync(Buffer.alloc(adam7)), 1))).toBe(true);
    expect(isReadablePng(png(8, 8, 6, deflateSync(Buffer.alloc(adam7 - 1)), 1))).toBe(false);
  });
});
