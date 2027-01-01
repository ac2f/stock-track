import { AlertBell } from '../features/alerts/AlertBell';
import { touchPush } from '../lib/push';
import { QuickAdd } from '../components/motion/QuickAdd';
import { BurgerIcon } from '../components/motion/SlideIn';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { customerRequests } from '../api/customerRequests.api';
import { readSaidAt, showcaseNotice, writeSaidAt } from '../lib/showcaseNotice';
import { linkToast } from '../lib/toast';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import { APP_DISCLAIMER } from '../lib/disclaimer';
import { useDensity } from '../context/DensityContext';
import { useBusinessSettings } from '../hooks/useReferenceData';
import { fetchQueueCount } from '../api/processing.api';
import { fetchPendingTransferCount } from '../api/shop-transfers.api';
import { PageFallback, AppSkeleton } from '../components/ui/Loading';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { preloadPages } from '../lib/lazyPage';
import { applyTheme, resolveInitialTheme, type Theme } from '../lib/theme';
import { applyFontScale, FONT_SCALES, getFontScale, type FontScale } from '../lib/fontScale';
import { getBrand, setBrand } from '../lib/brand';
import { ViewCurrencyToggle } from '../components/Money';
import { CurrencyTicker } from '../components/CurrencyTicker';
import { LockProvider, useLock } from '../context/LockContext';
import { ShopChip, ShopColorBar, ShopSwitcher, useShopShortcuts } from '../components/ShopSwitcher';
import { EnteredBusinessBar } from '../features/platform/useEnterBusiness';
import { loginPath } from '../lib/returnPath';
import { LoadFailedBar } from '../components/LoadFailedBar';
import { OfflineBar } from '../components/OfflineBar';
import { SetupGate } from '../features/setup/SetupGate';
import { CommandPalette, ShortcutsHelp, useGlobalShortcuts } from '../components/CommandPalette';
import { NAV_ITEMS, visibleNav, type NavGroup, type NavItem } from './nav';
import { Collapse } from '../components/motion/Collapse';
import { SyncStatusBar } from '../components/SyncStatusBar';
import { ExpiredBar, ExpiringBar } from '../components/network/AccountGate';
import { EmailVerifyBanner } from '../features/security/EmailVerifyBanner';

const COLLAPSE_KEY = 'st_sidebar_collapsed';
const GROUPS_KEY = 'st_sidebar_groups';

/** Yan menüde kullanıcının açık bıraktığı gruplar. */
function readOpenGroups(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(GROUPS_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Kuyrukta bekleyen iş sayısı (menüde rozet). Yalnız sayı istenir (bütün
 * kuyruk değil); anahtar ['queue', ...] altında: kuyruğu değiştiren her işlem
 * (['queue'] geçersiz kılınınca) rozeti de tazeler.
 */
function useQueueCount(enabled: boolean): number {
  const { data } = useQuery({
    queryKey: ['queue', 'count'],
    queryFn: fetchQueueCount,
    enabled,
    refetchInterval: 60_000,
    staleTime: 30_000,
    meta: { ambient: true },
  });
  return data?.count ?? 0;
}

/** Karşı işletmenin kararını değil BİZİM kararımızı bekleyen işlem sayısı (menü rozeti). */
function usePendingTransferCount(enabled: boolean, shopId?: string): number {
  const { data } = useQuery({
    queryKey: ['shop-transfers', 'pending-count', shopId],
    queryFn: fetchPendingTransferCount,
    enabled,
    refetchInterval: 60_000,
    staleTime: 30_000,
    meta: { ambient: true },
  });
  return data?.awaitingMe ?? 0;
}

/** Telefon bildirimi: cihaz bu oturuma bağlanır; bildirime dokununca ekran açılır, 🔔 hemen tazelenir. */
function usePushMessages(): void {
  const navigate = useNavigate();
  const qc = useQueryClient();
  useEffect(() => {
    void touchPush().catch(() => undefined);
    const sw = navigator.serviceWorker;
    if (!sw) return;
    const onMessage = (e: MessageEvent) => {
      const d = e.data as { type?: string; url?: string } | null;
      if (d?.type === 'alert') void qc.invalidateQueries({ queryKey: ['alerts'] });
      if (d?.type === 'open' && d.url?.startsWith('/bildirim')) navigate(d.url);
    };
    sw.addEventListener('message', onMessage);
    return () => sw.removeEventListener('message', onMessage);
  }, [navigate, qc]);
}

/** Gelen müşteri talepleri ve bağlanma istekleri (menü rozeti). */
function useIncomingCount(enabled: boolean, shopId?: string): number {
  const { data } = useQuery({
    queryKey: ['customer-requests', 'summary', shopId],
    queryFn: customerRequests.summary,
    enabled,
    refetchInterval: 60_000,
    staleTime: 30_000,
    meta: { ambient: true },
  });
  // Vitrinden istek gelince bir kez haber verilir (işletme başına, bu tarayıcıda).
  const navigate = useNavigate();
  const qc = useQueryClient();
  const showcase = data?.showcase;
  useEffect(() => {
    if (!shopId || !showcase?.latest) return;
    const text = showcaseNotice(showcase, readSaidAt(shopId));
    if (!text) return;
    writeSaidAt(shopId, showcase.latest.at);
    // Açık duran talep listesi de tazelensin.
    void qc.invalidateQueries({ queryKey: ['customer-requests', 'list'] });
    linkToast(text, 'Aç', () => navigate('/customer-requests'));
  }, [shopId, showcase, navigate, qc]);
  return data?.total ?? 0;
}

/**
 * Mobil öncelikli kabuk:
 *  - Mobil: üstte sade başlık, altta dört ana öğe + "Menü" (bütün ekranlar
 *    ve görünüm ayarları açılır pencerede).
 *  - Masaüstü (md+): solda gruplu, daraltılabilir yan menü; altta kullanıcı
 *    kartı ve görünüm ayarları.
 * Her yerde Ctrl+K hızlı arama ve klavye kısayolları çalışır.
 */
export function ResponsiveLayout() {
  const { user, can, managesAnyShop, shop, shops, isOwner, hasFeature } = useAuth();
  const groups = visibleNav(can, managesAnyShop, shops.filter((s) => s.isActive).length, isOwner, hasFeature);
  const flat = groups.flatMap((g) => g.items);
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [menuOpen, setMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const queueCount = useQueueCount(can('processing'));
  const tradeOn = hasFeature('trade') && (can('sales') || can('purchases'));
  const transferCount = usePendingTransferCount(tradeOn, shop?.id);
  const incomingCount = useIncomingCount(hasFeature('customerRequests') && (can('quotes') || can('customers')), shop?.id);
  const badges: Record<string, number> = { '/queue': queueCount, '/shop-transfers': transferCount, '/customer-requests': incomingCount };

  useGlobalShortcuts({
    openPalette: () => setPaletteOpen(true),
    openHelp: () => setHelpOpen(true),
    nav: flat,
  });
  useShopShortcuts();
  usePushMessages();

  // İşletme adı → marka + sekme başlığı (Ayarlar ekranından düzenlenir).
  const { data: business } = useBusinessSettings();
  // Yüklenene kadar son bilinen işletme adını (yerel önbellek) göster.
  const brandName = business?.name || getBrand();
  const page = NAV_ITEMS.find((n) => location.pathname.startsWith(n.to));
  useEffect(() => {
    if (business?.name) setBrand(business.name);
    document.title = page ? `${page.title} · ${brandName}` : brandName;
  }, [business?.name, brandName, page]);

  // Sayfa değişince telefondaki menü kapanır.
  useEffect(() => setMenuOpen(false), [location.pathname]);
  // Boşta kalınca bütün ekranlar insin: sonra sunucuya ulaşılamasa da açılır.
  useEffect(() => preloadPages(), []);

  const toggleCollapsed = () => {
    setCollapsed((c) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1');
      } catch {
        /* depolama kapalı */
      }
      return !c;
    });
  };

  const primary = flat.slice(0, 4);

  return (
    <LockProvider>
      {/* Uygulama kabuğu: satır viewport yüksekliğinde SABİT; yalnızca içerik
          (main) kendi içinde kayar. Böylece menü sayfa kaydırılsa da yerinde kalır. */}
      {/* Klavyeyle gezinen için: menüyü atlayıp doğrudan içeriğe (Tab'a ilk basışta görünür). */}
      <a
        href="#icerik"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[200] focus:rounded-lg focus:bg-blue-600 focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-white focus:shadow-lg"
      >
        İçeriğe geç
      </a>
      <div className="flex h-full flex-col md:flex-row">
        {/* Masaüstü yan menü */}
        <aside
          className={`glass-bar my-2.5 ml-2.5 hidden shrink-0 flex-col rounded-[1.25rem] transition-[width] md:flex ${
            collapsed ? 'w-[60px]' : 'w-56'
          }`}
        >
          <div className={`flex items-center gap-2 px-2.5 pt-3 ${collapsed ? 'justify-center' : ''}`}>
            <BrandMark name={brandName} />
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <div className="line-clamp-2 break-words text-[15px] font-bold leading-tight text-slate-900" title={brandName}>
                  {brandName}
                </div>
              </div>
            )}
          </div>

          {collapsed ? (
            shops.length > 1 && <ShopChip className="mx-auto mt-3" compact iconOnly />
          ) : (
            <ShopSwitcher className="mx-2.5 mt-2" hideName={brandName} />
          )}

          <div className="px-2.5 pt-2">
            <button
              onClick={() => setPaletteOpen(true)}
              className={`flex w-full items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-left text-xs text-slate-500 hover:border-slate-300 hover:bg-white ${
                collapsed ? 'justify-center px-0' : ''
              }`}
              title="Ara veya git (Ctrl+K)"
            >
              <span aria-hidden>🔍</span>
              {!collapsed && (
                <>
                  <span className="flex-1">Ara veya git…</span>
                  <span className="kbd">Ctrl K</span>
                </>
              )}
            </button>
          </div>

          <div className="px-2.5 pt-1.5">
            <AlertBell
              label={collapsed ? undefined : 'Bildirimler'}
              className={`flex w-full items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 hover:border-slate-300 hover:bg-slate-50 ${collapsed ? 'justify-center px-0' : ''}`}
            />
          </div>

          <nav className="mt-1 flex-1 overflow-y-auto overscroll-contain px-2.5 pb-2" aria-label="Ana menü">
            {groups.map((g, i) => (
              <SideGroup key={g.label} group={g} always={i === 0} collapsed={collapsed} badges={badges} />
            ))}
          </nav>

          <div className="border-t border-slate-200 p-2">
            {!collapsed && (
              <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                <ViewCurrencyToggle />
                <CurrencyTicker />
              </div>
            )}
            <UserMenu
              collapsed={collapsed}
              onToggleCollapse={toggleCollapsed}
              onShowHelp={() => setHelpOpen(true)}
            />
          </div>
        </aside>

        {/* İçerik sütunu — min-h-0: flex çocuğu küçülebilsin ki main kayabilsin. */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="glass-notes shrink-0">
            <ShopColorBar />
            <EnteredBusinessBar />
            <ExpiredBar />
            <ExpiringBar />
            <EmailVerifyBanner />
            <OfflineBar />
            <SyncStatusBar />
            <LoadFailedBar />
          </div>
          <SetupGate />
          <header className="glass-bar mx-2.5 mt-2 flex items-center gap-2 rounded-[1.2rem] px-3 py-2 md:hidden">
            <BrandMark name={brandName} small />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold leading-tight">{page?.title ?? brandName}</div>
              {shop && <ShopChip compact className="max-w-full" />}
            </div>
            <ViewCurrencyToggle compact />
            <CurrencyTicker compact />
            <AlertBell className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-lg" />
            <button
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-lg"
              onClick={() => setPaletteOpen(true)}
              aria-label="Ara veya git"
            >
              🔍
            </button>
          </header>

          {/* Kaydırma yalnızca burada olur → menü/başlık sabit kalır. */}
          <main id="icerik" tabIndex={-1} className="flex-1 overflow-y-auto p-3 pb-28 focus:outline-none md:p-4 md:pb-4">
            <div className="mx-auto max-w-7xl">
              {/* Ekran parçası yüklenirken menü/başlık yerinde kalır. */}
              <ErrorBoundary resetKey={location.pathname}>
                <Suspense fallback={<PageFallback />}>
                  <Outlet />
                </Suspense>
              </ErrorBoundary>
              <p className="mt-8 pb-2 text-center text-[11px] leading-snug text-slate-400 print:hidden">{APP_DISCLAIMER}</p>
            </div>
          </main>
        </div>

        {/* Mobil alt çubuk: dört ana öğe + Menü */}
        <nav
          className="glass-bar glass-blur no-print fixed inset-x-2.5 bottom-[calc(env(safe-area-inset-bottom)+0.5rem)] z-30 flex rounded-[1.4rem] md:hidden"
          aria-label="Ana menü"
        >
          {primary.slice(0, 2).map((item) => (
            <BottomLink key={item.to} item={item} badge={badges[item.to]} />
          ))}
          <QuickAdd />
          {primary.slice(2).map((item) => (
            <BottomLink key={item.to} item={item} badge={badges[item.to]} />
          ))}
          <button
            onClick={() => setMenuOpen(true)}
            className={`relative flex min-w-[56px] flex-1 flex-col items-center gap-0.5 py-2 text-[11px] ${
              menuOpen || (page && !primary.includes(page)) ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500'
            }`}
          >
            <span className="flex h-[1.125rem] items-center">
              <BurgerIcon open={menuOpen} />
            </span>
            Menü
          </button>
        </nav>

        {menuOpen && (
          <MobileMenu
            groups={groups}
            badges={badges}
            onClose={() => setMenuOpen(false)}
            onSearch={() => {
              setMenuOpen(false);
              setPaletteOpen(true);
            }}
            userName={user?.fullName ?? ''}
          />
        )}
        {paletteOpen && (
          <CommandPalette
            nav={flat}
            onClose={() => setPaletteOpen(false)}
            onShowHelp={() => {
              setPaletteOpen(false);
              setHelpOpen(true);
            }}
          />
        )}
        {helpOpen && <ShortcutsHelp nav={flat} onClose={() => setHelpOpen(false)} />}
      </div>
    </LockProvider>
  );
}

/** İşletme adının baş harfi: renkli küçük logo. */
function BrandMark({ name, small = false }: { name: string; small?: boolean }) {
  const letter = (name.trim()[0] ?? 'E').toLocaleUpperCase('tr-TR');
  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 font-bold text-white shadow-sm ${
        small ? 'h-9 w-9 text-base' : 'h-10 w-10 text-lg'
      }`}
      aria-hidden
    >
      {letter}
    </div>
  );
}

function CountBadge({ n, floating = false }: { n?: number; floating?: boolean }) {
  if (!n) return null;
  return (
    <span
      className={`inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-blue-600 px-1.5 text-[11px] font-semibold leading-5 text-white ${
        floating ? 'absolute -top-1 right-1/2 translate-x-5' : 'ml-auto'
      }`}
    >
      {n > 99 ? '99+' : n}
    </span>
  );
}

/** Menü grubunun başlık simgesi: grubun renginde küçük kutu. */
function GroupIcon({ group }: { group: NavGroup }) {
  return (
    <span
      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-white"
      style={{ background: group.color }}
      aria-hidden
    >
      <svg
        viewBox="0 0 24 24"
        className="h-4 w-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={group.path} />
      </svg>
    </span>
  );
}

/**
 * Yan menü grubu: başlığına basınca açılır/kapanır ve hatırlanır. Açık ekranın grubu kendiliğinden açılır. Tek öğeli grup
 * (ör. yetkisi az çalışan) başlıksızdır. Daraltılmış menüde yer zaten az olduğundan hepsi simge olarak görünür.
 */
function SideGroup({
  group,
  always,
  collapsed,
  badges,
}: {
  group: NavGroup;
  always: boolean;
  collapsed: boolean;
  badges: Record<string, number>;
}) {
  const { pathname } = useLocation();
  const here = group.items.some((i) => pathname === i.to || pathname.startsWith(`${i.to}/`));
  const [open, setOpen] = useState(() => here || readOpenGroups().includes(group.label));
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!here) return;
    setOpen(true);
    // Açılma bitince bulunulan ekranın satırı menüde görünsün.
    const t = window.setTimeout(
      () => box.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' }),
      400,
    );
    return () => window.clearTimeout(t);
  }, [here, pathname]);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    try {
      const rest = readOpenGroups().filter((l) => l !== group.label);
      localStorage.setItem(GROUPS_KEY, JSON.stringify(next ? [...rest, group.label] : rest));
    } catch {
      /* depolama kapalı */
    }
  };

  const links = (
    <div className="space-y-0.5">
      {group.items.map((item) => (
        <SideLink key={item.to} item={item} collapsed={collapsed} badge={badges[item.to]} />
      ))}
    </div>
  );
  if (collapsed || always || group.items.length === 1) {
    return (
      <div ref={box} className="mt-2">
        {collapsed && <div className="mx-auto mb-1 h-px w-8 bg-slate-200" />}
        {links}
      </div>
    );
  }
  const waiting = group.items.reduce((n, i) => n + (badges[i.to] ?? 0), 0);
  return (
    <div ref={box} className="mt-1.5 rounded-xl border border-slate-200 bg-white/50 dark:bg-white/5">
      <button
        type="button"
        aria-expanded={open}
        onClick={toggle}
        className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left text-[13px] font-bold text-slate-900 hover:bg-slate-100"
      >
        <GroupIcon group={group} />
        <span className="min-w-0 flex-1 truncate">{group.label}</span>
        {!open && waiting > 0 && <CountBadge n={waiting} />}
        <svg
          viewBox="0 0 24 24"
          className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      <Collapse open={open}>
        <div className="mb-1.5 ml-5 mr-1.5 border-l-2 pl-1.5" style={{ borderColor: group.color }}>
          {links}
        </div>
      </Collapse>
    </div>
  );
}

function SideLink({ item, collapsed, badge }: { item: NavItem; collapsed: boolean; badge?: number }) {
  return (
    <NavLink
      to={item.to}
      title={collapsed ? item.title : undefined}
      className={({ isActive }) =>
        `relative flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] transition ${
          collapsed ? 'justify-center px-0' : ''
        } ${
          isActive
            ? 'bg-blue-50 font-semibold text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
        }`
      }
    >
      {({ isActive }) => (
        <>
          {isActive && !collapsed && (
            <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-r-full bg-blue-600" aria-hidden />
          )}
          <span className="text-base leading-none" aria-hidden>
            {item.icon}
          </span>
          {!collapsed && <span className="truncate">{item.label}</span>}
          {collapsed ? <CountBadge n={badge} floating /> : <CountBadge n={badge} />}
        </>
      )}
    </NavLink>
  );
}

function BottomLink({ item, badge }: { item: NavItem; badge?: number }) {
  return (
    <NavLink
      to={item.to}
      className={({ isActive }) =>
        `relative flex min-w-[56px] flex-1 flex-col items-center gap-0.5 py-2 text-[11px] ${
          isActive ? 'font-semibold text-blue-600 dark:text-blue-400' : 'text-slate-500'
        }`
      }
    >
      <span className="text-lg leading-none" aria-hidden>
        {item.icon}
      </span>
      {item.label}
      <CountBadge n={badge} floating />
    </NavLink>
  );
}

/* ── Görünüm tercihleri ───────────────────────────────────────────── */

function useThemePref() {
  const [theme, setTheme] = useState<Theme>(() => resolveInitialTheme());
  return {
    theme,
    set: (t: Theme) => {
      applyTheme(t);
      setTheme(t);
    },
  };
}

function useFontPref() {
  const [font, setFont] = useState<FontScale>(() => getFontScale());
  return {
    font,
    set: (f: FontScale) => {
      applyFontScale(f);
      setFont(f);
    },
  };
}

/** İki-üç seçenekli düğme grubu. */
function Segmented<T extends string | boolean>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: ReactNode; title?: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex rounded-xl bg-slate-100 p-1 dark:bg-slate-700">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          title={o.title}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-medium transition ${
            o.value === value
              ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
              : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Tema, yazı boyutu, liste yoğunluğu ve gruplama. */
function Preferences() {
  const theme = useThemePref();
  const font = useFontPref();
  const { mini, setMini, grouped, setGrouped } = useDensity();
  return (
    <div className="space-y-3">
      <PrefRow label="Tema">
        <Segmented
          value={theme.theme}
          onChange={theme.set}
          options={[
            { value: 'light', label: '☀️ Açık' },
            { value: 'dark', label: '🌙 Koyu' },
          ]}
        />
      </PrefRow>
      <PrefRow label="Yazı boyutu">
        <Segmented
          value={font.font}
          onChange={font.set}
          options={FONT_SCALES.map((f) => ({ value: f.value, label: f.label, title: f.title }))}
        />
      </PrefRow>
      <PrefRow label="Listeler">
        <Segmented
          value={mini}
          onChange={setMini}
          options={[
            { value: false, label: '⊞ Detaylı', title: 'Kayıtlar bütün bilgileriyle' },
            { value: true, label: '≡ Mini', title: 'Bir ekranda daha çok kayıt' },
          ]}
        />
      </PrefRow>
      <PrefRow label="Gruplama">
        <Segmented
          value={grouped}
          onChange={setGrouped}
          options={[
            { value: false, label: '▤ Düz liste' },
            { value: true, label: '▦ Gruplu' },
          ]}
        />
      </PrefRow>
    </div>
  );
}

function PrefRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-1 text-xs font-medium text-slate-500">{label}</div>
      {children}
    </div>
  );
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toLocaleUpperCase('tr-TR') || '?';
}

function roleLabel(isOwner: boolean, isShopAdmin: boolean): string {
  if (isOwner) return 'Sistem sahibi';
  if (isShopAdmin) return 'Dükkân yöneticisi';
  return 'Çalışan';
}

/** Masaüstü: kullanıcı kartı; tıklayınca görünüm ayarları ve çıkış. */
function UserMenu({
  collapsed,
  onToggleCollapse,
  onShowHelp,
}: {
  collapsed: boolean;
  onToggleCollapse: () => void;
  onShowHelp: () => void;
}) {
  const { user, logout, isOwner, isShopAdmin } = useAuth();
  const { lock, ready } = useLock();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <div className="relative">
      <div className={`flex items-center gap-1 ${collapsed ? 'flex-col' : ''}`}>
        <button
          onClick={() => setOpen((o) => !o)}
          className={`flex min-w-0 flex-1 items-center gap-2 rounded-xl p-1.5 text-left hover:bg-slate-100 ${
            collapsed ? 'justify-center' : ''
          }`}
          aria-expanded={open}
          title="Hesap ve görünüm"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-800 text-sm font-semibold text-white dark:bg-slate-600">
            {initials(user?.fullName ?? '')}
          </span>
          {!collapsed && (
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 break-words text-sm font-medium leading-tight">{user?.fullName}</span>
              <span className="block text-xs leading-tight text-slate-500">{roleLabel(isOwner, isShopAdmin)}</span>
            </span>
          )}
          {!collapsed && <span className="text-slate-400">⚙</span>}
        </button>
        <button
          onClick={onToggleCollapse}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          title={collapsed ? 'Menüyü genişlet' : 'Menüyü daralt'}
          aria-label={collapsed ? 'Menüyü genişlet' : 'Menüyü daralt'}
        >
          {collapsed ? '»' : '«'}
        </button>
      </div>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="animate-pop absolute bottom-full left-0 z-50 mb-2 w-72 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl dark:border-slate-700 dark:bg-slate-800">
            <div className="mb-3 border-b border-slate-100 pb-3">
              <div className="font-semibold">{user?.fullName}</div>
              <div className="truncate text-xs text-slate-500">{user?.email}</div>
            </div>
            <Preferences />
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button className="btn-secondary btn-sm" onClick={() => (setOpen(false), onShowHelp())}>
                ⌨️ Kısayollar
              </button>
              {ready ? (
                <button className="btn-secondary btn-sm" onClick={() => (setOpen(false), lock())}>
                  🔒 Kilitle
                </button>
              ) : (
                <span />
              )}
              <Link to="/security" className="btn-secondary btn-sm text-center" onClick={() => setOpen(false)}>
                🔐 Güvenlik
              </Link>
              <Link to="/devices" className="btn-secondary btn-sm text-center" onClick={() => setOpen(false)}>
                💻 Cihazlarım
              </Link>
              <button className="btn-danger-soft btn-sm col-span-2" onClick={logout}>
                Çıkış yap
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/** Telefon: bütün ekranlar, dükkân, görünüm ve hesap tek pencerede. */
function MobileMenu({
  groups,
  badges,
  onClose,
  onSearch,
  userName,
}: {
  groups: ReturnType<typeof visibleNav>;
  badges: Record<string, number>;
  onClose: () => void;
  onSearch: () => void;
  userName: string;
}) {
  const { logout, isOwner, isShopAdmin } = useAuth();
  const { lock, ready } = useLock();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="animate-fade fixed inset-0 z-50 bg-slate-900/50 md:hidden" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Menü"
        className="animate-slide-up absolute inset-x-0 bottom-0 max-h-[88vh] overflow-y-auto overscroll-contain rounded-t-3xl bg-white p-4 pb-8 shadow-2xl dark:bg-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300" aria-hidden />
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-800 text-sm font-semibold text-white">
            {initials(userName)}
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold">{userName}</div>
            <div className="text-xs text-slate-500">{roleLabel(isOwner, isShopAdmin)}</div>
          </div>
          <button className="btn-secondary btn-sm" onClick={onClose}>
            Kapat
          </button>
        </div>

        <ShopSwitcher className="mt-3" layout="grid" />
        <button
          onClick={onSearch}
          className="mt-3 flex w-full items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-left text-sm text-slate-500"
        >
          🔍 Müşteri, plaka ya da ekran ara…
        </button>

        {groups.map((g) => (
          <div key={g.label} className="mt-4">
            <div className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-900">
              <GroupIcon group={g} />
              {g.label}
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {g.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `relative flex flex-col items-center gap-1 rounded-2xl border px-0.5 py-2 text-center text-[11px] leading-tight ${
                      isActive
                        ? 'border-blue-200 bg-blue-50 font-semibold text-blue-700'
                        : 'border-slate-200 text-slate-700'
                    }`
                  }
                >
                  <span className="text-2xl leading-none">{item.icon}</span>
                  {item.label}
                  <CountBadge n={badges[item.to]} floating />
                </NavLink>
              ))}
            </div>
          </div>
        ))}

        <div className="mt-5">
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Görünüm</div>
          <Preferences />
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2">
          <Link to="/security" className="btn-secondary text-center" onClick={onClose}>
            🔐 Güvenlik
          </Link>
          <Link to="/devices" className="btn-secondary text-center" onClick={onClose}>
            💻 Cihazlarım
          </Link>
          {ready && (
            <button className="btn-secondary" onClick={lock}>
              🔒 Kilitle
            </button>
          )}
          <button className={`btn-danger-soft ${ready ? '' : 'col-span-2'}`} onClick={logout}>
            Çıkış yap
          </button>
        </div>
      </div>
    </div>
  );
}

export function Protected({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const entered = useRef(false);
  if (user) entered.current = true;
  if (loading) {
    return <AppSkeleton />;
  }
  if (!user) {
    // Kendi isteğiyle çıkanın yerine giren kişi onun sayfasında başlamasın.
    window.location.href = entered.current ? '/login' : loginPath(window.location.pathname + window.location.search);
    return null;
  }
  return <>{children}</>;
}
