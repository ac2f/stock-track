import type { ReactNode } from 'react';

export interface SectionItem {
  id: string;
  /** Adın solundaki simge (emoji). */
  icon: string;
  label: string;
  /** Telefondaki listede adın altında. */
  hint?: string;
  badge?: ReactNode;
}
export interface SectionGroup {
  title?: string;
  items: SectionItem[];
}

/** Adresteki bölüm: tanınmıyorsa boş (telefonda liste, geniş ekranda ilk bölüm). */
export function currentSection(groups: SectionGroup[], value: string): SectionItem | null {
  return groups.flatMap((g) => g.items).find((i) => i.id === value) ?? null;
}

/**
 * Yönetim ekranlarının ortak düzeni: solda gruplar, sağda tek bölüm. Telefonda önce liste, dokununca yalnız o bölüm ve
 * üstte geri düğmesi. Seçim `value` ile dışarıda (adreste) durur.
 */
export function SectionLayout({
  groups,
  value,
  onChange,
  label,
  top,
  hideBack,
  children,
}: {
  groups: SectionGroup[];
  value: string;
  onChange: (id: string) => void;
  label: string;
  /** Listenin üstünde (ör. arama kutusu). */
  top?: ReactNode;
  /** Bölümün içinde kendi geri düğmesi olan bir sayfa açıkken telefonda ikinci geri düğmesi çıkmasın. */
  hideBack?: boolean;
  children: (id: string) => ReactNode;
}) {
  const picked = currentSection(groups, value);
  const shown = picked ?? groups[0]?.items[0];
  return (
    <div className="md:grid md:grid-cols-[13.5rem_minmax(0,1fr)] md:gap-5">
      <nav aria-label={label} className={`${picked ? 'hidden md:block' : ''} md:sticky md:top-0 md:max-h-[calc(100dvh-7rem)] md:self-start md:overflow-y-auto`}>
        {top}
        {groups.map((g, gi) => (
          <div key={g.title ?? gi} className="mb-3">
            {g.title && <p className="mb-1 px-3 text-xs font-medium text-slate-500 dark:text-slate-400">{g.title}</p>}
            <ul className="card divide-y divide-slate-100 p-0 dark:divide-slate-700 md:space-y-0.5 md:divide-y-0 md:border-0 md:bg-transparent md:shadow-none md:dark:bg-transparent">
              {g.items.map((i) => {
                const on = i.id === shown?.id;
                return (
                  <li key={i.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onChange(i.id);
                        document.getElementById('icerik')?.scrollTo({ top: 0 });
                      }}
                      aria-current={on ? 'page' : undefined}
                      className={`flex min-h-[48px] w-full items-center gap-2 px-3 text-left text-sm md:min-h-[36px] md:rounded-lg ${
                        on ? 'md:bg-blue-50 md:font-semibold md:text-blue-800 md:dark:bg-blue-950/50 md:dark:text-blue-200' : 'hover:bg-slate-50 md:hover:bg-slate-100 dark:hover:bg-slate-700/50'
                      }`}
                    >
                      <span aria-hidden className="w-6 shrink-0 text-center text-lg leading-none md:text-base">
                        {i.icon}
                      </span>
                      <span className="min-w-0 flex-1 py-1.5">
                        {i.label}
                        {i.hint && <span className="block text-xs text-slate-500 dark:text-slate-400 md:hidden">{i.hint}</span>}
                      </span>
                      {i.badge}
                      <span aria-hidden className="text-slate-400 md:hidden">
                        ›
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      {shown && (
        <div className={`min-w-0 ${picked ? '' : 'hidden md:block'}`}>
          <button type="button" onClick={() => onChange('')} className={`${hideBack ? 'hidden' : 'flex'} mb-3 min-h-[40px] items-center gap-1 text-sm font-medium text-blue-700 dark:text-blue-300 md:hidden`}>
            <span aria-hidden>‹</span> {label}
          </button>
          {children(shown.id)}
        </div>
      )}
    </div>
  );
}

/** Kaydedilmemiş değişiklik varken altta duran çubuk. */
export function SaveBar({ show, busy, onSave, onCancel }: { show: boolean; busy?: boolean; onSave: () => void; onCancel: () => void }) {
  if (!show) return null;
  return (
    <div className="animate-slide-up sticky bottom-0 z-20 mt-4 flex items-center justify-end gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-lg dark:border-slate-700 dark:bg-slate-800">
      <span className="mr-auto pl-2 text-sm text-slate-600 dark:text-slate-300">Kaydedilmedi</span>
      <button type="button" className="btn-secondary" disabled={busy} onClick={onCancel}>
        Vazgeç
      </button>
      <button type="button" className="btn-primary" disabled={busy} onClick={onSave}>
        Kaydet
      </button>
    </div>
  );
}
