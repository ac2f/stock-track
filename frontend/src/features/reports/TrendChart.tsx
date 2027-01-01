import { useEffect, useRef, useState } from 'react';
import type { TrendPoint } from '../../api/reports.api';
import { compactMoney, niceTicks, spreadLabels } from '../../lib/chartScale';
import { useReportMoney } from './reportUnit';

/** Renkler açık ve koyu kart zemininde renk körlüğü denetiminden geçti; sıra seriye bağlıdır, değişmez. */
export const TREND_SERIES = [
  { key: 'revenue', label: 'Ciro', stroke: 'stroke-[#257de0] dark:stroke-[#338ced]', fill: 'fill-[#257de0] dark:fill-[#338ced]', bg: 'bg-[#257de0] dark:bg-[#338ced]' },
  { key: 'netProfit', label: 'Net kâr', stroke: 'stroke-[#f47230] dark:stroke-[#e76624]', fill: 'fill-[#f47230] dark:fill-[#e76624]', bg: 'bg-[#f47230] dark:bg-[#e76624]' },
  { key: 'payments', label: 'Tahsilat', stroke: 'stroke-[#00b894] dark:stroke-[#00a888]', fill: 'fill-[#00b894] dark:fill-[#00a888]', bg: 'bg-[#00b894] dark:bg-[#00a888]' },
] as const;

const TOP = 10;
const BOTTOM = 26;
const LEFT = 46;

/** Ciro, net kâr ve tahsilatın haftalık/aylık gidişi. Aynı sayılar altındaki tabloda da vardır. */
export function TrendChart({ points, unit }: { points: TrendPoint[]; unit: 'week' | 'month' }) {
  const formatMoney = useReportMoney();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const o = new ResizeObserver(([e]) => setWidth(Math.max(260, e.contentRect.width)));
    o.observe(el);
    return () => o.disconnect();
  }, []);

  const H = width > 520 ? 340 : 220;
  const right = 58;
  const ticks = niceTicks(points.flatMap((p) => TREND_SERIES.map((s) => p[s.key])));
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];
  const plotW = width - LEFT - right;
  const x = (i: number) => LEFT + (points.length > 1 ? (i / (points.length - 1)) * plotW : plotW / 2);
  const y = (v: number) => TOP + (1 - (v - lo) / (hi - lo)) * (H - TOP - BOTTOM);
  const lastIdx = points.length - 1;
  const ends = spreadLabels(TREND_SERIES.map((s) => y(points[lastIdx][s.key])), 14, TOP + 4, H - BOTTOM);
  // Dar ekranda her etiket sığmaz; son dilim hep yazılır.
  const every = Math.max(1, Math.ceil(points.length / Math.max(1, Math.floor(plotW / 48))));
  const at = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    const i = points.length > 1 ? Math.round(((clientX - r.left - LEFT) / plotW) * lastIdx) : 0;
    setHover(Math.min(lastIdx, Math.max(0, i)));
  };
  const p = hover == null ? null : points[hover];

  return (
    <figure className="space-y-2">
      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
        {TREND_SERIES.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5">
            <span className={`h-0.5 w-4 rounded ${s.bg}`} aria-hidden />
            {s.label}
          </span>
        ))}
      </figcaption>
      <div
        ref={box}
        className="relative touch-pan-y rounded outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        tabIndex={0}
        role="img"
        aria-label={`${unit === 'week' ? 'Haftalara' : 'Aylara'} göre ciro, net kâr ve tahsilat; ok tuşlarıyla gezilir. Sayılar tabloda.`}
        onPointerMove={(e) => at(e.clientX)}
        onPointerDown={(e) => at(e.clientX)}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setHover(null)}
        onBlur={() => setHover(null)}
        onKeyDown={(e) => {
          const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
          if (!step) return;
          e.preventDefault();
          setHover((h) => Math.min(lastIdx, Math.max(0, (h ?? lastIdx + (step < 0 ? 1 : 0)) + step)));
        }}
      >
        <svg width={width} height={H} className="block" aria-hidden>
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={LEFT}
                x2={LEFT + plotW}
                y1={y(t)}
                y2={y(t)}
                strokeWidth={1}
                className={t === 0 ? 'stroke-slate-400 dark:stroke-slate-500' : 'stroke-slate-200 dark:stroke-slate-700'}
              />
              <text x={LEFT - 6} y={y(t) + 4} textAnchor="end" className="fill-slate-500 text-[11px] dark:fill-slate-400">
                {compactMoney(t)}
              </text>
            </g>
          ))}
          {points.map(
            (b, i) =>
              (lastIdx - i) % every === 0 && (
                <text key={b.from} x={x(i)} y={H - 8} textAnchor="middle" className="fill-slate-500 text-[11px] dark:fill-slate-400">
                  {b.label}
                </text>
              ),
          )}
          {hover != null && <line x1={x(hover)} x2={x(hover)} y1={TOP} y2={H - BOTTOM} strokeWidth={1} className="stroke-slate-400" />}
          {TREND_SERIES.map((s, k) => (
            <g key={s.key}>
              <polyline
                points={points.map((b, i) => `${x(i)},${y(b[s.key])}`).join(' ')}
                fill="none"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                className={s.stroke}
              />
              <circle
                cx={x(hover ?? lastIdx)}
                cy={y(points[hover ?? lastIdx][s.key])}
                r={4}
                strokeWidth={2}
                className={`${s.fill} stroke-white dark:stroke-slate-800`}
              />
              <text x={LEFT + plotW + 9} y={ends[k] + 4} className="fill-slate-700 text-[11px] dark:fill-slate-200">
                {s.label}
              </text>
            </g>
          ))}
        </svg>
        {p && hover != null && (
          <div
            className="pointer-events-none absolute top-1 z-10 w-44 rounded-lg border border-slate-200 bg-white p-2 text-xs shadow-lg dark:border-slate-600 dark:bg-slate-900"
            style={{ left: x(hover) > width / 2 ? x(hover) - 188 : x(hover) + 12 }}
          >
            <p className="mb-1 font-semibold">{p.title}</p>
            {TREND_SERIES.map((s) => (
              <p key={s.key} className="flex items-center gap-1.5">
                <span className={`h-0.5 w-3 rounded ${s.bg}`} aria-hidden />
                <span className="flex-1 text-slate-500">{s.label}</span>
                <span className="font-semibold tabular-nums">{formatMoney(p[s.key])}</span>
              </p>
            ))}
          </div>
        )}
      </div>
    </figure>
  );
}
