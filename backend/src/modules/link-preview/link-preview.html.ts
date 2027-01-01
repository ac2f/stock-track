import type { LinkPreview } from './link-preview.service';

const esc = (s: string): string => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** İsteğin geldiği adres; resim adresi tam olmalıdır. Beklenmedik ana makine adında boş (resimsiz önizleme). */
export function previewOrigin(host: string | undefined, proto: string | string[] | undefined): string {
  if (!host || !/^[a-z0-9.-]+(:\d{1,5})?$/i.test(host)) return '';
  const first = String(Array.isArray(proto) ? proto[0] : (proto ?? '')).split(',')[0].trim();
  return `${first === 'https' ? 'https' : 'http'}://${host}`;
}

export function previewHtml(p: LinkPreview, origin: string, path: string): string {
  const tags: [string, string][] = [
    ['og:type', 'website'],
    ['og:locale', 'tr_TR'],
    ['og:title', p.title],
    ['og:description', p.description],
  ];
  if (origin) tags.push(['og:url', `${origin}${path}`]);
  if (origin && p.image) {
    const url = `${origin}/api/v1${p.image.path}`;
    tags.push(['og:image', url]);
    if (url.startsWith('https:')) tags.push(['og:image:secure_url', url]);
    tags.push(['og:image:type', 'image/png'], ['og:image:width', String(p.image.width)], ['og:image:height', String(p.image.height)]);
  }
  return [
    '<!doctype html><html lang="tr"><head><meta charset="utf-8">',
    `<title>${esc(p.title)}</title><meta name="description" content="${esc(p.description)}">`,
    p.private ? '<meta name="robots" content="noindex">' : '',
    ...tags.map(([k, v]) => `<meta property="${k}" content="${esc(v)}">`),
    `<meta name="twitter:card" content="${p.image?.large ? 'summary_large_image' : 'summary'}">`,
    `</head><body><h1>${esc(p.title)}</h1><p>${esc(p.description)}</p></body></html>`,
  ].join('\n');
}
