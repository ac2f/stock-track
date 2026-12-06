import { formatDateTime } from '../../lib/format';
import type { SessionView } from '../../api/licensing.api';

/** Açık cihaz oturumları (ortak: Platform, Ekip yöneticisi, Cihazlarım). */
export function SessionList({
  sessions,
  onRevoke,
  busyId,
  showUser = true,
}: {
  sessions: SessionView[];
  onRevoke?: (s: SessionView) => void;
  busyId?: string | null;
  showUser?: boolean;
}) {
  if (!sessions.length) return <p className="text-sm text-slate-500">Açık oturum yok.</p>;
  return (
    <ul className="divide-y divide-slate-200 text-sm dark:divide-slate-700">
      {sessions.map((s) => (
        <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <div className="min-w-0">
            <p className="font-medium">
              {s.deviceLabel}
              {s.current && <span className="badge ml-2 bg-emerald-100 text-emerald-800">bu cihaz</span>}
            </p>
            <p className="text-xs text-slate-500">
              {showUser ? `${s.fullName} · ` : ''}
              {s.ip || '—'} · son görülme {formatDateTime(s.lastSeenAt)}
            </p>
          </div>
          {onRevoke && !s.current && (
            <button className="btn-danger-soft btn-sm" disabled={busyId === s.id} onClick={() => onRevoke(s)}>
              Oturumu kapat
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
