/** Yükleniyor iskeleti: içerik gelene kadar sayfanın yerleşimi oynamaz. */
export function LoadingBlock({ rows = 3, label = 'Yükleniyor…' }: { rows?: number; label?: string }) {
  return (
    <div className="space-y-3" role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="card space-y-2">
          <div className="skeleton h-4 w-1/3" />
          <div className="skeleton h-3 w-2/3" />
          <div className="skeleton h-3 w-1/4" />
        </div>
      ))}
      <span className="sr-only">{label}</span>
    </div>
  );
}

/** Kart içindeki satırların iskeleti (liste, tablo, ayrıntı). */
export function SkeletonLines({ rows = 3, label = 'Yükleniyor…', className = '' }: { rows?: number; label?: string; className?: string }) {
  return (
    <div className={`w-full space-y-2.5 py-1 ${className}`} role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center justify-between gap-4">
          <div className="skeleton h-3.5" style={{ width: `${[58, 44, 66, 50][i % 4]}%` }} />
          <div className="skeleton h-3.5 w-16 shrink-0" />
        </div>
      ))}
    </div>
  );
}

/** Uygulama açılırken: menü ve içerik yerinde görünür. */
export function AppSkeleton() {
  return (
    <div className="flex h-full" role="status" aria-label="Yükleniyor…">
      <div className="hidden w-56 shrink-0 space-y-3 border-r border-slate-200 p-3 md:block dark:border-slate-700">
        <div className="skeleton h-9" />
        {Array.from({ length: 9 }, (_, i) => (
          <div key={i} className="skeleton h-6" />
        ))}
      </div>
      <div className="flex-1 space-y-4 p-4">
        <div className="skeleton h-8 w-48" />
        <LoadingBlock rows={4} />
      </div>
    </div>
  );
}

/** Düğme içinde/yanında küçük dönen gösterge. */
export function Spinner({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent ${className}`}
      role="status"
      aria-label="Yükleniyor"
    />
  );
}

/** Ekran parçası yüklenirken (tembel yüklenen sayfa) gösterilen iskelet. */
export function PageFallback() {
  return (
    <div className="space-y-4">
      <div className="skeleton h-7 w-48" />
      <LoadingBlock rows={3} label="Ekran yükleniyor…" />
    </div>
  );
}
