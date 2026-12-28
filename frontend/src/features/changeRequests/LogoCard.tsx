import { useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchLogo, fetchPendingBusiness, removeLogo, uploadLogo, type LogoResult } from '../../api/changeRequests.api';
import { confirmDialog } from '../../components/ConfirmDialog';
import { Spinner } from '../../components/ui/Loading';
import { useAuth } from '../../context/AuthContext';
import { standardizeLogo } from '../../lib/logoCanvas';
import { apiErrorMessage, toast } from '../../lib/toast';
import { LogoPreview } from './RequestDiff';
import { PendingBanner } from './PendingBanner';

const CHECKER = 'bg-[repeating-conic-gradient(#e2e8f0_0%_25%,#fff_0%_50%)] bg-[length:12px_12px] dark:bg-[repeating-conic-gradient(#334155_0%_25%,#1e293b_0%_50%)]';

/**
 * İşletme logosu: seçilen görsel tarayıcıda 512×512 şeffaf PNG'ye standartlaştırılır, sunucu katı
 * doğrular. Değişiklik sistem yöneticisi onayına gider (yönetici/sahip hemen uygular); onaylanan
 * logo teklif ve belgelerin başlığında kullanılır. Bekleyen logo burada önizlenir.
 */
export function LogoCard() {
  const qc = useQueryClient();
  const { can, isOwner } = useAuth();
  const canEdit = can('settings', 'write');
  const input = useRef<HTMLInputElement>(null);
  const logo = useQuery({ queryKey: ['settings', 'logo'], queryFn: fetchLogo });
  const pending = useQuery({ queryKey: ['change-requests', 'pending-business'], queryFn: fetchPendingBusiness });

  const done = (r: LogoResult) => {
    void qc.invalidateQueries({ queryKey: ['settings'] });
    void qc.invalidateQueries({ queryKey: ['change-requests'] });
    if (r.applied) toast.success('Logo güncellendi');
    else toast.info('Onaya gönderildi', 'Logo, sistem yöneticisi onaylayınca belgelerde kullanılır.');
  };
  const upload = useMutation({
    mutationFn: async (file: File) => uploadLogo(await standardizeLogo(file)),
    onSuccess: done,
    onError: (e) => toast.error('Logo yüklenemedi', apiErrorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: removeLogo,
    onSuccess: done,
    onError: (e) => toast.error('Logo kaldırılamadı', apiErrorMessage(e)),
  });
  const waiting = pending.data?.logo ?? null;

  return (
    <section className="card space-y-3">
      <h2 className="text-base font-semibold">Logo</h2>
      <PendingBanner request={waiting} what="Logo değişikliği" />
      <div className="flex flex-wrap items-start gap-4">
        <div>
          <p className="label">Geçerli logo</p>
          {logo.data ? (
            <img src={logo.data} alt="İşletme logosu" className={`h-24 w-24 rounded-lg border border-slate-200 object-contain dark:border-slate-700 ${CHECKER}`} />
          ) : (
            <div className="flex h-24 w-24 items-center justify-center rounded-lg border border-dashed border-slate-300 text-xs text-slate-400 dark:border-slate-600">
              Yok
            </div>
          )}
        </div>
        {waiting?.hasAttachment && (
          <div>
            <p className="label">Onay bekleyen logo</p>
            <LogoPreview id={waiting.id} version={waiting.updatedAt} />
          </div>
        )}
      </div>
      <p className="text-xs text-slate-500">
        PNG, JPEG ya da WebP seçin; 512×512 şeffaf PNG'ye otomatik çevrilir (SVG kabul edilmez, en çok 2 MB).
        {!isOwner && ' Değişiklik sistem yöneticisinin onayından sonra geçerli olur.'}
      </p>
      {canEdit && (
        <div className="flex flex-wrap gap-2">
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) upload.mutate(f);
            }}
          />
          <button className="btn-primary btn-sm" disabled={upload.isPending} onClick={() => input.current?.click()}>
            {upload.isPending && <Spinner />} {logo.data ? 'Logoyu değiştir' : 'Logo yükle'}
          </button>
          {logo.data && (
            <button
              className="btn-secondary btn-sm"
              disabled={remove.isPending}
              onClick={async () => {
                if (await confirmDialog({ title: 'Logoyu kaldır', message: 'Logo kaldırılsın mı?' })) remove.mutate();
              }}
            >
              Kaldır
            </button>
          )}
        </div>
      )}
    </section>
  );
}
