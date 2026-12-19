/**
 * Belgede (teklif çıktısı) tabaka çizimi: stoktaki tabaka soluk, kullanılan parçalar mavi. Yalnız gösterim;
 * yerleşim ön yüzdeki SheetDiagram ile aynı raf yöntemidir. Uzun tabaka yatay çizilir. Ebatlar eksikse boş.
 */
export function sheetSvg(W: number, H: number, w: number, h: number, count = 1): string {
  if (!(W > 0 && H > 0 && w > 0 && h > 0)) return '';
  const fit = (pw: number, ph: number) => Math.floor(W / pw) * Math.floor(H / ph);
  const [pw, ph] = fit(h, w) > fit(w, h) ? [h, w] : [w, h];
  const turn = H > W;
  const VW = turn ? H : W;
  const VH = turn ? W : H;
  const rects: string[] = [];
  let x = 0;
  let y = 0;
  const n = Math.max(1, Math.min(Math.floor(count) || 1, 200));
  for (let i = 0; i < n; i++) {
    if (x + pw > W + 0.5) {
      x = 0;
      y += ph;
    }
    if (y + ph > H + 0.5 || pw > W + 0.5) break;
    const [rx, ry, rw, rh] = turn ? [y, x, ph, pw] : [x, y, pw, ph];
    rects.push(`<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="#3b82f6" stroke="#fff" stroke-width="${Math.max(W, H) / 150}"/>`);
    x += pw;
  }
  const scale = Math.min(90 / VW, 40 / VH);
  const pxW = Math.max(16, Math.round(VW * scale));
  const pxH = Math.max(10, Math.round(VH * scale));
  return (
    `<svg class="sheet" width="${pxW}" height="${pxH}" viewBox="0 0 ${VW} ${VH}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Tabakadan kullanılan kısım">` +
    `<rect x="0" y="0" width="${VW}" height="${VH}" fill="#f1f5f9" stroke="#94a3b8" stroke-width="${Math.max(W, H) / 120}"/>` +
    rects.join('') +
    '</svg>'
  );
}
