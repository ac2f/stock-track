import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { reopenSetup } from '../../api/stock.api';
import { useAuth } from '../../context/AuthContext';
import { apiErrorMessage, toast } from '../../lib/toast';

/** Ayarlar: kurulum sihirbazını yeniden aç (yalnız işletme yöneticisi). */
export function SetupReopenCard() {
  const { isShopAdmin, shop } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const reopen = useMutation({
    mutationFn: reopenSetup,
    onSuccess: (s) => {
      qc.setQueryData(['shop-setup', shop?.id], s);
      navigate('/setup');
    },
    onError: (e) => toast.error('Açılamadı', apiErrorMessage(e)),
  });
  if (!isShopAdmin) return null;
  return (
    <section className="card flex flex-wrap items-center justify-between gap-2 !p-3" aria-label="Kurulum sihirbazı">
      <div>
        <h2 className="text-sm font-semibold">Kurulum sihirbazı</h2>
        <p className="text-xs text-slate-500">İşletme bilgileri, katalog kipi, ilk malzemeler ve ekip adımlarını yeniden açar.</p>
      </div>
      <button className="btn-secondary btn-sm" disabled={reopen.isPending} onClick={() => reopen.mutate()}>Sihirbazı aç</button>
    </section>
  );
}
