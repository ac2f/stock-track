import { useQuery } from '@tanstack/react-query';
import { fetchBranding, type Branding } from '../api/licensing.api';

const DEFAULT_BRANDING: Branding = {
  productName: 'StockTrack',
  logoUrl: '',
  supportEmail: '',
  supportPhone: '',
  supportUrl: '',
};

/**
 * Beyaz etiket: kurulumun ürün adı, logosu ve destek iletişimi (Platform > Lisans ve marka). Oturumsuz okunur;
 * sunucuya ulaşılamazken ya da henüz yüklenmemişken varsayılan ad görünür.
 */
export function useBranding(): Branding {
  const { data } = useQuery({
    queryKey: ['branding'],
    queryFn: fetchBranding,
    staleTime: 10 * 60_000,
    retry: 1,
    meta: { ambient: true },
  });
  return data ?? DEFAULT_BRANDING;
}
