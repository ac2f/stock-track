import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { fetchSetup } from '../../api/stock.api';
import { useAuth } from '../../context/AuthContext';
import { readSetupNever, shouldAutoOpenSetup } from './setup-rule';

const FLAG = 'st_setup_prompted';

/**
 * Yeni (14 günden genç) işletmenin yöneticisi girişten sonra kurulum sihirbazına yönlendirilir (oturum başına bir kez).
 * Kural setup-rule.ts'tedir: eski hesapta, tamamlanmış/ertelenmiş kurulumda, çalışanda ve "bir daha gösterme"
 * seçilmişse (sunucuda ya da bu cihazda) hiçbir şey yapmaz.
 */
export function SetupGate() {
  const { shop, isShopAdmin, user } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { data } = useQuery({
    queryKey: ['shop-setup', shop?.id],
    queryFn: fetchSetup,
    enabled: !!shop && isShopAdmin && !!user,
    staleTime: 5 * 60_000,
    retry: false,
    meta: { ambient: true },
  });
  const open =
    !!data &&
    shouldAutoOpenSetup({
      isShopAdmin,
      shopCreatedAt: data.shopCreatedAt,
      status: data.status,
      neverShowServer: data.neverShow,
      neverShowLocal: readSetupNever(user?.id, shop?.id),
    });
  useEffect(() => {
    if (!open || !shop || pathname === '/setup') return;
    try {
      const key = `${FLAG}:${shop.id}`;
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    } catch {
      // Depolama kapalıysa yönlendirme yapılmaz: her açılışta sorması rahatsız ederdi.
      return;
    }
    navigate('/setup');
  }, [open, shop, pathname, navigate]);
  return null;
}
