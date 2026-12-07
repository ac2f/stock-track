import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { fetchSetup } from '../../api/stock.api';
import { useAuth } from '../../context/AuthContext';

const FLAG = 'st_setup_prompted';

/**
 * Yeni işletmenin yöneticisi ilk girişte kurulum sihirbazına yönlendirilir (oturum başına bir kez).
 * Sunucu "bekliyor" demedikçe (eski/dolu işletme, tamamlanmış, ertelenmiş) hiçbir şey yapmaz.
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
  });
  useEffect(() => {
    if (!data?.suggested || !shop || pathname === '/setup') return;
    try {
      const key = `${FLAG}:${shop.id}`;
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    } catch {
      // Depolama kapalıysa yönlendirme yapılmaz: her açılışta sorması rahatsız ederdi.
      return;
    }
    navigate('/setup');
  }, [data?.suggested, shop, pathname, navigate]);
  return null;
}
