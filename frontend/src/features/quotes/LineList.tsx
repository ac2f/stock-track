import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { fetchQuote } from '../../api/quotes.api';
import { Collapse } from '../../components/motion/Collapse';
import { bareMaterialName, groupLines, KIND_LABEL, lineSizeParts, type LineKind } from '../../lib/lineGroups';
import { formatMoney } from '../../lib/format';
import type { Quote, QuoteItem } from '../../types';

const DOT: Record<LineKind, string> = { sale: 'bg-emerald-500', processing: 'bg-indigo-500', service: 'bg-amber-500' };
const EDGE: Record<LineKind, string> = {
  sale: 'before:bg-emerald-500',
  processing: 'before:bg-indigo-500',
  service: 'before:bg-amber-500',
};

const Arrow = ({ open }: { open: boolean }) => (
  <span aria-hidden className={`inline-block w-3 shrink-0 text-center text-xs text-slate-400 transition-transform ${open ? '' : '-rotate-90'}`}>
    ▾
  </span>
);

/** Başlıktaki seçim kutusu: bölümün ya da grubun bütün kalemleri. */
export interface PickAll {
  label: string;
  state: 'all' | 'some' | 'none';
  onChange: (on: boolean) => void;
}

const PickBox = ({ pick }: { pick: PickAll }) => (
  <input
    type="checkbox"
    className="h-4 w-4 shrink-0"
    aria-label={pick.label}
    title={pick.label}
    checked={pick.state === 'all'}
    ref={(el) => {
      if (el) el.indeterminate = pick.state === 'some';
    }}
    onChange={() => pick.onChange(pick.state !== 'all')}
  />
);

/** Kalem türü bölümü: renkli nokta, kalem sayısı, ara toplam; başlığa basınca kapanır. */
export function LineSectionBox({
  kind,
  count,
  hint,
  total,
  pick,
  open,
  onToggle,
  children,
}: {
  kind: LineKind;
  pick?: PickAll;
  count: number;
  /** Kapalıyken sayının yanında yazan kısa içerik. */
  hint?: string;
  total: string | null;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section aria-label={`${KIND_LABEL[kind]} kalemleri`}>
      <div className="flex items-center gap-1 pl-1">
      {pick && <PickBox pick={pick} />}
      <button type="button" className="flex min-h-[40px] min-w-0 flex-1 items-center gap-2 rounded-lg px-1 text-left text-sm" aria-expanded={open} onClick={onToggle}>
        <Arrow open={open} />
        <span className={`h-2 w-2 shrink-0 rounded-full ${DOT[kind]}`} aria-hidden />
        <b className="text-slate-900">{KIND_LABEL[kind]}</b>
        <span className="min-w-0 flex-1 truncate text-slate-500">
          {count} kalem{!open && hint ? ` · ${hint}` : ''}
        </span>
        {total && <b className="shrink-0 tabular-nums text-slate-900">{total}</b>}
      </button>
      </div>
      <Collapse open={open}>
        <div className="space-y-2 pb-1">{children}</div>
      </Collapse>
    </section>
  );
}

/** Aynı malzemenin kalemleri tek çerçevede; tek kalemse başlık yazılmaz. */
export function LineGroupBox({ title, meta, total, pick, children }: { title?: string; meta?: string; total?: string | null; pick?: PickAll; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700">
      {title && (
        <div className="flex items-center gap-3 rounded-t-xl border-b border-slate-200 bg-slate-500/5 px-3 py-2 text-sm dark:border-slate-700">
          {pick && <PickBox pick={pick} />}
          <span className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-2">
            <b className="block truncate text-slate-900" title={title}>{title}</b>
            <span className="block shrink-0 text-xs text-slate-500">{meta}</span>
          </span>
          {total && <b className="shrink-0 tabular-nums text-slate-900">{total}</b>}
        </div>
      )}
      {children}
    </div>
  );
}

export interface LineChip {
  text: string;
  tone: 'warn' | 'info';
}

/** Tek kalem: kapalıyken bir satır, basınca altında alanları açılır. */
export function LineRow({
  kind,
  no,
  handle,
  checked,
  onCheck,
  title,
  faded,
  meta,
  calc,
  total,
  chips,
  open,
  onToggle,
  showKind,
  children,
}: {
  /** Gruplama kapalı: satırda türün noktası da görünür. */
  showKind?: boolean;
  kind: LineKind;
  no: number;
  handle: ReactNode;
  checked: boolean;
  onCheck: (on: boolean) => void;
  title: string;
  /** Malzeme henüz seçilmedi. */
  faded?: boolean;
  meta: string;
  calc: string;
  total: string | null;
  chips: LineChip[];
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div
      data-line={no}
      className={`relative ${
        open ? `bg-blue-50/50 before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:content-[''] dark:bg-blue-950/20 ${EDGE[kind]}` : ''
      }`}
    >
      <div className="flex items-center gap-1.5 pl-3">
        {handle}
        <input
          type="checkbox"
          className="h-4 w-4 shrink-0"
          aria-label={`${no}. kalemi toplu uygulama için seç`}
          title="Toplu fiyat / fiyatlandırma türü uygulamak için seç"
          checked={checked}
          onChange={(e) => onCheck(e.target.checked)}
        />
        <button
          type="button"
          className="flex min-h-[48px] min-w-0 flex-1 items-center gap-2 py-1.5 pl-1 pr-3 text-left text-sm"
          aria-expanded={open}
          aria-label={`${no}. kalem: ${title}`}
          onClick={onToggle}
        >
          {showKind && <span className={`h-2 w-2 shrink-0 rounded-full ${DOT[kind]}`} role="img" aria-label={KIND_LABEL[kind]} title={KIND_LABEL[kind]} />}
          <span className="min-w-0 flex-1 sm:flex sm:flex-wrap sm:items-center sm:gap-x-2">
            <span className={`block min-w-0 truncate ${faded ? 'italic text-slate-400' : 'font-semibold text-slate-900'}`} title={title}>
              {title}
            </span>
            <span className="block text-xs text-slate-500">
              {meta}
              {calc && <span className="sm:hidden">{meta ? ' · ' : ''}{calc}</span>}
            </span>
            {chips.length > 0 && (
              <span className="mt-0.5 flex flex-wrap gap-1 sm:mt-0">
                {chips.map((c) => (
                  <span
                    key={c.text}
                    className={`badge ${
                      c.tone === 'warn'
                        ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200'
                        : 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200'
                    }`}
                  >
                    {c.text}
                  </span>
                ))}
              </span>
            )}
          </span>
          {calc && <span className="hidden shrink-0 text-xs text-slate-500 sm:block">{calc}</span>}
          {total && <b className="shrink-0 text-right tabular-nums text-slate-900 sm:min-w-[6.5rem]">{total}</b>}
          <span aria-hidden className={`shrink-0 text-xs text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}>
            ▾
          </span>
        </button>
      </div>
      <Collapse open={open}>
        <div className="space-y-2 px-3 pb-3">{children}</div>
      </Collapse>
    </div>
  );
}

export interface LineExtra {
  id: string;
  /** Düğmenin yazısı; değer girilmişse değeri söyler. */
  label: string;
  /** Değer girilmiş: düğme renkli durur. */
  active?: boolean;
  /** Kendiliğinden açık (ör. fiyat henüz yok). */
  startOpen?: boolean;
  /** Telefonda da hep görünür; diğerleri "Diğer ayarlar" altında. */
  pinned?: boolean;
  content: ReactNode;
}

const PILL = 'inline-flex min-h-[36px] max-w-full items-center rounded-lg border px-2.5 text-xs transition';
const PILL_OFF = 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700';
const PILL_ON = 'border-blue-300 bg-blue-50 text-blue-800 dark:border-blue-700 dark:bg-blue-950/40 dark:text-blue-200';

/** Kalemin az kullanılan alanları: küçük düğmeler, basılınca altında açılır. */
export function LineExtras({
  extras,
  locked,
  onLock,
  onCopy,
  onRemove,
  no,
}: {
  extras: LineExtra[];
  locked?: boolean;
  /** Yoksa düğme yazılmaz (toplam fiyatlı teklif). */
  onLock?: () => void;
  onCopy: () => void;
  onRemove: () => void;
  no: number;
}) {
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [more, setMore] = useState(false);
  const isOpen = (e: LineExtra) => picked[e.id] ?? !!e.startOpen;
  const late = more ? '' : 'max-sm:hidden';
  return (
    <div className="space-y-2">
      {/* Telefonda "Diğer ayarlar" açılınca düğmeler iki eşit sütuna dizilir. */}
      <div className={`flex flex-wrap gap-1.5 ${more ? 'max-sm:grid max-sm:grid-cols-2 max-sm:[&>button]:w-full max-sm:[&>button]:max-w-none max-sm:[&>button]:justify-center' : ''}`}>
        {extras.map((e) => (
          <button
            key={e.id}
            type="button"
            aria-expanded={isOpen(e)}
            className={`${PILL} ${e.active || isOpen(e) ? PILL_ON : PILL_OFF} ${e.pinned || isOpen(e) ? '' : late}`}
            onClick={() => setPicked((p) => ({ ...p, [e.id]: !isOpen(e) }))}
          >
            <span className="truncate">{e.label}</span>
          </button>
        ))}
        {onLock && (
          <button
            type="button"
            className={`${PILL} ${locked ? PILL_ON : PILL_OFF} ${late}`}
            aria-pressed={!!locked}
            aria-label={`${no}. kalemin fiyatı nihai fiyatta sabit kalsın`}
            title={locked ? 'Fiyat sabit: nihai fiyat hesabında değişmez' : 'Nihai fiyat hesabında bu kalemin fiyatını sabit tut'}
            onClick={onLock}
          >
            {locked ? '🔒 Fiyat sabit' : '🔓 Fiyatı sabitle'}
          </button>
        )}
        <button type="button" className={`${PILL} ${PILL_OFF} ${late}`} aria-label={`${no}. kalemi kopyala`} onClick={onCopy}>
          Kopyala
        </button>
        <button type="button" className={`${PILL} ${PILL_OFF} sm:hidden`} aria-expanded={more} onClick={() => setMore((v) => !v)}>
          Diğer ayarlar {more ? '▴' : '▾'}
        </button>
        <button
          type="button"
          className={`${PILL} ${PILL_OFF} !text-red-600 dark:!text-red-400`}
          aria-label={`${no}. kalemi sil`}
          onClick={onRemove}
        >
          Sil
        </button>
      </div>
      {extras.filter(isOpen).map((e) => (
        <div key={e.id}>{e.content}</div>
      ))}
    </div>
  );
}

/** Teklif listesindeki kartta kalemler: aynı düzen, yalnız okunur; istenince açılır. */
export function QuoteLinesPeek({ quote }: { quote: Quote }) {
  const [open, setOpen] = useState(false);
  // Liste yanıtı malzeme adını taşımaz; kalemler açılınca teklifin tamamı okunur.
  const { data, isError } = useQuery({ queryKey: ['quotes', 'one', quote.id], queryFn: () => fetchQuote(quote.id), enabled: open });
  const { totalOnly, currency } = quote;
  const items = data?.items ?? [];
  const name = (it: QuoteItem) => bareMaterialName(it.displayName || it.plate?.name || it.itemName || 'Kalem');
  const sum = (idx: number[]) => (totalOnly ? null : formatMoney(idx.reduce((s, i) => s + Number(items[i].lineTotal), 0), currency));
  return (
    <details className="group text-sm" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="-my-1 inline-flex min-h-[36px] cursor-pointer list-none items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 [&::-webkit-details-marker]:hidden">
        Kalemleri göster
        <span aria-hidden className="transition-transform group-open:rotate-180">▾</span>
      </summary>
      {!data && <p className="text-xs text-slate-500">{isError ? 'Kalemler alınamadı.' : 'Yükleniyor…'}</p>}
      <div className="mt-1 space-y-2">
        {groupLines(items.map((it) => ({ kind: it.lineKind, key: name(it) }))).map((sec) => (
          <div key={sec.kind}>
            <p className="flex items-center gap-2 text-xs text-slate-500">
              <span className={`h-2 w-2 rounded-full ${DOT[sec.kind]}`} aria-hidden />
              <b className="text-slate-700 dark:text-slate-200">{KIND_LABEL[sec.kind]}</b> {sec.indexes.length} kalem
              <span className="ml-auto font-semibold tabular-nums">{sum(sec.indexes)}</span>
            </p>
            {sec.groups.map((g) => (
              <div key={g.key} className="mt-1 border-l-2 border-slate-200 pl-3 dark:border-slate-700">
                <p className="break-words font-medium text-slate-800">{g.key}</p>
                <ul>
                  {g.indexes.map((i) => {
                    const it = items[i];
                    const { size, count } = lineSizeParts(it, it.billingUnit ?? it.plate?.measurementType ?? 'piece');
                    return (
                      <li key={it.id} className="flex justify-between gap-3 text-xs text-slate-500">
                        <span className="min-w-0 break-words">{[size, count, it.description].filter(Boolean).join(' · ')}</span>
                        <span className="shrink-0 tabular-nums">{sum([i])}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        ))}
      </div>
    </details>
  );
}
