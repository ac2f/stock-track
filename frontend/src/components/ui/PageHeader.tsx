import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

/**
 * Sayfa başlığı: solda küçük başlık, sağda eylemler. Açıklama (subtitle) yer kaplamasın diye
 * başlığın yanındaki ⓘ düğmesinin arkasındadır; tıklayınca açılır. Telefonda eylemler başlığın
 * yanında kalır, sığmazsa alta sarılır. `help` verilirse yanında "?" düğmesi kullanım rehberinin o bölümünü açar.
 */
export function PageHeader({
  title,
  subtitle,
  icon,
  actions,
  help,
  stretch = false,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: string;
  actions?: ReactNode;
  /** Kullanım rehberindeki bölüm adresi (ör. "teklif" → /help#teklif). */
  help?: string;
  /** Telefonda düğmeler başlığın altında tam satır olur; ana düğme (btn-primary) kalan yeri doldurur. */
  stretch?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h1 className="flex min-w-0 items-center gap-1.5 text-lg font-semibold text-slate-900">
          {icon && (
            <span className="text-lg leading-none" aria-hidden>
              {icon}
            </span>
          )}
          <span className="min-w-0 break-words">{title}</span>
          {subtitle && (
            <button
              type="button"
              className={`ml-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold transition-colors ${
                open
                  ? 'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                  : 'border-slate-300 text-slate-500 hover:border-slate-400 hover:bg-slate-100 hover:text-slate-800 dark:border-slate-600 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100'
              }`}
              aria-label="Bu ekran ne işe yarar?"
              aria-expanded={open}
              title="Bu ekran ne işe yarar?"
              onClick={() => setOpen((o) => !o)}
            >
              i
            </button>
          )}
          {help && <HelpLink section={help} className="ml-1" />}
        </h1>
        {actions && <div
            className={`flex min-w-0 max-w-full flex-wrap items-center gap-2 ${stretch ? 'max-sm:w-full max-sm:[&>.btn-primary]:flex-1' : ''}`}
          >
            {actions}
          </div>}
      </div>
      {subtitle && open && <p className="mt-1 max-w-3xl text-xs text-slate-500">{subtitle}</p>}
    </div>
  );
}

/** Kullanım rehberinin bir bölümüne giden küçük "?" düğmesi. */
export function HelpLink({ section, className = '', label = 'Kullanım rehberinde aç' }: { section: string; className?: string; label?: string }) {
  return (
    <Link
      to={`/help#${section}`}
      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-slate-300 text-xs font-bold text-slate-500 hover:border-slate-400 hover:bg-slate-100 hover:text-slate-800 dark:border-slate-600 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100 ${className}`}
      aria-label={label}
      title={label}
    >
      ?
    </Link>
  );
}
