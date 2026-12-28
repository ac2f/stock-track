import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchArchiveMonths, fetchArchiveRows, fetchAuditLogs, type AuditEntry } from '../../api/audit.api';
import { saveBlob } from '../../api/documents.api';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingBlock } from '../../components/ui/Loading';
import { PageHeader } from '../../components/ui/PageHeader';
import { toast } from '../../lib/toast';
import { archiveCsv, monthLabel, ROLES } from './archiveCsv';
import { actionLabel, entityCode, entityLabel, ENTITY_LABELS, FILTER_ACTIONS } from './auditLabels';

const fmt = (iso: string) => new Date(iso).toLocaleString('tr-TR');

function Row({ e }: { e: AuditEntry }) {
  return (
    <tr className="border-t border-slate-200 align-top dark:border-slate-700">
      <td className="whitespace-nowrap px-2 py-2 text-xs">{fmt(e.createdAt)}</td>
      <td className="px-2 py-2 text-sm">
        {e.userName ?? '—'} <span className="text-xs text-slate-500">({ROLES[e.actorRole] ?? e.actorRole})</span>
      </td>
      <td className="px-2 py-2 text-sm">{actionLabel(e.action, e.entity)}</td>
      <td className="px-2 py-2 text-sm">
        {entityLabel(e.entity)}
        {e.entityId && <span className="ml-1 text-xs text-slate-500">#{e.entityId.slice(0, 8)}</span>}
        {e.summary && <div className="text-xs text-slate-500">{e.summary}</div>}
        {e.changes && (
          <details>
            <summary className="cursor-pointer text-xs text-slate-500">Ayrıntı</summary>
            <pre className="max-w-[420px] overflow-x-auto whitespace-pre-wrap text-xs">{JSON.stringify(e.changes, null, 1)}</pre>
          </details>
        )}
      </td>
      <td className="whitespace-nowrap px-2 py-2 text-xs text-slate-500">{e.ip ?? ''}</td>
    </tr>
  );
}

/** Bir yıldan eski kayıtlar: ekranda aranmaz, ay ay Excel'de açılan dosya olarak indirilir. */
function ArchiveBox() {
  const months = useQuery({ queryKey: ['audit', 'archives'], queryFn: fetchArchiveMonths });
  const [busy, setBusy] = useState('');
  if (!months.data?.length) return null;
  const download = async (month: string) => {
    setBusy(month);
    try {
      const csv = archiveCsv(await fetchArchiveRows(month));
      saveBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `hareket-gecmisi-${month}.csv`);
    } catch {
      toast.error('Arşiv indirilemedi', 'Bağlantınızı kontrol edip yeniden deneyin.');
    } finally {
      setBusy('');
    }
  };
  return (
    <details className="card mt-3">
      <summary className="cursor-pointer text-sm font-medium">Bir yıldan eski kayıtlar (arşiv)</summary>
      <p className="mt-1 text-xs text-slate-500">Bu kayıtlar yukarıdaki aramada çıkmaz. İstediğiniz ayı indirip Excel&apos;de açabilirsiniz.</p>
      <ul className="mt-2 divide-y divide-slate-100">
        {months.data.map((m) => (
          <li key={m.month} className="flex items-center justify-between gap-2 py-1.5 text-sm">
            <span>
              {monthLabel(m.month)} <span className="text-xs text-slate-500">({m.rows.toLocaleString('tr-TR')} kayıt)</span>
            </span>
            <button className="btn-secondary btn-sm" disabled={!!busy} onClick={() => void download(m.month)}>
              {busy === m.month ? 'Hazırlanıyor…' : '⬇️ İndir'}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Hareket geçmişi: kim, ne zaman, neyi, nereden yaptı. Yalnız eklenir, değiştirilemez; yönetici kendi işletmesini görür. */
export function AuditPage() {
  const [entity, setEntity] = useState('');
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ['audit', entity, action, from, to, page],
    queryFn: () =>
      fetchAuditLogs({
        entity: entityCode(entity) || undefined,
        action: action || undefined,
        // Yalnız gün gider: sunucu Türkiye gününün başını ve sonunu alır.
        from: from || undefined,
        to: to || undefined,
        page,
        limit: 50,
      }),
    placeholderData: (prev) => prev,
  });
  const reset = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(1);
  };
  const meta = q.data?.meta;

  return (
    <div>
      <PageHeader icon="🧾" title="Hareket geçmişi" subtitle="Kritik işlemlerin kaydı (giriş, silme, ayar, yetki, tahsilat ...). Kayıtlar değiştirilemez ve iki yıl saklanır; bir yıldan eskiler arşivdedir." />
      <div className="card mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <label className="block">
          <span className="label">Kayıt türü</span>
          <input className="input" list="audit-entities" placeholder="Müşteri, Teklif ..." value={entity} onChange={(e) => reset(setEntity)(e.target.value)} />
          <datalist id="audit-entities">
            {ENTITY_LABELS.map((l) => (
              <option key={l} value={l} />
            ))}
          </datalist>
        </label>
        <label className="block">
          <span className="label">İşlem</span>
          <select className="input" value={action} onChange={(e) => reset(setAction)(e.target.value)}>
            <option value="">Hepsi</option>
            {Object.entries(FILTER_ACTIONS).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">Başlangıç</span>
          <input className="input" type="date" value={from} onChange={(e) => reset(setFrom)(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Bitiş</span>
          <input className="input" type="date" value={to} onChange={(e) => reset(setTo)(e.target.value)} />
        </label>
      </div>
      {q.isLoading ? (
        <LoadingBlock />
      ) : q.isError ? (
        <p className="text-sm text-red-600">Hareket geçmişi alınamadı (yalnız işletme yöneticisi görebilir).</p>
      ) : !q.data?.items.length ? (
        <EmptyState title="Kayıt yok" />
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-left">
            <thead className="text-xs text-slate-500">
              <tr>
                <th className="px-2 py-2">Zaman</th>
                <th className="px-2 py-2">Kim</th>
                <th className="px-2 py-2">İşlem</th>
                <th className="px-2 py-2">Kayıt</th>
                <th className="px-2 py-2">Adres</th>
              </tr>
            </thead>
            <tbody>
              {q.data.items.map((e) => (
                <Row key={e.id} e={e} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {meta && meta.pageCount > 1 && (
        <div className="mt-3 flex items-center justify-center gap-3 text-sm">
          <button className="btn-secondary btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹ Önceki</button>
          <span>{page} / {meta.pageCount} ({meta.total} kayıt)</span>
          <button className="btn-secondary btn-sm" disabled={page >= meta.pageCount} onClick={() => setPage(page + 1)}>Sonraki ›</button>
        </div>
      )}
      <ArchiveBox />
    </div>
  );
}
