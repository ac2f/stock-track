import { SlideIn } from '../../components/motion/SlideIn';
import { slideTabs } from '../../components/motion/slideTabs';
import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '../../components/ui/PageHeader';
import type { ImportKind } from '../../api/stock.api';
import { CountsPanel } from './CountsPanel';
import { ImportPanel } from './ImportPanel';
import { MovementsPanel } from './MovementsPanel';

const TABS = [
  { key: 'movements', label: 'Hareketler' },
  { key: 'counts', label: 'Sayım' },
  { key: 'import', label: 'İçe aktar' },
] as const;
type Tab = (typeof TABS)[number]['key'];

/** Stok hareket geçmişi, sayım ve toplu içe aktarma (docs/STOK.md). `?tab=` ve `?plate=` ile derin bağlantı. */
export function StockToolsPage() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('tab');
  const tab: Tab = TABS.some((t) => t.key === raw) ? (raw as Tab) : 'movements';
  const plateId = params.get('plate') ?? undefined;
  const kind = params.get('kind') as ImportKind | null;
  return (
    <div>
      <PageHeader icon="🧮" title="Stok hareketleri, sayım ve içe aktarma" help="stok-hareketleri" />
      <div ref={slideTabs} className="mb-3 flex gap-1 overflow-x-auto" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            className={tab === t.key ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}
            onClick={() => setParams({ tab: t.key }, { replace: true })}
          >
            {t.label}
          </button>
        ))}
      </div>
      <SlideIn index={TABS.findIndex((t) => t.key === tab)}>
        {tab === 'movements' && <MovementsPanel key={plateId ?? 'all'} plateId={plateId} />}
        {tab === 'counts' && <CountsPanel />}
        {tab === 'import' && <ImportPanel initialKind={kind ?? undefined} />}
      </SlideIn>
    </div>
  );
}
