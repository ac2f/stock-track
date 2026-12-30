import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { alertsApi } from '../../api/alerts.api';
import { Spinner } from '../../components/ui/Loading';
import { useAuth } from '../../context/AuthContext';
import { disablePush, enablePush, pushOn, pushSupport } from '../../lib/push';
import { apiErrorMessage, toast } from '../../lib/toast';

const WHY = {
  'ios-install': "iPhone'da telefon bildirimi için önce Paylaş › Ana Ekrana Ekle deyin, sonra uygulamayı oradan açıp bu düğmeye basın.",
  insecure: 'Telefon bildirimi yalnız güvenli (https) adreste çalışır.',
  none: 'Bu tarayıcı telefon bildirimini desteklemiyor.',
} as const;

/** Bu cihazın bildirim çubuğuna bildirim gelsin mi? (işletme başına) */
export function PushToggle({ compact }: { compact?: boolean }) {
  const { shop } = useAuth();
  const qc = useQueryClient();
  const support = pushSupport();
  const key = ['alerts', 'push', shop?.id];
  const { data: on, isLoading } = useQuery({ queryKey: key, queryFn: pushOn, enabled: support === 'ok', retry: false, meta: { ambient: true } });
  const flip = useMutation({
    mutationFn: () => (on ? disablePush() : enablePush()),
    onSuccess: () => {
      toast.success(on ? 'Bu cihazda telefon bildirimi kapatıldı' : 'Bu cihaza bildirim gelecek');
      void qc.invalidateQueries({ queryKey: key });
    },
    onError: (e) => toast.error('Telefon bildirimi ayarlanamadı', apiErrorMessage(e, (e as Error).message)),
  });
  const test = useMutation({
    mutationFn: alertsApi.test,
    onSuccess: ({ devices }) => (devices ? toast.success('Deneme bildirimi gönderildi') : toast.warning('Bildirim gönderilemedi', 'Kapatıp yeniden açın.')),
    onError: (e) => toast.error('Gönderilemedi', apiErrorMessage(e)),
  });
  if (support !== 'ok') return <p className="text-xs text-slate-500">📱 {WHY[support]}</p>;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span>
        📱 Bu cihazda telefon bildirimi: <b>{isLoading ? '…' : on ? 'açık' : 'kapalı'}</b>
      </span>
      <span className="flex gap-2">
        {on && !compact && (
          <button type="button" className="btn-ghost btn-sm" disabled={test.isPending} onClick={() => test.mutate()}>
            Dene
          </button>
        )}
        <button type="button" className={on ? 'btn-secondary btn-sm' : 'btn-primary btn-sm'} disabled={flip.isPending || isLoading} onClick={() => flip.mutate()}>
          {flip.isPending && <Spinner />} {on ? 'Kapat' : 'Aç'}
        </button>
      </span>
    </div>
  );
}
