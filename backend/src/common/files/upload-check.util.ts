/**
 * Yüklenen dosyaların ORTAK doğrulaması (teklif talebi eki, teklif/iş eki, prova): tür İÇERİKTEN (imza baytlarından) belirlenir, istemcinin bildirdiği türe ve
 * dosya adına güvenilmez. Yalnız raster görüntü (PNG, JPEG, WebP) ve PDF kabul edilir: SVG, HTML, XML
 * ve betik içerebilen her şey reddedilir (tarayıcıda açılınca işletme personelinin oturumunda betik
 * çalıştırabilirdi). İndirme her zaman `attachment` ve `nosniff` ile sunulur.
 */
export const ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;
export const ATTACHMENTS_PER_REQUEST = 5;

export type AttachmentMime = 'image/png' | 'image/jpeg' | 'image/webp' | 'application/pdf';

const EXT: Record<AttachmentMime, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

const startsWith = (buf: Buffer, bytes: number[], offset = 0) =>
  buf.length >= offset + bytes.length && bytes.every((b, i) => buf[offset + i] === b);

/** İmza baytlarından tür; tanınmayan/yasak içerikte null. */
export function sniffAttachment(buf: Buffer): AttachmentMime | null {
  if (!buf || buf.length < 12) return null;
  if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWith(buf, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  // RIFF....WEBP
  if (startsWith(buf, [0x52, 0x49, 0x46, 0x46]) && startsWith(buf, [0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp';
  if (startsWith(buf, [0x25, 0x50, 0x44, 0x46, 0x2d])) return 'application/pdf'; // %PDF-
  return null;
}

/**
 * Yükleme kitaplığı (multer) dosya adındaki UTF-8 baytlarını latin1 sayar: "çizim.pdf" → "Ã§izim.pdf". Baytlar geçerli
 * UTF-8 ise ad geri çevrilir; doğru gelen adlara (ör. "ş" içeren ya da tek "é") dokunulmaz.
 */
export function utf8Name(name: string): string {
  // eslint-disable-next-line no-control-regex
  if (!/[\u0080-\u00ff]/.test(name) || /[^\u0000-\u00ff]/.test(name)) return name;
  const decoded = Buffer.from(name, 'latin1').toString('utf8');
  return decoded.includes('\ufffd') ? name : decoded;
}

/** Dosya adı sütunu: bu düzeltmeden önce bozuk kaydedilen adlar okunurken düzelir. */
export const fileNameColumn = { to: (v: unknown) => v, from: (v: unknown) => (typeof v === 'string' ? utf8Name(v) : v) };

/**
 * Dosya adını güvenli bir biçime indirir: yol parçaları, denetim karakterleri, tırnak ve noktalı virgül
 * atılır (Content-Disposition başlığına yazılır); uzantı içerikten gelen türe göre yeniden yazılır.
 */
export function safeFileName(original: string | undefined, mime: AttachmentMime): string {
  const base = utf8Name(String(original ?? ''))
    .split(/[\\/]/)
    .pop()!
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f"';<>`]/g, '')
    .replace(/\.[^.]*$/, '')
    .trim()
    .slice(0, 100);
  return `${base || 'ek'}.${EXT[mime]}`;
}

export type AttachmentCheck =
  | { ok: true; mime: AttachmentMime; fileName: string; size: number }
  | { ok: false; reason: string };

/** Yüklenen dosyanın denetimi (boyut + içerik türü). */
export function checkAttachment(file: { buffer?: Buffer; originalname?: string; size?: number } | undefined): AttachmentCheck {
  const buf = file?.buffer;
  if (!buf?.length) return { ok: false, reason: 'Dosya seçilmedi ya da boş.' };
  if (buf.length > ATTACHMENT_MAX_BYTES) {
    return { ok: false, reason: `Dosya en çok ${ATTACHMENT_MAX_BYTES / 1024 / 1024} MB olabilir.` };
  }
  const mime = sniffAttachment(buf);
  if (!mime) {
    return { ok: false, reason: 'Yalnız fotoğraf (JPG, PNG, WebP) ya da PDF eklenebilir. SVG/HTML gibi dosyalar kabul edilmez.' };
  }
  return { ok: true, mime, fileName: safeFileName(file?.originalname, mime), size: buf.length };
}

/** RFC 5987 Content-Disposition (Türkçe karakterli adlar için). */
export function contentDisposition(fileName: string): string {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

/**
 * Dosya indirme yanıtı başlıkları: her zaman `attachment`, `nosniff` ve sandbox'lı CSP
 * (tarayıcı dosyayı sayfa gibi çalıştırmasın).
 */
export function downloadHeaders(mimeType: string, fileName: string): Record<string, string> {
  return {
    'Content-Type': mimeType,
    'Content-Disposition': contentDisposition(fileName),
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
  };
}
