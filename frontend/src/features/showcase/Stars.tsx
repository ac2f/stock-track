import { stars } from '../../api/showcase.api';

/** Yıldız gösterimi (ekran okuyucuya sayısal metin). */
export function Stars({ value, count }: { value: number; count?: number }) {
  return (
    <span className="inline-flex items-center gap-1 text-sm" title={`${value.toFixed(1)} / 5`}>
      <span className="text-amber-500" aria-hidden>
        {stars(value)}
      </span>
      <span className="sr-only">5 üzerinden {value.toFixed(1)}</span>
      {count !== undefined && (
        <span className="text-xs text-slate-500">
          {count > 0 ? `${value.toFixed(1)} (${count})` : 'Henüz yorum yok'}
        </span>
      )}
    </span>
  );
}
