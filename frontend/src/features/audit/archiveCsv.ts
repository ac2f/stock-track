import type { ArchiveRow } from '../../api/audit.api';
import { toCsv } from '../../lib/csv';
import { actionLabel, entityLabel } from './auditLabels';

export const ROLES: Record<string, string> = { owner: 'Sistem sahibi', admin: 'Yönetici', member: 'Çalışan', system: 'Sistem', corel: 'Corel', anonymous: 'Oturumsuz' };

/** "2025-08" → "Ağustos 2025" */
export const monthLabel = (month: string): string =>
  new Date(`${month}-15T12:00:00Z`).toLocaleDateString('tr-TR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Arşivlenmiş ayın Excel'de açılan dökümü; sözler ekrandakiyle aynıdır. */
export function archiveCsv(rows: ArchiveRow[]): string {
  return toCsv([
    ['Zaman', 'Kim', 'Rol', 'İşlem', 'Kayıt türü', 'Kayıt no', 'Açıklama', 'Ayrıntı', 'Adres'],
    ...rows.map((r) => [
      new Date(r.createdAt).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' }),
      r.userName ?? '',
      ROLES[r.actorRole] ?? r.actorRole,
      actionLabel(r.action, r.entity),
      entityLabel(r.entity),
      r.entityId ?? '',
      r.summary ?? '',
      r.changes ? JSON.stringify(r.changes) : '',
      r.ip ?? '',
    ]),
  ]);
}
