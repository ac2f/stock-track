import { STATUS_LABELS, type ChangeRequestStatus } from '../../api/changeRequests.api';

const CLS: Record<ChangeRequestStatus, string> = {
  pending: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
  approved: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200',
  rejected: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200',
  cancelled: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
};

export function StatusBadge({ status }: { status: ChangeRequestStatus }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${CLS[status]}`}>{STATUS_LABELS[status]}</span>;
}
