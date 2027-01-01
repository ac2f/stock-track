import { useQuery } from '@tanstack/react-query';
import { fetchCustomer } from '../../api/customers.api';
import { CustomerPicker } from '../../components/CustomerPicker';
import { NumberInput } from '../../components/ui/NumberInput';
import { formatMoney } from '../../lib/format';
import { addTo, balancesOf, balancesText, debtSign, type Balances } from '../../lib/money';
import { clampPercent, ownerShare, type OwnerShareLine } from '../../lib/ownerShare';
import { useQuoteMoney } from './quoteMoney';

export type SaleSource = 'stock' | 'free' | 'owner';

const SOURCES: [SaleSource, string, string][] = [
  ['stock', 'Stoktan', 'Stoktaki malzemeden satılır, stoktan düşer'],
  ['free', 'Stoksuz (benim / dışarıdan)', 'Stoğa dokunmaz; ad, ölçü ve fiyat yazılır'],
  ['owner', 'Müşterinin malı, stokta kayıtlı değil', 'Stoğa dokunmaz; sahibinin payı carisine yazılır'],
];

const segment = (on: boolean) =>
  `min-h-[40px] px-2 py-1.5 text-center text-xs font-medium transition ${
    on ? 'bg-blue-600 text-white' : 'text-slate-700 hover:bg-slate-500/10 dark:text-slate-200'
  }`;

/** Satılan malın kaynağı: stoktan, stoksuz ya da başka müşterinin stokta kayıtlı olmayan malı. */
export function SaleSourcePicker({ value, onChange }: { value: SaleSource; onChange: (v: SaleSource) => void }) {
  return (
    <div
      role="group"
      aria-label="Satılan malın kaynağı"
      className="grid grid-cols-2 divide-slate-300 overflow-hidden rounded-lg border border-slate-300 sm:grid-cols-3 sm:divide-x dark:divide-slate-600 dark:border-slate-600"
    >
      {SOURCES.map(([v, label, hint]) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          title={hint}
          className={`${segment(value === v)} ${v === 'owner' ? 'max-sm:col-span-2 max-sm:border-t' : ''} ${v === 'stock' ? 'max-sm:border-r' : ''} border-slate-300 dark:border-slate-600`}
          onClick={() => value !== v && onChange(v)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

const balanceText = (b: Balances): string => {
  const sign = debtSign(b);
  const mixed = Object.values(b).some((v) => v > 0) && Object.values(b).some((v) => v < 0);
  if (!sign) return 'hesap kapalı';
  if (mixed) return balancesText(b);
  const abs = Object.fromEntries(Object.entries(b).map(([c, v]) => [c, Math.abs(v)]));
  return `${balancesText(abs)} ${sign > 0 ? 'borçlu' : 'alacaklı'}`;
};

/** Malın sahibi: müşteri ve güncel carisi. */
export function UntrackedOwnerField({ ownerId, buyerId, onPick }: { ownerId?: string; buyerId: string; onPick: (id: string) => void }) {
  const { data: owner } = useQuery({ queryKey: ['customers', 'one', ownerId], queryFn: () => fetchCustomer(ownerId!), enabled: !!ownerId });
  const ready = !ownerId || !!owner;
  return (
    <div>
      <span className="label">
        Malın sahibi <span className="text-red-500">*</span>
      </span>
      {/* Seçici adı yalnız ilk açılışta okur: kayıtlı sahip gelince adıyla yeniden açılır. */}
      <CustomerPicker key={ready ? 'hazir' : 'bekliyor'} initialName={owner?.name} placeholder="Malı satılan müşteriyi arayın…" onChange={onPick} />
      {owner && <p className="mt-1 text-xs text-slate-500">Carisi: {balanceText(balancesOf(owner))}</p>}
      {ownerId && ownerId === buyerId && (
        <p role="alert" className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
          Malın sahibi teklifin alıcısı olamaz; başka müşteri seçin.
        </p>
      )}
    </div>
  );
}

/** Pay biçimi ve satışın iki cariye etkisi; rakamlar kaydetmeden görünür. */
export function OwnerShareBox({
  item,
  lineTotal,
  buyerName,
  ownerTotal,
  plusVat,
  onChange,
}: {
  item: OwnerShareLine;
  lineTotal: number;
  buyerName?: string;
  /** Aynı sahibin bu teklifteki bütün payları (carisi bunun kadar değişir). */
  ownerTotal: number;
  /** Alıcının borcuna KDV de eklenir. */
  plusVat: boolean;
  onChange: (p: OwnerShareLine) => void;
}) {
  const money = useQuoteMoney();
  const { data: owner } = useQuery({
    queryKey: ['customers', 'one', item.ownerCustomerId],
    queryFn: () => fetchCustomer(item.ownerCustomerId!),
    enabled: !!item.ownerCustomerId,
  });
  const manual = item.ownerSettlement === 'manual_amount';
  const share = ownerShare(item, lineTotal);
  const mine = lineTotal - share;
  const before = owner ? balancesOf(owner) : null;
  const Row = ({ label, value }: { label: string; value: string }) => (
    <div className="flex items-baseline justify-between gap-3">
      <span className="min-w-0">{label}</span>
      <b className="text-right tabular-nums">{value}</b>
    </div>
  );
  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <span className="label">Pay nasıl hesaplansın</span>
          <div role="group" aria-label="Pay nasıl hesaplansın" className="grid grid-cols-2 divide-x divide-slate-300 overflow-hidden rounded-lg border border-slate-300 dark:divide-slate-600 dark:border-slate-600">
            <button type="button" aria-pressed={!manual} className={segment(!manual)} onClick={() => onChange({ ownerSettlement: 'commission_percent' })}>
              İşletme payı %
            </button>
            <button
              type="button"
              aria-pressed={manual}
              className={segment(manual)}
              onClick={() => !manual && onChange({ ownerSettlement: 'manual_amount', ownerAmount: share })}
            >
              Sahibine net tutar
            </button>
          </div>
        </div>
        <label className="block">
          <span className="label">{manual ? 'Sahibine yazılacak tutar' : 'İşletme payı (%)'}</span>
          {manual ? (
            <NumberInput money className="input" inputMode="decimal" min={0} value={item.ownerAmount ?? ''} onChange={(e) => onChange({ ownerAmount: Number(e.target.value) })} />
          ) : (
            <NumberInput className="input" inputMode="decimal" min={0} max={100} value={item.commissionPercent ?? 0} onChange={(e) => onChange({ commissionPercent: Number(e.target.value) })} />
          )}
        </label>
      </div>
      <div className="space-y-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
        <Row label={`${buyerName || 'Alıcı'} borcuna yazılacak${plusVat ? ' (KDV ayrıca eklenir)' : ''}`} value={money.format(lineTotal)} />
        <Row label={manual ? 'Sizin payınız' : `Sizin payınız (%${clampPercent(item.commissionPercent)})`} value={money.format(mine)} />
        <Row label={`${owner?.name ?? 'Sahibin'} carisinden düşülecek`} value={money.format(share)} />
        {before && (
          <div className="border-t border-emerald-200 pt-1 dark:border-emerald-800">
            <Row
              label={`${owner!.name} carisi${ownerTotal !== share ? ` (bu teklifteki toplam payı ${formatMoney(ownerTotal, money.currency)})` : ''}`}
              value={`${balanceText(before)} → ${balanceText(addTo(before, money.currency, -ownerTotal))}`}
            />
          </div>
        )}
      </div>
      {mine < 0 && (
        <p role="alert" className="text-xs font-medium text-amber-700 dark:text-amber-400">
          ⚠ Sahibine satış tutarından fazlası yazılıyor: bu kalemde {money.format(-mine)} zarar edersiniz.
        </p>
      )}
      <p className="text-xs text-slate-500">
        Stok hareketi olmaz. Cariler teklif satışa dönüşünce değişir; satış geri alınırsa onlar da geri alınır. Alıcı malın kime ait olduğunu görmez.
      </p>
    </div>
  );
}
