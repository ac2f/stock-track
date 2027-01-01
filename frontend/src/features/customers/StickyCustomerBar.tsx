import { useEffect, useState, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import { MoreMenu } from '../../components/ui/MoreMenu';
import { useAuth } from '../../context/AuthContext';
import { PendingHint } from './PendingJobsCard';
import { useMoney } from '../../hooks/useMoney';
import { balancesText, type Balances } from '../../lib/money';

/** Çubuktan ekstreye giden istek; `n` her basışta artar. */
export interface StatementCommand {
  name: 'pdf' | 'discount';
  n: number;
}

const VIEW_KEY = 'st_statement_view';

/** Ekstre görünümü (detaylı / basit) bu cihazda hatırlanır. */
export function useStatementView() {
  const [view, set] = useState<'lines' | 'daily'>(() => (localStorage.getItem(VIEW_KEY) === 'daily' ? 'daily' : 'lines'));
  return [
    view,
    (v: 'lines' | 'daily') => {
      localStorage.setItem(VIEW_KEY, v);
      set(v);
    },
  ] as const;
}

interface Props {
  card: RefObject<HTMLElement>;
  customerId: string;
  name: string;
  balances: Balances;
  pending?: Balances;
  onCommand: (name: StatementCommand['name']) => void;
  onClose: () => void;
}

/** Uzun ekstrede müşterinin başlığı ekrandan çıkınca üstte sabitlenen çubuk; yer kaplamaz, sayfayı kaydırmaz. */
export function StickyCustomerBar({ card, customerId, name, balances, pending, onCommand, onClose }: Props) {
  const { can } = useAuth();
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const check = () => {
      const r = card.current?.getBoundingClientRect();
      if (r) setStuck(r.top < -60 && r.bottom > 160);
    };
    check();
    // Kaydırma alanı sayfa ya da iç kutu olabilir: olay yakalama evresinde dinlenir.
    document.addEventListener('scroll', check, { capture: true, passive: true });
    window.addEventListener('resize', check);
    return () => {
      document.removeEventListener('scroll', check, { capture: true });
      window.removeEventListener('resize', check);
    };
  }, [card]);
  const balance = useMoney().valueOf(balances);
  const pay = can('payments', 'write');
  const discount = pay && balance > 0;
  return (
    <div className="no-print sticky -top-3 z-20 h-0 sm:-top-4 md:-top-6">
      {stuck && (
        <div className="absolute inset-x-0 top-0 flex items-center gap-2 rounded-b-xl border border-t-0 border-slate-200 bg-white px-3 py-2 shadow-md dark:border-slate-700 dark:bg-slate-800">
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">{name}</span>
          <span
            className={`whitespace-nowrap text-sm font-bold tabular-nums ${
              balance > 0 ? 'text-red-600' : balance < 0 ? 'text-emerald-700' : 'text-slate-500'
            }`}
          >
            {balancesText(balances)}
            <PendingHint totals={pending} />
          </span>
          {pay && (
            <Link className="btn-primary btn-sm whitespace-nowrap" to={`/payments?customer=${customerId}`}>
              💰 Tahsilat
            </Link>
          )}
          <span className="hidden items-center gap-2 sm:flex">
            {discount && (
              <button className="btn-secondary btn-sm whitespace-nowrap" onClick={() => onCommand('discount')}>
                ✂️ İndirim yap
              </button>
            )}
            <button className="btn-secondary btn-sm" onClick={() => onCommand('pdf')}>
              📄 PDF
            </button>
            <button className="btn-secondary btn-sm" onClick={onClose}>
              Kapat
            </button>
          </span>
          <MoreMenu
            className="sm:hidden"
            items={[
              ...(discount ? [{ label: '✂️ İndirim yap', onSelect: () => onCommand('discount') }] : []),
              { label: '📄 PDF', onSelect: () => onCommand('pdf') },
              { label: 'Ekstreyi kapat', onSelect: onClose },
            ]}
          />
        </div>
      )}
    </div>
  );
}
