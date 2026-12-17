import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import type { ShopModule } from '../../types';

const ACTIONS: { icon: string; label: string; to: string; module: ShopModule }[] = [
  { icon: '📝', label: 'Yeni teklif', to: '/quotes?new=1', module: 'quotes' },
  { icon: '💰', label: 'Tahsilat al', to: '/payments', module: 'payments' },
  { icon: '👤', label: 'Yeni müşteri', to: '/customers?new=1', module: 'customers' },
  { icon: '📦', label: 'Yeni stok kalemi', to: '/plates?new=1', module: 'stock' },
  { icon: '🧾', label: 'Gider gir', to: '/expenses?new=1', module: 'expenses' },
];

/**
 * 08 Genişleyen düğme: alt çubuktaki "＋" basılınca yerinde açılır, kısayollar sırayla
 * yukarı doğru yaylanarak çıkar; "＋" dönerek "×" olur. Dışarı dokunmak ya da Esc kapatır.
 * Açılıp kapanma CSS geçişiyle olduğundan yarıda basılırsa bulunduğu yerden geri döner.
 */
export function QuickAdd() {
  const { can } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const actions = ACTIONS.filter((a) => can(a.module, 'write'));

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!actions.length) return null;
  return (
    <div className="relative flex w-14 shrink-0 items-start justify-center" data-open={open}>
      {/* Arka perde (alt çubuğun altında): açıkken dışarı dokunmak kapatır. */}
      {createPortal(
        <div
          aria-hidden
          className={`fixed inset-0 z-[29] bg-slate-950/55 backdrop-blur-[1px] transition-opacity duration-200 md:hidden ${
            open ? 'opacity-100' : 'pointer-events-none opacity-0'
          }`}
          onClick={() => setOpen(false)}
        />,
        document.body,
      )}
      <ul
        id="quick-add-menu"
        className="pointer-events-none absolute bottom-full right-1/2 mb-3 flex translate-x-1/2 flex-col-reverse items-end gap-2"
        aria-hidden={!open}
      >
        {actions.map((a, i) => (
          <li
            key={a.to}
            className="st-quick-item"
            data-open={open}
            // Açılırken alttan yukarı sırayla, kapanırken tersten.
            style={{ transitionDelay: `${(open ? i : actions.length - 1 - i) * 35}ms` }}
          >
            <button
              type="button"
              tabIndex={open ? 0 : -1}
              className={`btn ${open ? 'pointer-events-auto' : ''} whitespace-nowrap rounded-full bg-white px-4 text-slate-800 shadow-lg ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:ring-slate-700`}
              onClick={() => {
                setOpen(false);
                nav(a.to);
              }}
            >
              <span aria-hidden>{a.icon}</span>
              {a.label}
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        aria-label={open ? 'Kısayolları kapat' : 'Hızlı ekle'}
        aria-expanded={open}
        aria-controls="quick-add-menu"
        onClick={() => setOpen((o) => !o)}
        className="btn relative -mt-3 h-12 w-12 rounded-full !p-0 bg-blue-600 text-white shadow-lg shadow-blue-600/30 hover:bg-blue-700"
      >
        <span className="st-plus text-2xl leading-none" data-open={open} aria-hidden>
          ＋
        </span>
      </button>
    </div>
  );
}
