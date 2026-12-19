import { formatNumber } from '../lib/format';

interface Piece {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Parçaları tabakaya satır satır yerleştirir (raf yöntemi; gerekirse parça döndürülür). Yalnız gösterim
 * içindir: kesim planı değildir. Sığmayan parça sayısı `overflow` olarak döner.
 */
export function layoutPieces(W: number, H: number, w: number, h: number, count: number): { pieces: Piece[]; overflow: number } {
  const n = Math.max(1, Math.min(Math.floor(count) || 1, 200));
  // Tabakaya daha çok sığan yön seçilir.
  const fit = (pw: number, ph: number) => Math.floor(W / pw) * Math.floor(H / ph);
  const [pw, ph] = fit(h, w) > fit(w, h) ? [h, w] : [w, h];
  const pieces: Piece[] = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i < n; i++) {
    if (x + pw > W + 0.5) {
      x = 0;
      y += ph;
    }
    if (y + ph > H + 0.5 || pw > W + 0.5) break;
    pieces.push({ x, y, w: pw, h: ph });
    x += pw;
  }
  return { pieces, overflow: Math.max(0, Math.floor(count) - pieces.length) };
}

/**
 * Tabaka çizimi: stoktaki tabakanın tamamı soluk, teklifte kullanılan kısım renkli ve ölçüsü üzerinde
 * (150×300 tabakadan 150×120 kullanıldıysa yalnız o kısım boyanır). Ebatlar bilinmiyorsa çizilmez.
 */
export function SheetDiagram({
  sheetWidthMm,
  sheetHeightMm,
  cutWidthMm,
  cutHeightMm,
  quantity = 1,
  className = '',
}: {
  sheetWidthMm?: number | string | null;
  sheetHeightMm?: number | string | null;
  cutWidthMm?: number | string | null;
  cutHeightMm?: number | string | null;
  quantity?: number;
  className?: string;
}) {
  const W = Number(sheetWidthMm) || 0;
  const H = Number(sheetHeightMm) || 0;
  const w = Number(cutWidthMm) || 0;
  const h = Number(cutHeightMm) || 0;
  if (!(W > 0 && H > 0 && w > 0 && h > 0)) return null;
  const { pieces: laid, overflow } = layoutPieces(W, H, Math.min(w, Math.max(W, H)), Math.min(h, Math.max(W, H)), quantity);
  const whole = laid.length === 1 && Math.abs(w - W) < 1 && Math.abs(h - H) < 1;
  // Uzun tabaka yatay çizilir (okunur kalsın); yalnız görüntü döner, ölçüler aynı.
  const turn = H > W;
  const VW = turn ? H : W;
  const VH = turn ? W : H;
  const pieces = turn ? laid.map((p) => ({ x: p.y, y: p.x, w: p.h, h: p.w })) : laid;
  const scale = Math.min(160 / VW, 72 / VH);
  const pxW = Math.max(24, Math.round(VW * scale));
  const pxH = Math.max(16, Math.round(VH * scale));
  const usedArea = laid.reduce((s, p) => s + p.w * p.h, 0);
  const label = `${formatNumber(w)}×${formatNumber(h)}`;
  const stroke = Math.max(VW, VH) / 160;
  const first = pieces[0];
  // Yazı parçaya sığacak boyutta; ekranda 6 px'ten küçük kalırsa yazılmaz (ölçü yanda zaten yazıyor).
  const fontSize = first ? Math.min(first.h / 2.2, first.w / (label.length * 0.62)) : 0;
  return (
    <figure className={`flex items-center gap-3 ${className}`}>
      <svg
        width={pxW}
        height={pxH}
        viewBox={`0 0 ${VW} ${VH}`}
        role="img"
        aria-label={`${formatNumber(W)}×${formatNumber(H)} mm tabakadan ${laid.length} × ${label} mm kullanılıyor`}
        className="shrink-0 overflow-visible"
      >
        <rect
          x={0}
          y={0}
          width={VW}
          height={VH}
          rx={stroke * 2}
          className="fill-slate-100 stroke-slate-300 dark:fill-slate-800 dark:stroke-slate-600"
          strokeWidth={stroke}
          strokeDasharray={`${stroke * 4} ${stroke * 3}`}
        />
        {pieces.map((p, i) => (
          <rect key={i} x={p.x} y={p.y} width={p.w} height={p.h} className="fill-blue-500/80 stroke-white dark:fill-blue-400/80 dark:stroke-slate-900" strokeWidth={stroke} />
        ))}
        {first && fontSize * scale >= 6 && (
          <text
            x={first.x + first.w / 2}
            y={first.y + first.h / 2}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={fontSize}
            fontWeight={700}
            className="fill-white"
          >
            {label}
          </text>
        )}
      </svg>
      <figcaption className="min-w-0 text-xs leading-snug text-slate-600 dark:text-slate-300">
        <span className="block font-semibold text-slate-800 dark:text-slate-100">
          {whole ? 'Tabakanın tamamı' : `${laid.length > 1 ? `${laid.length} × ` : ''}${label} mm kullanılıyor`}
        </span>
        <span className="block">
          {formatNumber(W)}×{formatNumber(H)} mm tabakadan · %{formatNumber(Math.round((usedArea / (W * H)) * 100))}
        </span>
        {overflow > 0 && <span className="block text-amber-700 dark:text-amber-400">{overflow} parça tek tabakaya sığmıyor</span>}
      </figcaption>
    </figure>
  );
}
