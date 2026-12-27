import { createHash } from 'crypto';

/**
 * Verilen parçalardan her zaman aynı UUID (sürüm 5 biçimi). Kimliği "kaçıncı eklendiği"ne değil neyi anlattığına bağlı
 * olması gereken kayıtlar için: yerel sunucuda ve merkezde ayrı ayrı açılan aynı kayıt aynı kimliği alır.
 */
export function stableId(...parts: string[]): string {
  const h = createHash('sha1').update(`stocktrack:${parts.join('|')}`).digest();
  h[6] = (h[6] & 0x0f) | 0x50;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.toString('hex');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`;
}
