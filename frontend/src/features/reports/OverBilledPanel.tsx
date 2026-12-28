import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchOverBilledQuotes } from '../../api/reports.api';
import { formatDate, formatMoney } from '../../lib/format';

/** Teklifte yazandan fazlası borç yazılmış teklifler. Yalnız gösterir; böyle teklif yoksa hiç görünmez. */
export function OverBilledPanel() {
  const { data } = useQuery({ queryKey: ['over-billed-quotes'], queryFn: fetchOverBilledQuotes });
  if (!data?.length) return null;
  return (
    <details className="card">
      <summary className="cursor-pointer font-semibold">⚠️ Tekliften fazla yazılan tutarlar ({data.length})</summary>
      <p className="mt-2 text-sm text-slate-500">
        Bu tekliflerde satış ve iş tutarlarının toplamı, müşteriye verilen teklif tutarını aşıyor. Eski bir hesap hatasından
        olabilir; fiyatı sonradan siz de değiştirmiş olabilirsiniz. Program hiçbirini kendiliğinden düzeltmez.
      </p>
      <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
        {data.map((r) => (
          <li key={r.quoteId} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 py-2 text-sm">
            <div className="min-w-0">
              <Link className="font-medium text-blue-600 underline" to={`/quotes?search=${encodeURIComponent(r.quoteNo)}`}>
                {r.quoteNo}
              </Link>{' '}
              <span className="break-words">{r.customerName}</span>
              <p className="text-xs text-slate-500">
                {formatDate(r.day)} · teklif {formatMoney(r.quoteTotal, r.currency)} · yazılan {formatMoney(r.billedTotal, r.currency)}
                {r.openJobs > 0 && ` · ${r.openJobs} işi daha bitmedi, bitince yazılacak`}
              </p>
            </div>
            <span className="shrink-0 font-semibold tabular-nums text-red-700 dark:text-red-300">
              {formatMoney(r.difference, r.currency)} fazla
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
