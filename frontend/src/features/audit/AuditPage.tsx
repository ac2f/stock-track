import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchAuditLogs, type AuditEntry } from '../../api/audit.api';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingBlock } from '../../components/ui/Loading';
import { PageHeader } from '../../components/ui/PageHeader';

const ACTIONS: Record<string, string> = {
  create: 'Ekleme',
  update: 'Değiştirme',
  delete: 'Silme',
  login: 'Giriş',
  'login.failed': 'Başarısız giriş',
  'login.blocked': 'Giriş engellendi',
  anonymize: 'Anonimleştirme',
  export: 'Dışa aktarma',
  accept: 'Metin kabulü',
  publish: 'Yayımlama',
};
const ROLES: Record<string, string> = { owner: 'Sistem sahibi', admin: 'Yönetici', member: 'Çalışan', system: 'Sistem', corel: 'Corel', anonymous: 'Oturumsuz' };

const fmt = (iso: string) => new Date(iso).toLocaleString('tr-TR');

function Row({ e }: { e: AuditEntry }) {
  return (
    <tr className="border-t border-slate-200 align-top dark:border-slate-700">
      <td className="whitespace-nowrap px-2 py-2 text-xs">{fmt(e.createdAt)}</td>
      <td className="px-2 py-2 text-sm">
        {e.userName ?? '—'} <span className="text-xs text-slate-500">({ROLES[e.actorRole] ?? e.actorRole})</span>
      </td>
      <td className="px-2 py-2 text-sm">{ACTIONS[e.action] ?? e.action}</td>
      <td className="px-2 py-2 text-sm">
        {e.entity}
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
        entity: entity.trim() || undefined,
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
      <PageHeader icon="🧾" title="Hareket geçmişi" subtitle="Kritik işlemlerin kaydı (giriş, silme, ayar, yetki, tahsilat ...). Kayıtlar değiştirilemez ve iki yıl saklanır." />
      <div className="card mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <label className="block">
          <span className="label">Kayıt türü</span>
          <input className="input" placeholder="customers, payments ..." value={entity} onChange={(e) => reset(setEntity)(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">İşlem</span>
          <select className="input" value={action} onChange={(e) => reset(setAction)(e.target.value)}>
            <option value="">Hepsi</option>
            {Object.entries(ACTIONS).map(([k, v]) => (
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
    </div>
  );
}
