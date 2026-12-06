import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createLegalDraft,
  deleteLegalDraft,
  fetchLegalAdmin,
  publishLegal,
  updateLegalDraft,
  type LegalAdminDoc,
  type LegalKind,
} from '../../api/legal.api';
import { confirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingBlock } from '../../components/ui/Loading';
import { apiErrorMessage, toast } from '../../lib/toast';

const STATUS: Record<LegalAdminDoc['status'], string> = { draft: 'Taslak', published: 'Yayında', retired: 'Eski sürüm' };

/**
 * Yasal metinler (yalnız sistem sahibi): aydınlatma, kullanım şartları, açık rıza, çerez, pazarlama izni.
 * Yayımlanan sürüm değişmez; düzeltme yeni sürümdür. Yeni zorunlu sürüm yayımlanınca kullanıcılar girişte yeniden onay verir.
 * İlk kurulumda örnek şablonlar TASLAK gelir: kendi bilgilerinizle doldurup hukuk danışmanınıza kontrol ettirin.
 */
export function LegalTab() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['platform', 'legal'], queryFn: fetchLegalAdmin });
  const [editing, setEditing] = useState<{ id: string; title: string; body: string; required: boolean } | null>(null);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['platform', 'legal'] });
    qc.invalidateQueries({ queryKey: ['legal'] });
  };
  const err = (t: string) => (e: unknown) => toast.error(t, apiErrorMessage(e));

  const save = useMutation({
    mutationFn: () => updateLegalDraft(editing!.id, { title: editing!.title, body: editing!.body, required: editing!.required }),
    onSuccess: () => {
      toast.success('Taslak kaydedildi');
      setEditing(null);
      refresh();
    },
    onError: err('Kaydedilemedi'),
  });
  const publish = useMutation({
    mutationFn: (id: string) => publishLegal(id),
    onSuccess: () => {
      toast.success('Yayımlandı');
      refresh();
    },
    onError: err('Yayımlanamadı'),
  });
  const remove = useMutation({ mutationFn: (id: string) => deleteLegalDraft(id), onSuccess: refresh, onError: err('Silinemedi') });
  const newVersion = useMutation({
    mutationFn: (d: LegalAdminDoc) => createLegalDraft({ kind: d.kind as LegalKind, title: d.title, body: d.body, required: d.required }),
    onSuccess: () => {
      toast.success('Yeni sürüm taslağı açıldı');
      refresh();
    },
    onError: err('Taslak açılamadı'),
  });

  if (isLoading) return <LoadingBlock />;
  if (!data?.length) return <EmptyState title="Yasal metin yok" />;

  return (
    <div className="space-y-3">
      <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
        Şablon metinler genel örnektir ve hukuki danışmanlık değildir. Köşeli [ALANLARI] doldurun, şablon notunu silin ve yayımlamadan önce hukuk danışmanınıza kontrol ettirin.
      </p>
      {data.map((d) => (
        <section key={d.id} className="card space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold">{d.kindLabel}</h3>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs dark:bg-slate-800">v{d.version} · {STATUS[d.status]}</span>
            <span className="text-xs text-slate-500">{d.required ? 'Zorunlu' : 'İsteğe bağlı'}</span>
            {d.status !== 'draft' && <span className="text-xs text-slate-500">{d.acceptances} kabul · {d.revoked} geri alındı</span>}
          </div>
          {editing?.id === d.id ? (
            <div className="space-y-2">
              <input className="input" value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
              <textarea className="input min-h-[240px] py-2" value={editing.body} onChange={(e) => setEditing({ ...editing, body: e.target.value })} />
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={editing.required} onChange={(e) => setEditing({ ...editing, required: e.target.checked })} />
                Zorunlu (kayıtta ve girişte kabul istenir)
              </label>
              <div className="flex gap-2">
                <button className="btn-primary btn-sm" disabled={save.isPending} onClick={() => save.mutate()}>Kaydet</button>
                <button className="btn-secondary btn-sm" onClick={() => setEditing(null)}>Vazgeç</button>
              </div>
            </div>
          ) : (
            <details>
              <summary className="cursor-pointer text-sm text-slate-600 dark:text-slate-300">{d.title}</summary>
              <div className="mt-2 max-h-60 overflow-y-auto whitespace-pre-wrap text-sm">{d.body}</div>
            </details>
          )}
          {editing?.id !== d.id && (
            <div className="flex flex-wrap gap-2">
              {d.status === 'draft' && (
                <>
                  <button className="btn-secondary btn-sm" onClick={() => setEditing({ id: d.id, title: d.title, body: d.body, required: d.required })}>Düzenle</button>
                  <button
                    className="btn-primary btn-sm"
                    disabled={publish.isPending}
                    onClick={async () => {
                      if (await confirmDialog({ title: 'Yayımlansın mı?', message: 'Yayımlanan metin değiştirilemez. Zorunluysa kullanıcılar bir sonraki girişte kabul edecek.', confirmText: 'Yayımla' })) publish.mutate(d.id);
                    }}
                  >
                    Yayımla
                  </button>
                  <button
                    className="btn-danger-soft btn-sm"
                    onClick={async () => {
                      if (await confirmDialog({ message: 'Taslak silinsin mi?', danger: true, confirmText: 'Sil' })) remove.mutate(d.id);
                    }}
                  >
                    Taslağı sil
                  </button>
                </>
              )}
              {d.status === 'published' && (
                <button className="btn-secondary btn-sm" disabled={newVersion.isPending} onClick={() => newVersion.mutate(d)}>Yeni sürüm taslağı aç</button>
              )}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
