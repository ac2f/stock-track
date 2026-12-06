import { BadRequestException } from '@nestjs/common';

/** Logo standardı: istemci 512×512 şeffaf PNG üretir, sunucu aynısını katı doğrular. */
export const LOGO_SIZE = 512;
export const LOGO_MAX_BYTES = 2 * 1024 * 1024;

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
// Alfa kanalı olan renk türleri: gri+alfa (4), RGBA (6). Paletli (3) tRNS ile şeffaf olabilir.
const COLOR_TYPES_OK = new Set([0, 2, 3, 4, 6]);

let crcTable: Uint32Array | null = null;
function crc32(buf: Buffer): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Yüklenen logoyu katı doğrular; geçerliyse aynı tamponu döner. Yalnız PNG (SVG ve diğerleri RED:
 * SVG betik taşıyabilir, belgeye/PDF'e güvenle gömülemez). Kontroller: boyut sınırı, PNG imzası,
 * ilk parça IHDR (CRC dahil), tam 512×512, geçerli renk türü/bit derinliği, IDAT ve sonda IEND.
 */
export function assertValidLogoPng(buf: Buffer | undefined | null): Buffer {
  const fail = (m: string): never => {
    throw new BadRequestException(m);
  };
  if (!buf || !buf.length) return fail('Logo dosyası gerekli.');
  if (buf.length > LOGO_MAX_BYTES) return fail('Logo en çok 2 MB olabilir.');
  if (buf.length < 57 || !buf.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return fail('Logo geçerli bir PNG olmalıdır (SVG ve diğer biçimler kabul edilmez).');
  }
  // İlk parça IHDR: uzunluk 13, tür "IHDR".
  if (buf.readUInt32BE(8) !== 13 || buf.toString('latin1', 12, 16) !== 'IHDR') {
    return fail('Bozuk PNG: başlık (IHDR) parçası yok.');
  }
  if (crc32(buf.subarray(12, 29)) !== buf.readUInt32BE(29)) return fail('Bozuk PNG: başlık sağlaması tutmuyor.');
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  if (width !== LOGO_SIZE || height !== LOGO_SIZE) {
    return fail(`Logo tam ${LOGO_SIZE}×${LOGO_SIZE} piksel olmalıdır (yüklenen: ${width}×${height}).`);
  }
  const bitDepth = buf[24];
  const colorType = buf[25];
  if (!COLOR_TYPES_OK.has(colorType) || ![1, 2, 4, 8, 16].includes(bitDepth)) {
    return fail('Bozuk PNG: renk türü/bit derinliği geçersiz.');
  }
  if (buf[26] !== 0 || buf[27] !== 0 || buf[28] > 1) return fail('Bozuk PNG: sıkıştırma/süzgeç/geçişli tarama değeri geçersiz.');

  // Parçaları gez: sınırlar tutmalı, IDAT bulunmalı, son parça IEND olmalı.
  let pos = 33;
  let sawIdat = false;
  let sawIend = false;
  while (pos + 12 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('latin1', pos + 4, pos + 8);
    const next = pos + 12 + len;
    if (next > buf.length) return fail('Bozuk PNG: parça sınırı dosya dışına taşıyor.');
    if (type === 'IDAT') sawIdat = true;
    if (type === 'IEND') {
      sawIend = true;
      if (len !== 0 || next !== buf.length) return fail('Bozuk PNG: bitiş (IEND) sonrasında fazladan veri var.');
      break;
    }
    pos = next;
  }
  if (!sawIdat || !sawIend) return fail('Bozuk PNG: görüntü verisi ya da bitiş parçası eksik.');
  return buf;
}
