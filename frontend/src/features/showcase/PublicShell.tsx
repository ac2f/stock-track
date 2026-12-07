import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

/**
 * Herkese açık vitrin sayfalarının çerçevesi: oturum gerektirmez. Oturum açıksa "Uygulamaya dön",
 * değilse giriş/kayıt bağlantıları gösterilir. Uygulama menüsü yoktur (sayfa dışarıdan paylaşılabilir).
 */
export function PublicShell({ title, children }: { title: string; children: ReactNode }) {
  const { user } = useAuth();
  useEffect(() => {
    document.title = title ? `${title} · StockTrack Vitrin` : 'StockTrack Vitrin';
  }, [title]);
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-900 dark:text-slate-100">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur dark:border-slate-700 dark:bg-slate-800/95">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-2.5">
          <Link to="/vitrin" className="flex items-center gap-2 text-base font-semibold">
            <span aria-hidden>🪪</span> Vitrin
          </Link>
          <nav className="flex items-center gap-2 text-sm" aria-label="Vitrin menüsü">
            {user ? (
              <Link to="/" className="btn-secondary btn-sm">
                Uygulamaya dön
              </Link>
            ) : (
              <>
                <Link to="/login" className="btn-secondary btn-sm">
                  Giriş
                </Link>
                <Link to="/register" className="btn-primary btn-sm">
                  Kayıt ol
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-4">{children}</main>
      <footer className="mx-auto max-w-5xl px-4 pb-6 text-center text-xs text-slate-500">
        Bu sayfadaki bilgileri işletmeler kendileri belirler. Uygunsuz içerik için yorumdaki "Şikâyet et" bağlantısını kullanın.
      </footer>
    </div>
  );
}
