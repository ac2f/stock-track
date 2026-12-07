import { NotFoundException } from '@nestjs/common';
import { PipeTransform, Injectable } from '@nestjs/common';

/** Görsel yanıtı başlıkları: tür içerikten doğrulanmış; tarayıcı çalıştırmasın (nosniff + sandbox'lı CSP). */
export function imageHeaders(mime: string, cacheSeconds = 300): Record<string, string> {
  return {
    'Content-Type': mime,
    'Content-Disposition': 'inline',
    'X-Content-Type-Options': 'nosniff',
    // Herkese açık görseller başka kaynaktan (geliştirmede ayrı port) <img> ile yüklenebilsin.
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Cache-Control': `public, max-age=${cacheSeconds}`,
  };
}

/** Kısa ad parametresi: biçime uymayan değer veritabanına gitmeden 404 (var olup olmadığı sızmaz). */
@Injectable()
export class SlugPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (typeof value !== 'string' || !/^[a-z0-9-]{1,60}$/i.test(value)) throw new NotFoundException('İşletme bulunamadı.');
    return value.toLowerCase();
  }
}
