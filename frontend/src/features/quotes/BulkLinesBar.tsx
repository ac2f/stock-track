import { useState, type ReactNode } from 'react';
import { NumberInput } from '../../components/ui/NumberInput';
import { bulkEmpty, EMPTY_BULK, type BulkField, type BulkValues } from '../../lib/bulkLines';
import { formatNumber } from '../../lib/format';
import type { MeasurementType } from '../../types';

const SKIP_TEXT: Record<BulkField, string> = { size: 'en × boy', quantity: 'adet', consume: 'fire', unit: 'tür' };

/** Seçili kalemlerin şu anki ortak değerleri (alanların soluk yazısı). */
export interface BulkCommon {
  widthMm: number | 'mixed' | null;
  heightMm: number | 'mixed' | null;
  quantity: number | 'mixed' | null;
  unitPrice: number | 'mixed' | null;
}

const Box = ({ label, className = '', children }: { label: string; className?: string; children: ReactNode }) => (
  <label className={`block min-w-0 ${className}`}>
    <span className="label">{label}</span>
    {children}
  </label>
);

/**
 * Seçili kalemlere toplu uygulama: alt çubukta durur, kaydırınca ekranda kalır. Yalnız doldurulan alan değişir;
 * yeni toplam uygulamadan önce görünür.
 */
export function BulkLinesBar({
  count,
  common,
  symbol,
  totalOnly,
  today,
  totals,
  skipped,
  locked,
  onApply,
  onCopy,
  onLock,
  onRemove,
  onClear,
}: {
  count: number;
  common: BulkCommon;
  symbol: string;
  totalOnly: boolean;
  today: string;
  /** Seçili kalemlerin şimdiki ve uygulanınca olacak toplamı. */
  totals: (v: BulkValues) => { before: string; after: string };
  skipped: (v: BulkValues) => { field: BulkField; count: number }[];
  /** Seçili kalemlerin hepsinin fiyatı sabit mi. */
  locked: boolean;
  onApply: (v: BulkValues) => void;
  onCopy: () => void;
  onLock: () => void;
  onRemove: () => void;
  onClear: () => void;
}) {
  const [open, setOpen] = useState(true);
  const [more, setMore] = useState(false);
  const [v, setV] = useState<BulkValues>(EMPTY_BULK);
  const set = (p: Partial<BulkValues>) => setV((x) => ({ ...x, ...p }));
  const empty = bulkEmpty(v, totalOnly);
  const sum = totals(v);
  const miss = skipped(v);
  const hint = (x: number | 'mixed' | null) => (x === 'mixed' ? 'farklı' : x == null ? '' : formatNumber(x));
  const late = more ? '' : 'max-sm:hidden';
  return (
    <section aria-label="Seçili kalemlere toplu uygula" className="max-h-[55dvh] space-y-2 overflow-y-auto border-b border-blue-200 pb-2.5 dark:border-blue-900">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <p className="mr-auto text-sm font-semibold text-slate-800">{count} kalem seçili</p>
        {open && (
          <span className={`flex gap-1 max-sm:order-last max-sm:basis-full ${late}`}>
            <button type="button" className="btn-ghost btn-sm max-sm:flex-1" onClick={onCopy}>
              Kopyala
            </button>
            {!totalOnly && (
              <button type="button" className="btn-ghost btn-sm max-sm:flex-1" aria-pressed={locked} title="Nihai fiyat hesabında bu kalemlerin fiyatı değişmesin" onClick={onLock}>
                {locked ? '🔒 Sabit' : '🔓 Sabitle'}
              </button>
            )}
            <button type="button" className="btn-ghost btn-sm !text-red-600 max-sm:flex-1 dark:!text-red-400" onClick={onRemove}>
              Sil
            </button>
          </span>
        )}
        <span className="flex gap-1">
          <button type="button" className="btn-ghost btn-sm" aria-expanded={open} onClick={() => setOpen((x) => !x)}>
            {open ? 'Küçült ▾' : 'Toplu uygula ▴'}
          </button>
          <button type="button" className="btn-ghost btn-sm" onClick={onClear}>
            Seçimi temizle
          </button>
        </span>
      </div>
      {open && (
        <>
          <div className="grid grid-cols-6 items-end gap-2 sm:grid-cols-12">
            <Box label="En (mm)" className="col-span-2">
              <NumberInput className="input" inputMode="numeric" min={0} placeholder={hint(common.widthMm)} value={v.widthMm} onChange={(e) => set({ widthMm: e.target.value })} />
            </Box>
            <Box label="Boy (mm)" className="col-span-2">
              <NumberInput className="input" inputMode="numeric" min={0} placeholder={hint(common.heightMm)} value={v.heightMm} onChange={(e) => set({ heightMm: e.target.value })} />
            </Box>
            <Box label="Adet" className="col-span-2">
              <NumberInput className="input" inputMode="decimal" min={0} placeholder={hint(common.quantity)} value={v.quantity} onChange={(e) => set({ quantity: e.target.value })} />
            </Box>
            {!totalOnly && (
              <>
                <Box label="Fiyatı" className="col-span-3">
                  <select className="input" value={v.priceMode} onChange={(e) => set({ priceMode: e.target.value as BulkValues['priceMode'], price: '' })}>
                    <option value="set">Yeni fiyat</option>
                    <option value="percent">% değiştir</option>
                    <option value="add">{symbol} ekle / çıkar</option>
                  </select>
                </Box>
                <Box label={v.priceMode === 'set' ? `Birim fiyat (${symbol})` : v.priceMode === 'percent' ? 'Yüzde (−10 indirir)' : `Tutar (−${symbol} çıkarır)`} className="col-span-3">
                  <NumberInput
                    money={v.priceMode !== 'percent'}
                    className="input"
                    inputMode={v.priceMode === 'set' ? 'decimal' : 'text'}
                    placeholder={v.priceMode === 'set' ? hint(common.unitPrice) : v.priceMode === 'percent' ? 'örn. 10' : 'örn. 50'}
                    value={v.price}
                    onChange={(e) => set({ price: e.target.value })}
                  />
                </Box>
              </>
            )}
            <Box label="Fiyatlandırma türü" className={`col-span-3 ${late}`}>
              <select className="input" value={v.unit} onChange={(e) => set({ unit: e.target.value as '' | MeasurementType })}>
                <option value="">Değiştirme</option>
                <option value="area">m²</option>
                <option value="length">metre</option>
                <option value="piece">adet</option>
                <option value="time">süre (işleme)</option>
              </select>
            </Box>
            <Box label="Fire" className={`col-span-3 ${late}`}>
              <select className="input" value={v.consume} onChange={(e) => set({ consume: e.target.value as BulkValues['consume'] })}>
                <option value="">Değiştirme</option>
                <option value="whole">Tamamı düşer</option>
                <option value="cut">Yalnız kesilen düşer</option>
              </select>
            </Box>
            <Box label="Not" className={`col-span-3 ${late}`}>
              <input className="input" placeholder="Ekstrede görünür" value={v.note} onChange={(e) => set({ note: e.target.value })} />
            </Box>
            <Box label="Tamamlanma tarihi" className={`col-span-3 ${late}`}>
              <input className="input" type="date" max={today} value={v.date} onChange={(e) => set({ date: e.target.value })} />
            </Box>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="mr-auto min-w-0 text-xs max-sm:basis-full text-slate-600 dark:text-slate-300" aria-live="polite">
              {!totalOnly && (
                <>
                  Seçili toplam <b className="tabular-nums">{sum.before}</b>
                  {sum.after !== sum.before && (
                    <>
                      {' → '}
                      <b className="tabular-nums text-blue-700 dark:text-blue-300">{sum.after}</b>
                    </>
                  )}
                  {' · '}
                </>
              )}
              {miss.length
                ? miss.map((m) => `${SKIP_TEXT[m.field]} ${m.count} kalemde yok, atlanır`).join(' · ')
                : 'yalnız doldurduğunuz alan değişir'}
            </p>
            <button type="button" className="btn-ghost btn-sm sm:hidden" aria-expanded={more} onClick={() => setMore((x) => !x)}>
              {more ? 'Daha az ▴' : 'Diğer alanlar ▾'}
            </button>
            <button
              type="button"
              className="btn-primary btn-sm max-sm:flex-1"
              disabled={empty}
              onClick={() => {
                onApply(v);
                setV(EMPTY_BULK);
              }}
            >
              {count} kaleme uygula
            </button>
          </div>
        </>
      )}
    </section>
  );
}
