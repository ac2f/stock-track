/** Logo standardı (sunucuyla aynı): 512×512 şeffaf PNG, en çok 2 MB. */
export const LOGO_SIZE = 512;
export const LOGO_MAX_BYTES = 2 * 1024 * 1024;

/** Kaynağı oranını bozmadan kareye sığdırır (ortalar). */
export function fitContain(srcW: number, srcH: number, size = LOGO_SIZE): { x: number; y: number; w: number; h: number } {
  if (srcW <= 0 || srcH <= 0) return { x: 0, y: 0, w: size, h: size };
  const scale = Math.min(size / srcW, size / srcH);
  const w = Math.round(srcW * scale);
  const h = Math.round(srcH * scale);
  return { x: Math.round((size - w) / 2), y: Math.round((size - h) / 2), w, h };
}

/**
 * Seçilen görüntüyü (PNG/JPEG/WebP; SVG hariç) 512×512 şeffaf PNG'ye çevirir. Yazının sığması için
 * oran korunur, boşluk şeffaf kalır. Sunucu aynı ölçüleri katı doğrular.
 */
export async function standardizeLogo(file: File): Promise<Blob> {
  if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)) {
    throw new Error('SVG kabul edilmez; PNG, JPEG ya da WebP seçin.');
  }
  if (!file.type.startsWith('image/')) throw new Error('Bir görüntü dosyası seçin.');
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = LOGO_SIZE;
    canvas.height = LOGO_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Tarayıcı görüntüyü işleyemedi.');
    ctx.clearRect(0, 0, LOGO_SIZE, LOGO_SIZE);
    ctx.imageSmoothingQuality = 'high';
    const r = fitContain(bitmap.width, bitmap.height);
    ctx.drawImage(bitmap, r.x, r.y, r.w, r.h);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
    if (!blob) throw new Error('Logo PNG’ye çevrilemedi.');
    if (blob.size > LOGO_MAX_BYTES) throw new Error('Logo 2 MB’ı aşıyor; daha sade bir görsel seçin.');
    return blob;
  } finally {
    bitmap.close();
  }
}
