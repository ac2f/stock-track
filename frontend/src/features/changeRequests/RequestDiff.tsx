import { useQuery } from '@tanstack/react-query';
import { fetchRequestAttachment, type ChangeRequest } from '../../api/changeRequests.api';

const show = (v: unknown): string => {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
};

/** Bekleyen/karara bağlanmış logonun önizlemesi (eki yalnız bekleyen talepte vardır). */
export function LogoPreview({ id, version, admin }: { id: string; /** Logo değişince önizleme de yenilensin. */ version?: string; admin?: boolean }) {
  const { data } = useQuery({
    queryKey: ['change-requests', 'attachment', id, version, !!admin],
    queryFn: () => fetchRequestAttachment(id, admin),
    staleTime: 60_000,
  });
  if (!data) return null;
  return (
    <img
      src={data}
      alt="Önerilen logo"
      className="h-24 w-24 rounded-lg border border-slate-200 bg-[repeating-conic-gradient(#e2e8f0_0%_25%,#fff_0%_50%)] bg-[length:12px_12px] object-contain dark:border-slate-700"
    />
  );
}

/** Eski → yeni fark tablosu (katalog adları, işletme alanları, logo). */
export function RequestDiff({ request, admin }: { request: ChangeRequest; admin?: boolean }) {
  const logo = request.type === 'business_logo' && request.status === 'pending' && request.hasAttachment;
  return (
    <div className="space-y-2">
      {request.rows.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500 dark:bg-slate-900/40">
              <tr>
                <th className="px-3 py-1.5 font-medium">Alan</th>
                <th className="px-3 py-1.5 font-medium">Mevcut</th>
                <th className="px-3 py-1.5 font-medium">Önerilen</th>
              </tr>
            </thead>
            <tbody>
              {request.rows.map((r) => (
                <tr key={r.key} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-3 py-1.5 text-slate-600 dark:text-slate-300">{r.label}</td>
                  <td className="px-3 py-1.5 text-red-700 line-through decoration-red-300 dark:text-red-300">{show(r.before)}</td>
                  <td className="px-3 py-1.5 font-medium text-emerald-700 dark:text-emerald-300">{show(r.after)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {logo && <LogoPreview id={request.id} version={request.updatedAt} admin={admin} />}
      {request.reason && <p className="text-sm text-slate-600 dark:text-slate-300">Gerekçe: {request.reason}</p>}
    </div>
  );
}
