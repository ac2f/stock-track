import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { logBusinessEnter } from '../../api/owners.api';
import { useAuth } from '../../context/AuthContext';
import { apiErrorMessage, toast } from '../../lib/toast';

/** Panelden bir işletmeye girer: giriş denetim kaydına yazılır, program o işletmeyle açılır. */
export function useEnterBusiness(): { enter: (id: string) => Promise<void>; busy: string | null } {
  const { shops, refreshMe, setShop } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<string | null>(null);
  const enter = useCallback(
    async (id: string) => {
      setBusy(id);
      try {
        await logBusinessEnter(id);
        // Oturum açıldıktan sonra eklenen işletme listede olmayabilir.
        if (!shops.some((s) => s.id === id)) await refreshMe();
        setShop(id);
        navigate('/');
      } catch (e) {
        toast.error('İşletmeye girilemedi', apiErrorMessage(e));
      } finally {
        setBusy(null);
      }
    },
    [shops, refreshMe, setShop, navigate],
  );
  return { enter, busy };
}

/** Sistem sahibi başkasının işletmesindeyken üstte duran şerit. */
export function EnteredBusinessBar() {
  const { shop, shops, setShop } = useAuth();
  const navigate = useNavigate();
  if (shop?.relation !== 'platform') return null;
  const leave = () => {
    const own = shops.find((s) => s.relation === 'own' && s.isActive) ?? shops.find((s) => s.relation !== 'platform' && s.isActive);
    if (own) setShop(own.id);
    navigate(`/platform?tab=businesses&b=${shop.id}`);
  };
  return (
    <div role="status" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 bg-orange-600 px-4 py-2 text-sm text-white">
      <span className="min-w-0 flex-1">
        <b>{shop.name}</b> işletmesindesiniz. Değişiklikler bu işletmeye yazılır ve kaydı tutulur.
      </span>
      <button type="button" className="min-h-[36px] rounded-lg bg-white px-3 text-sm font-medium text-orange-800" onClick={leave}>
        Panele dön
      </button>
    </div>
  );
}
