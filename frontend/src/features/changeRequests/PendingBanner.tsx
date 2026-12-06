import type { ChangeRequest } from '../../api/changeRequests.api';

/** "Onay bekleyen değişiklik var" bandı: onaylanana dek eski bilgi geçerlidir. */
export function PendingBanner({ request, what }: { request: ChangeRequest | null | undefined; what: string }) {
  if (!request || request.status !== 'pending') return null;
  return (
    <div
      role="status"
      className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-900/30 dark:text-amber-100"
    >
      <p className="font-medium">Onay bekleyen değişiklik var</p>
      <p className="text-xs">
        {what} sistem yöneticisinin onayındadır; onaylanana dek eski bilgiler geçerlidir.{' '}
        {request.rows.length > 0 && (
          <>Bekleyen: {request.rows.map((r) => `${r.label} → ${r.after === null || r.after === '' ? '—' : String(r.after)}`).join('; ')}.</>
        )}
      </p>
    </div>
  );
}
