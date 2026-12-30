import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PageFallback } from '../../components/ui/Loading';
import { useAuth } from '../../context/AuthContext';

/** Telefon bildirimine dokununca: bildirimin işletmesine geçer, ilgili ekranı açar. */
export function OpenAlertPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { shop, shops, setShop } = useAuth();
  const target = params.get('shop');
  const to = params.get('to');
  useEffect(() => {
    if (target && target !== shop?.id && shops.some((s) => s.id === target)) setShop(target);
    // Yalnız uygulama içi adres.
    navigate(to && /^\/(?![/\\])/.test(to) ? to : '/', { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <PageFallback />;
}
